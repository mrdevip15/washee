import express, { type ErrorRequestHandler, type Request, type RequestHandler } from 'express';
import helmet from 'helmet';
import path from 'node:path';
import { ZodError, type z } from 'zod';
import type { OrderResultDto, StatusDto } from '../shared/api';
import type { ApiErrorBody } from '../shared/errors';
import { PHOTO_MAX_BYTES } from '../shared/photo';
import {
  acceptBookingSchema,
  buyPackageSchema,
  cancelSchema,
  closePackageSchema,
  contactSchema,
  customerSearchSchema,
  customerUpdateSchema,
  dropSchema,
  emptySchema,
  expenseSchema,
  expenseUpdateSchema,
  expenseVoidSchema,
  idSchema,
  loginSchema,
  orderCreateSchema,
  orderUpdateSchema,
  notaSendSchema,
  paymentSchema,
  photoQuerySchema,
  pinChangeSchema,
  pinResetSchema,
  planSchema,
  planUpdateSchema,
  promoSchema,
  promoUpdateSchema,
  qrisUpdateSchema,
  rangeSchema,
  reasonSchema,
  redeemSchema,
  refundSchema,
  removePhotoSchema,
  displaySchema,
  rulesSchema,
  supplyMoveSchema,
  supplySchema,
  supplyUpdateSchema,
  serviceSchema,
  serviceUpdateSchema,
  setupCodeSchema,
  setupSchema,
  shopUpdateSchema,
  sinceSchema,
  staffBookingSchema,
  staffCreateSchema,
  staffUpdateSchema,
  stageSchema,
  topupSchema,
  trackLinkSchema,
  tripPlanSchema,
  tripSchema,
  tripStatusSchema,
  waPhoneSchema,
  withdrawSchema,
  type Meta,
} from '../shared/schemas';
import { closeCustomerAccess, createAccessLink } from './access';
import { changeOwnPin, checkSetupCode, createStaff, listStaff, login, resetStaffPin, runSetup, updateStaff } from './accounts';
import { receivablesDto } from './balances';
import { acceptBooking, createStaffBooking, readBooking, refuseBooking, setBookingTrack } from './bookings';
import { confirmPrices, createService, updateQris, updateService, updateShop } from './config';
import { contextFor, type Context } from './context';
import { customerApp } from './customer-app';
import { customerDetail, searchCustomers, updateCustomer } from './customers';
import { databaseIsAway, prismaCode, type Db } from './db';
import { refuseDemoPin, usesDemoPin } from './demo-pin';
import { bootDto, changesDto, visibleBranches } from './dto';
import type { Env } from './env';
import { ApiError } from './errors';
import { createExpense, listExpenses, updateExpense, voidExpense } from './expenses';
import { createSupply, listSupplies, moveSupply, updateSupply } from './supplies';
import { addPayment, addRefund, cancelOrder, changeStage, createOrder, readOrder, recordContact, recordDrop, setTrackLink, updateOrder } from './orders';
import { disconnectWa, pairByCode, pairByQr, reconnectWa, sendNota, sendTestMessage, shopWaStatus } from './wa';
import { addPhoto, photoFile, removePhoto } from './photos';
import { createPlan, createPromo, listPromos, updatePlan, updateDisplay, updatePromo, updateRules } from './promos';
import { reportDto } from './reports';
import { actorOf, clearSessionCookie, findActor, readToken, requireRole, setSessionCookie } from './security/session';
import { ipKey } from './security/throttle';
import { changeTripStatus, createDelivery, planTrip } from './trips';
import { buyPackage, closePackage, redeemPoints, topUp, withdraw } from './wallet';

export interface AppOptions {
  db: Db;
  env: Env;
  /** Folder hasil build web; tanpa ini server hanya melayani API. */
  webDir?: string;
  log?: (message: string, error?: unknown) => void;
}

export function createApp({ db, env, webDir, log = console.error }: AppOptions) {
  const boot = async (actor: Parameters<typeof bootDto>[1]) => bootDto(db, actor, { waGateway: env.gowa !== null, demoPin: actor.role === 'OWNER' && (await usesDemoPin(db, env, actor.id)) });
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.trustProxy);

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          // MUI/Emotion menulis tag <style> saat berjalan.
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          fontSrc: ["'self'"],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          ...(env.secure ? { upgradeInsecureRequests: [] } : {}),
        },
      },
      strictTransportSecurity: env.secure ? { maxAge: 31_536_000, includeSubDomains: false } : false,
      referrerPolicy: { policy: 'no-referrer' },
      // Hanya berlaku di HTTPS; di http LAN browser mengabaikannya dengan peringatan.
      crossOriginOpenerPolicy: env.secure ? { policy: 'same-origin' } : false,
      originAgentCluster: env.secure,
    }),
  );

  const api = express.Router();
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    // CSRF: cookie SameSite=Strict, ditambah Origin yang wajib cocok untuk semua permintaan yang mengubah data.
    if (!['GET', 'HEAD'].includes(req.method) && !env.origins.includes(req.headers.origin ?? '')) throw new ApiError('BAD_ORIGIN');
    next();
  });
  api.use(express.json({ limit: '64kb' }));

  const clientIp = (req: Request) => ipKey(req.ip);
  const param = (req: Request, name: string) => idSchema.parse(req.params[name]);

  api.get('/status', async (_req, res) => {
    const shop = await db.shop.findUnique({ where: { id: 1 } });
    res.json({ needsSetup: !shop, demo: shop?.demo ?? false, shopName: shop?.name ?? null } satisfies StatusDto);
  });

  api.post('/setup/check-code', async (req, res) => {
    await checkSetupCode(db, setupCodeSchema.parse(req.body).code, clientIp(req));
    res.status(204).end();
  });

  api.post('/setup', async (req, res) => {
    const { token, ownerId } = await runSetup(db, env, setupSchema.parse(req.body), clientIp(req));
    setSessionCookie(res, env, token);
    res.status(201).json(await boot({ id: ownerId, role: 'OWNER' }));
  });

  api.post('/auth/login', async (req, res) => {
    const token = await login(db, env, 'staff', loginSchema.parse(req.body), clientIp(req));
    // Sesi lama di browser ini tidak ditinggalkan hidup.
    const previous = await findActor(db, readToken(req, env));
    if (previous) await db.session.deleteMany({ where: { tokenHash: previous.tokenHash } });
    setSessionCookie(res, env, token);
    const actor = await findActor(db, token);
    if (!actor) throw new ApiError('LOGIN_FAILED');
    res.json(await boot(actor));
  });

  api.post('/auth/logout', async (req, res) => {
    const actor = await findActor(db, readToken(req, env));
    if (actor) await db.session.deleteMany({ where: { tokenHash: actor.tokenHash } });
    clearSessionCookie(res, env);
    res.status(204).end();
  });

  const staffOnly = requireRole(db, env, 'OWNER', 'ADMIN');
  const ownerOnly = requireRole(db, env, 'OWNER');

  api.get('/me', staffOnly, async (_req, res) => {
    res.json(await boot(actorOf(res)));
  });

  api.post('/me/tour-seen', staffOnly, async (_req, res) => {
    await db.account.update({ where: { id: actorOf(res).id }, data: { tourSeenAt: new Date() } });
    res.status(204).end();
  });

  api.post('/me/guide-seen', staffOnly, async (_req, res) => {
    await db.account.update({ where: { id: actorOf(res).id }, data: { guideSeenAt: new Date() } });
    res.status(204).end();
  });

  api.post('/me/pin', staffOnly, async (req, res) => {
    const token = await changeOwnPin(db, env, 'staff', actorOf(res).id, pinChangeSchema.parse(req.body));
    setSessionCookie(res, env, token);
    res.status(204).end();
  });

  /** Kirim Nota perlu tahu apakah nomor toko sedang tersambung, jadi semua staf boleh membacanya. */
  api.get('/whatsapp', staffOnly, async (_req, res) => {
    const status = await shopWaStatus(env);
    res.json(actorOf(res).role === 'OWNER' ? status : { ...status, phone: null });
  });

  const settings = express.Router();
  settings.use(ownerOnly);
  /** Ke mana uang masuk dan nomor siapa yang bicara atas nama toko: tidak bisa diubah dengan PIN yang diketahui umum. */
  const ownPin: RequestHandler = async (_req, res, next) => {
    await refuseDemoPin(db, env, actorOf(res).id);
    next();
  };
  settings.put('/qris', ownPin, async (req, res) => {
    await updateQris(db, actorOf(res).id, qrisUpdateSchema.parse(req.body).payload);
    res.json(await boot(actorOf(res)));
  });
  settings.use('/whatsapp', ownPin);
  settings.post('/whatsapp/code', async (req, res) => {
    res.json(await pairByCode(db, env, actorOf(res).id, waPhoneSchema.parse(req.body)));
  });
  settings.post('/whatsapp/qr', async (req, res) => {
    emptySchema.parse(req.body);
    res.json(await pairByQr(db, env, actorOf(res).id));
  });
  settings.post('/whatsapp/reconnect', async (req, res) => {
    emptySchema.parse(req.body);
    res.json(await reconnectWa(env));
  });
  settings.post('/whatsapp/logout', async (req, res) => {
    emptySchema.parse(req.body);
    res.json(await disconnectWa(db, env, actorOf(res).id));
  });
  settings.post('/whatsapp/test', async (req, res) => {
    await sendTestMessage(db, env, actorOf(res).id, waPhoneSchema.parse(req.body));
    res.status(204).end();
  });
  settings.post('/prices-checked', async (req, res) => {
    emptySchema.parse(req.body);
    await confirmPrices(db, actorOf(res).id);
    res.json(await boot(actorOf(res)));
  });
  settings.put('/branches/:branchId', async (req, res) => {
    await updateShop(db, actorOf(res).id, param(req, 'branchId'), shopUpdateSchema.parse(req.body));
    res.json(await boot(actorOf(res)));
  });
  settings.post('/services', async (req, res) => {
    await createService(db, actorOf(res).id, serviceSchema.parse(req.body));
    res.status(201).json(await boot(actorOf(res)));
  });
  settings.put('/services/:id', async (req, res) => {
    await updateService(db, actorOf(res).id, param(req, 'id'), serviceUpdateSchema.parse(req.body));
    res.json(await boot(actorOf(res)));
  });
  settings.get('/staff', async (_req, res) => {
    res.json(await listStaff(db));
  });
  settings.post('/staff', async (req, res) => {
    res.status(201).json(await createStaff(db, env, actorOf(res).id, staffCreateSchema.parse(req.body)));
  });
  settings.put('/staff/:id', async (req, res) => {
    res.json(await updateStaff(db, actorOf(res).id, param(req, 'id'), staffUpdateSchema.parse(req.body)));
  });
  settings.post('/staff/:id/pin', async (req, res) => {
    await resetStaffPin(db, env, actorOf(res).id, param(req, 'id'), pinResetSchema.parse(req.body).pin);
    res.status(204).end();
  });
  settings.get('/promos', async (_req, res) => {
    res.json(await listPromos(db));
  });
  settings.post('/promos', async (req, res) => {
    res.status(201).json(await createPromo(db, actorOf(res).id, promoSchema.parse(req.body)));
  });
  settings.put('/promos/:id', async (req, res) => {
    res.json(await updatePromo(db, actorOf(res).id, param(req, 'id'), promoUpdateSchema.parse(req.body)));
  });
  settings.post('/plans', async (req, res) => {
    await createPlan(db, actorOf(res).id, planSchema.parse(req.body));
    res.status(201).json(await boot(actorOf(res)));
  });
  settings.put('/plans/:id', async (req, res) => {
    await updatePlan(db, actorOf(res).id, param(req, 'id'), planUpdateSchema.parse(req.body));
    res.json(await boot(actorOf(res)));
  });
  settings.put('/rules', async (req, res) => {
    await updateRules(db, actorOf(res).id, rulesSchema.parse(req.body));
    res.json(await boot(actorOf(res)));
  });
  settings.put('/display', async (req, res) => {
    await updateDisplay(db, actorOf(res).id, displaySchema.parse(req.body));
    res.json(await boot(actorOf(res)));
  });
  api.use('/settings', settings);

  // Semua data pesanan hidup di bawah satu cabang, dan keanggotaannya diperiksa sekali di sini.
  const branch = express.Router({ mergeParams: true });
  branch.use(staffOnly, async (req, res, next) => {
    const id = param(req, 'branchId');
    if (!(await db.branch.findFirst({ where: { id, ...visibleBranches(actorOf(res)) }, select: { id: true } }))) throw new ApiError('NOT_FOUND');
    next();
  });
  const context = (req: Request, res: express.Response, meta?: Meta) => contextFor(db, param(req, 'branchId'), actorOf(res).id, meta);
  branch.get('/changes', async (req, res) => {
    res.json(await changesDto(db, param(req, 'branchId'), sinceSchema.parse(req.query).since));
  });

  branch.post('/orders', async (req, res) => {
    const input = orderCreateSchema.parse(req.body);
    res.status(201).json(await createOrder(await context(req, res, input.meta), input));
  });
  branch.get('/orders/:id', async (req, res) => {
    res.json(await readOrder(db, param(req, 'branchId'), param(req, 'id')));
  });
  branch.put('/orders/:id', async (req, res) => {
    const input = orderUpdateSchema.parse(req.body);
    res.json(await updateOrder(await context(req, res, input.meta), param(req, 'id'), input));
  });
  /** Perubahan satu pesanan: alamat, bentuk isian, dan pelaksananya. */
  const orderAction = <S extends z.ZodType<{ meta?: Meta }>>(name: string, schema: S, run: (ctx: Context, orderId: string, input: z.output<S>) => Promise<OrderResultDto>) =>
    branch.post(`/orders/:id/${name}`, async (req, res) => {
      const input = schema.parse(req.body);
      res.json(await run(await context(req, res, input.meta), param(req, 'id'), input));
    });
  orderAction('stage', stageSchema, changeStage);
  orderAction('payments', paymentSchema, addPayment);
  orderAction('refunds', refundSchema, addRefund);
  orderAction('drops', dropSchema, recordDrop);
  orderAction('contacts', contactSchema, recordContact);
  branch.post('/orders/:id/nota', async (req, res) => {
    const input = notaSendSchema.parse(req.body);
    res.json(await sendNota(await context(req, res, input.meta), param(req, 'id'), input, env));
  });
  orderAction('cancel', cancelSchema, cancelOrder);
  orderAction('track', trackLinkSchema, setTrackLink);

  branch.put('/orders/:id/photos/:photoId', express.raw({ type: 'image/jpeg', limit: PHOTO_MAX_BYTES }), async (req, res) => {
    const { after = null, ...meta } = photoQuerySchema.parse(req.query);
    res.json(await addPhoto(await context(req, res, { ...meta, after }), env.photoDir, param(req, 'id'), param(req, 'photoId'), req.body));
  });
  branch.get('/orders/:id/photos/:photoId', async (req, res) => {
    const file = await photoFile(db, param(req, 'branchId'), param(req, 'id'), param(req, 'photoId'));
    res.sendFile(file.name, { root: path.join(env.photoDir, file.root), cacheControl: false, headers: { 'Content-Type': 'image/jpeg' } });
  });
  branch.post('/orders/:id/photos/:photoId/remove', async (req, res) => {
    const { eventId } = removePhotoSchema.parse(req.body);
    res.json(await removePhoto(await context(req, res), env.photoDir, param(req, 'id'), param(req, 'photoId'), eventId));
  });

  branch.get('/customers', async (req, res) => {
    res.json(await searchCustomers(db, param(req, 'branchId'), customerSearchSchema.parse(req.query)));
  });
  branch.get('/customers/:id', async (req, res) => {
    res.json(await customerDetail(db, param(req, 'branchId'), param(req, 'id')));
  });
  branch.put('/customers/:id', async (req, res) => {
    res.json(await updateCustomer(db, param(req, 'branchId'), actorOf(res).id, param(req, 'id'), customerUpdateSchema.parse(req.body)));
  });

  /** Saldo, poin, paket, dan akun seorang pelanggan; jawabannya selalu kartu pelanggannya yang terbaru. */
  const customerAction = <S extends z.ZodType<object>>(name: string, schema: S, run: (ctx: Context, customerId: string, input: z.output<S>, req: Request) => Promise<object>) =>
    branch.post(`/customers/:id/${name}`, async (req, res) => {
      const input = schema.parse(req.body);
      res.json(await run(await context(req, res, 'meta' in input ? (input.meta as Meta | undefined) : undefined), param(req, 'id'), input, req));
    });
  customerAction('topups', topupSchema, topUp);
  customerAction('withdrawals', withdrawSchema, withdraw);
  customerAction('redeem', redeemSchema, redeemPoints);
  customerAction('packages', buyPackageSchema, buyPackage);
  customerAction('packages/:packageId/close', closePackageSchema, (ctx, id, input, req) => closePackage(ctx, id, param(req, 'packageId'), input));
  customerAction('access-link', emptySchema, createAccessLink);
  customerAction('access/close', emptySchema, closeCustomerAccess);

  branch.post('/bookings', async (req, res) => {
    res.status(201).json(await createStaffBooking(await context(req, res), staffBookingSchema.parse(req.body)));
  });
  branch.get('/bookings/:id', async (req, res) => {
    res.json(await readBooking(db, param(req, 'branchId'), param(req, 'id')));
  });
  branch.post('/bookings/:id/accept', async (req, res) => {
    res.json(await acceptBooking(await context(req, res), param(req, 'id'), acceptBookingSchema.parse(req.body)));
  });
  branch.post('/bookings/:id/track', async (req, res) => {
    res.json(await setBookingTrack(await context(req, res), param(req, 'id'), trackLinkSchema.parse(req.body)));
  });
  branch.post('/bookings/:id/close', async (req, res) => {
    res.json(await refuseBooking(await context(req, res), param(req, 'id'), reasonSchema.parse(req.body).reason));
  });
  branch.post('/trips', async (req, res) => {
    res.status(201).json(await createDelivery(await context(req, res), tripSchema.parse(req.body)));
  });
  branch.put('/trips/:id', async (req, res) => {
    res.json(await planTrip(await context(req, res), param(req, 'id'), tripPlanSchema.parse(req.body)));
  });
  branch.post('/trips/:id/status', async (req, res) => {
    const input = tripStatusSchema.parse(req.body);
    res.json(await changeTripStatus(await context(req, res, input.meta), param(req, 'id'), input));
  });

  // Kasir perlu tahu siapa yang masih berutang; omzet dan laba tidak.
  branch.get('/receivables', async (req, res) => {
    res.json(await receivablesDto(db, param(req, 'branchId')));
  });
  branch.get('/expenses', async (req, res) => {
    res.json(await listExpenses(db, param(req, 'branchId'), actorOf(res), rangeSchema.parse(req.query)));
  });
  branch.post('/expenses', async (req, res) => {
    const input = expenseSchema.parse(req.body);
    res.status(201).json(await createExpense(await context(req, res, input.meta), input));
  });
  branch.put('/expenses/:id', async (req, res) => {
    res.json(await updateExpense(await context(req, res), actorOf(res), param(req, 'id'), expenseUpdateSchema.parse(req.body)));
  });
  branch.post('/expenses/:id/void', async (req, res) => {
    res.json(await voidExpense(await context(req, res), actorOf(res), param(req, 'id'), expenseVoidSchema.parse(req.body)));
  });
  branch.get('/supplies', async (req, res) => {
    res.json(await listSupplies(await context(req, res)));
  });
  branch.post('/supplies', async (req, res) => {
    const input = supplySchema.parse(req.body);
    res.status(201).json(await createSupply(await context(req, res), input));
  });
  branch.put('/supplies/:id', async (req, res) => {
    res.json(await updateSupply(await context(req, res), param(req, 'id'), supplyUpdateSchema.parse(req.body)));
  });
  branch.post('/supplies/:id/moves', async (req, res) => {
    const input = supplyMoveSchema.parse(req.body);
    res.status(201).json(await moveSupply(await context(req, res), param(req, 'id'), input));
  });
  branch.get('/reports', ownerOnly, async (req, res) => {
    res.json(await reportDto(db, param(req, 'branchId'), rangeSchema.parse(req.query)));
  });
  api.use('/branches/:branchId', branch);

  api.use(customerApp(db, env));

  api.use(() => {
    throw new ApiError('NOT_FOUND');
  });

  const onError: ErrorRequestHandler = (error, req, res, _next) => {
    const known = toApiError(error);
    if (!known || known.code === 'UNAVAILABLE') log(`${req.method} ${req.path}`, error);
    const { code, status, extra } = known ?? new ApiError('INTERNAL');
    if (extra.retryAfter) res.set('Retry-After', String(extra.retryAfter));
    res.status(status).json({ error: { code, ...extra } } satisfies ApiErrorBody);
  };
  api.use(onError);
  app.use('/api', api);

  if (webDir) {
    /** Aplikasi pelanggan terpasang dengan nama tokonya, bukan nama aplikasi kasir. */
    app.get('/c/app.webmanifest', async (_req, res) => {
      const shop = await db.shop.findUnique({ where: { id: 1 }, select: { name: true, noteLang: true } });
      const name = shop?.name ?? 'Washee';
      const icon = (file: string, size: number, purpose: string) => ({ src: `/icons/${file}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose });
      res.set('Cache-Control', 'no-cache').type('application/manifest+json').json({
        id: '/c/',
        name,
        short_name: name,
        lang: shop?.noteLang ?? 'id',
        start_url: '/c/',
        scope: '/c/',
        display: 'standalone',
        theme_color: '#5b3fbf',
        background_color: '#fbf7ef',
        icons: [icon('icon-192', 192, 'any'), icon('icon-512', 512, 'any'), icon('maskable-512', 512, 'maskable')],
      });
    });
    app.use(
      express.static(webDir, {
        index: false,
        setHeaders: (res, file) => {
          const hashed = file.includes(`${path.sep}assets${path.sep}`);
          res.setHeader('Cache-Control', hashed ? 'public, max-age=31536000, immutable' : 'no-cache');
        },
      }),
    );
    for (const [address, file] of [['/', 'index.html'], ['/c/', 'c/index.html']]) {
      app.get(address, (_req, res) => {
        res.set('Cache-Control', 'no-cache').sendFile(file, { root: webDir });
      });
    }
    app.use((_req, res) => {
      res.status(404).type('text').send('404');
    });
  }
  return app;
}

function toApiError(error: unknown): ApiError | null {
  if (error instanceof ApiError) return error;
  if (error instanceof ZodError) return new ApiError('VALIDATION', { fields: [...new Set(error.issues.map((i) => i.path.join('.')))].slice(0, 20) });
  // ID dari perangkat yang sudah dipakai baris lain.
  if (prismaCode(error) === 'P2002') return new ApiError('ID_CONFLICT');
  if (databaseIsAway(error)) return new ApiError('UNAVAILABLE');
  if (error instanceof Error && 'type' in error) {
    if (error.type === 'entity.too.large') return new ApiError('PAYLOAD_TOO_LARGE');
    if (typeof error.type === 'string' && /^(entity|charset|encoding|request)\./.test(error.type)) return new ApiError('VALIDATION');
  }
  return null;
}

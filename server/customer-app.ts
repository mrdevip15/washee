/** Rute aplikasi pelanggan: yang terbuka untuk umum, dan yang butuh akun pelanggan. */
import express, { type Request, type Response } from 'express';
import { activateSchema, beforeSchema, customerLoginSchema, idSchema, myBookingSchema, myDeliverySchema, myPaymentSchema, pinChangeSchema, placeSchema, publicBookingSchema, redeemSchema, tokenSchema, trackReadSchema } from '../shared/schemas';
import { activate, checkActivation, phoneUsername } from './access';
import { changeOwnPin, login } from './accounts';
import { withdrawBooking } from './bookings';
import type { Context } from './context';
import type { Db } from './db';
import type { Env } from './env';
import { ApiError } from './errors';
import { askMyBooking, myDto, myWallet, olderOrders, payMyOrder } from './my';
import { setMyPlace } from './place';
import { actorOf, clearSessionCookie, findActor, readToken, requireRole, setSessionCookie } from './security/session';
import { ipKey, takeAttempt, type Policy } from './security/throttle';
import { askFromForm, publicShopDto, trackDto, withdrawByToken } from './track';
import { askDelivery, withdrawDelivery } from './trips';
import { redeemPoints } from './wallet';

const HOUR = 3_600_000;
/** Memesan lalu membatalkan berulang-ulang dari satu akun. */
const ASK_POLICY: Policy = { max: 20, windowMs: HOUR, lockMs: HOUR, maxLockMs: 6 * HOUR };

export function customerApp(db: Db, env: Env): express.Router {
  const router = express.Router();
  const ip = (req: Request) => ipKey(req.ip);
  const param = (req: Request, name: string) => idSchema.parse(req.params[name]);

  router.get('/public/shop', async (_req, res) => {
    res.json(await publicShopDto(db));
  });
  router.post('/public/track', async (req, res) => {
    const { token, paymentLink } = trackReadSchema.parse(req.body);
    res.json(await trackDto(db, token, ip(req), new Date(), paymentLink));
  });
  router.post('/public/track/cancel', async (req, res) => {
    const { token } = tokenSchema.parse(req.body);
    await withdrawByToken(db, token, ip(req));
    res.json(await trackDto(db, token, ip(req)));
  });
  router.post('/public/bookings', async (req, res) => {
    res.status(201).json(await askFromForm(db, publicBookingSchema.parse(req.body), ip(req)));
  });

  /** Masuk dengan sesi baru; sesi lama di browser ini tidak ditinggalkan hidup. */
  const enter = async (req: Request, res: Response, token: string) => {
    const previous = await findActor(db, readToken(req, env, 'customer'));
    if (previous) await db.session.deleteMany({ where: { tokenHash: previous.tokenHash } });
    const actor = await findActor(db, token);
    if (!actor?.customerId) throw new ApiError('LOGIN_FAILED');
    setSessionCookie(res, env, token, 'customer');
    res.json(await myDto(db, actor.customerId));
  };
  router.post('/activation/check', async (req, res) => {
    res.json(await checkActivation(db, tokenSchema.parse(req.body).token, ip(req)));
  });
  router.post('/activation', async (req, res) => {
    await enter(req, res, await activate(db, env, activateSchema.parse(req.body), ip(req)));
  });
  router.post('/customer/login', async (req, res) => {
    const { phone, pin } = customerLoginSchema.parse(req.body);
    await enter(req, res, await login(db, env, 'customer', { username: phoneUsername(phone) ?? `?${phone}`, pin }, ip(req)));
  });

  const my = express.Router();
  my.use(requireRole(db, env, 'CUSTOMER'));
  const customerId = (res: Response): string => {
    const id = actorOf(res).customerId;
    if (!id) throw new ApiError('FORBIDDEN');
    return id;
  };
  const context = async (res: Response): Promise<Context> => {
    const { branchId } = await db.customer.findUniqueOrThrow({ where: { id: customerId(res) }, select: { branchId: true } });
    return { db, branchId, accountId: actorOf(res).id, now: new Date() };
  };
  /** Setiap perubahan dijawab dengan keadaan terbarunya. */
  const change = (path: string, run: (ctx: Context, customerId: string, req: Request) => Promise<unknown>) =>
    my.post(path, async (req, res) => {
      await run(await context(res), customerId(res), req);
      res.json(await myDto(db, customerId(res)));
    });

  my.get('/', async (_req, res) => {
    res.json(await myDto(db, customerId(res)));
  });
  my.get('/orders', async (req, res) => {
    res.json(await olderOrders(db, customerId(res), beforeSchema.parse(req.query).before));
  });
  my.get('/wallet', async (_req, res) => {
    res.json(await myWallet(db, customerId(res)));
  });
  change('/bookings', async (ctx, me, req) => {
    const work = myBookingSchema.parse(req.body);
    await takeAttempt(db, `book:acct:${ctx.accountId}`, ASK_POLICY);
    await askMyBooking(ctx, me, work);
  });
  change('/bookings/:id/cancel', (ctx, me, req) => withdrawBooking(ctx, param(req, 'id'), me));
  change('/orders/:id/pay', (ctx, me, req) => payMyOrder(ctx, me, param(req, 'id'), myPaymentSchema.parse(req.body)));
  change('/orders/:id/delivery', async (ctx, me, req) => {
    const wish = myDeliverySchema.parse(req.body);
    await takeAttempt(db, `book:acct:${ctx.accountId}`, ASK_POLICY);
    await askDelivery(ctx, me, param(req, 'id'), wish);
  });
  change('/trips/:id/cancel', (ctx, me, req) => withdrawDelivery(ctx, me, param(req, 'id')));
  change('/redeem', (ctx, me, req) => redeemPoints(ctx, me, redeemSchema.parse(req.body)));
  change('/place', (ctx, me, req) => setMyPlace(ctx, me, placeSchema.parse(req.body)));
  my.post('/pin', async (req, res) => {
    setSessionCookie(res, env, await changeOwnPin(db, env, 'customer', actorOf(res).id, pinChangeSchema.parse(req.body)), 'customer');
    res.status(204).end();
  });
  router.use('/my', my);

  // Di luar /my, supaya keluar tetap berhasil walau sesinya sudah habis.
  router.post('/customer/logout', async (req, res) => {
    const actor = await findActor(db, readToken(req, env, 'customer'));
    if (actor) await db.session.deleteMany({ where: { tokenHash: actor.tokenHash } });
    clearSessionCookie(res, env, 'customer');
    res.status(204).end();
  });
  return router;
}

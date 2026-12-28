/**
 * Semua perubahan pesanan. Aturan umum:
 * - satu transaksi per permintaan, dan setiap transaksi mengunci cabangnya (lihat context.ts);
 * - setiap permintaan membawa ID dari perangkat, jadi kiriman ulang mengembalikan hasil yang sudah ada;
 * - total, tenggat, sisa bayar, potongan, dan paket dihitung di sini. `expectedTotal` hanya dipakai untuk menolak bila
 *   kasir melihat angka yang berbeda.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type { OrderResultDto } from '../shared/api';
import { diffContents } from '../shared/changes';
import { canCover, chargeOf, type Charge, type Cover } from '../shared/charge';
import { dayOf } from '../shared/days';
import { countPieces, type Speed } from '../shared/domain';
import { dueFrom, priceLines, sameWork, type LineInput, type PricedLine } from '../shared/pricing';
import type { cancelSchema, contactSchema, dropSchema, orderCreateSchema, orderUpdateSchema, paymentSchema, refundSchema, stageSchema, trackLinkSchema } from '../shared/schemas';
import { finishBooking, openBooking } from './bookings';
import { inBranch, type Context } from './context';
import { resolveCustomer } from './customers';
import type { Db, Tx } from './db';
import { coverOf, lineDto, netBalance, netPaid, orderDto, type OrderRow } from './dto';
import { ApiError } from './errors';
import type { Promo } from './generated/prisma/client';
import { addEvent, alreadyDone, loadOrder, newToken, notBefore, orderResult, touch, type EventBody } from './order-store';
import { servicesAt } from './prices';
import { keepPromo, takePromo } from './promos';
import { advance, cancelTrips, timezoneOf } from './trips';
import { validTrack } from '../shared/links';
import { post, setCover, settlePoints } from './wallet';

async function price(tx: Tx, lines: LineInput[], speed: Speed, { before, pricesAt, now }: { before?: OrderRow; pricesAt?: number; now: Date }): Promise<PricedLine[]> {
  const ids = lines.map((l) => l.serviceId);
  const services = pricesAt === undefined ? await tx.service.findMany({ where: { id: { in: ids } } }) : await servicesAt(tx, ids, pricesAt, now);
  const priced = priceLines(lines, speed, services, before && { speed: before.speed, lines: before.lines.map(lineDto) });
  if (!priced.ok) throw new ApiError(priced.error);
  return priced.lines;
}

function checkCover(lines: PricedLine[], speed: Speed, cover: Cover[]): void {
  for (const { serviceId, qtyCenti } of cover) {
    const line = lines.find((l) => l.serviceId === serviceId);
    if (!line || !canCover(line, speed) || qtyCenti > line.qtyCenti) throw new ApiError('VALIDATION', { fields: ['cover'] });
  }
}

/** Kasir menyetujui angka sebelum ongkos: ongkosnya bisa berubah kapan saja dari layar kurir. */
function requireAgreed({ total, fee }: Charge, expectedTotal: number): void {
  if (total - fee !== expectedTotal) throw new ApiError('PRICE_CHANGED');
}

const lineRows = (lines: PricedLine[]) => lines.map((l, position) => ({ ...l, position }));
const promoRow = (promo: Promo | null) => ({ promoId: promo?.id ?? null, promoCode: promo?.code ?? null });

const lastOrderAt = (tx: Tx, customerId: string, at: Date, rev: number) =>
  tx.customer.updateMany({ where: { id: customerId, OR: [{ lastOrderAt: null }, { lastOrderAt: { lt: at } }] }, data: { lastOrderAt: at, rev } });

export function createOrder(ctx: Context, { meta: _, ...input }: z.output<typeof orderCreateSchema>): Promise<OrderResultDto> {
  const { branchId, now } = ctx;
  const digest = createHash('sha256').update(JSON.stringify(input)).digest('hex');
  return inBranch(ctx, async (tx, rev) => {
    const existing = await tx.order.findUnique({ where: { id: input.id }, select: { branchId: true, createdDigest: true } });
    if (existing) {
      if (existing.branchId !== branchId || existing.createdDigest !== digest) throw new ApiError('ID_CONFLICT');
      return orderResult(tx, branchId, input.id);
    }

    const asked = input.bookingId ? await openBooking(tx, branchId, input.bookingId) : null;
    // Pemilik akun bisa membuka pesanan ini dari permintaannya, jadi tidak boleh berisi cucian orang lain.
    if (asked?.booking.source === 'account' && asked.booking.customerId !== input.customer.id) throw new ApiError('VALIDATION', { fields: ['customer'] });
    const customerId = await resolveCustomer(tx, branchId, input.customer, rev);
    const { phoneKey } = await tx.customer.findUniqueOrThrow({ where: { id: customerId }, select: { phoneKey: true } });

    const lines = await price(tx, input.lines, input.speed, { pricesAt: input.pricesAt, now: ctx.recordedAt ?? now });
    const cover = input.cover ?? [];
    checkCover(lines, input.speed, cover);
    const base = chargeOf(lines, { cover }).total;
    const promo = input.promoCode ? await takePromo(tx, input.promoCode, { customer: { id: customerId, phoneKey }, day: dayOf(now, await timezoneOf(tx, branchId)), base }) : null;
    const charge = chargeOf(lines, { cover, promo, fee: asked?.fee });
    requireAgreed(charge, input.expectedTotal);
    const paying = input.payment ? (input.payment.amount ?? charge.total) : 0;
    if (paying > charge.total) throw new ApiError('PAYMENT_TOO_LARGE');

    const [{ lastTagNo: tagNo }] = await tx.$queryRaw<{ lastTagNo: number }[]>`UPDATE "Branch" SET "lastTagNo" = "lastTagNo" + 1 WHERE id = ${branchId}::uuid RETURNING "lastTagNo"`;
    await tx.order.create({
      data: {
        id: input.id,
        branchId,
        tagNo,
        customerId,
        speed: input.speed,
        ...charge,
        ...promoRow(promo),
        // Link yang sudah dipegang pelanggan sejak memesan tetap berlaku.
        trackToken: asked ? asked.booking.trackToken : newToken(),
        trackIssuedAt: asked ? asked.booking.trackIssuedAt : ctx.recordedAt ?? new Date(),
        ...input.contents,
        note: input.note,
        payMethod: input.intent?.method ?? null,
        qrisWhen: input.intent?.method === 'qris' ? (input.intent.when ?? null) : null,
        receivedAt: now,
        dueAt: dueFrom(now, lines),
        stageAt: now,
        createdDigest: digest,
        rev,
        lines: { create: lineRows(lines) },
      },
    });
    await lastOrderAt(tx, customerId, now, rev);
    await addEvent(tx, ctx, input.id, input.id, { kind: 'created', data: { pieces: countPieces(input.contents) } });
    await setCover(tx, ctx, rev, { id: input.id, customerId }, cover);
    if (asked) await finishBooking(tx, ctx, rev, asked.booking, input.id, customerId);
    if (input.payment && paying > 0) {
      const { id, method } = input.payment;
      const later = { ...ctx, now: new Date(now.getTime() + 1) };
      if (method === 'balance') await post(tx, later, rev, customerId, { kind: 'pay', balance: -paying, orderId: input.id }, id);
      await tx.payment.create({ data: { id, orderId: input.id, method, amount: paying, accountId: ctx.accountId, paidAt: now } });
      await addEvent(tx, later, input.id, id, { kind: 'paid', data: { method, amount: paying } });
    }
    return orderResult(tx, branchId, input.id);
  });
}

export function updateOrder(context: Context, orderId: string, input: z.output<typeof orderUpdateSchema>): Promise<OrderResultDto> {
  const { branchId } = context;
  return inBranch(context, async (tx, rev) => {
    const before = await loadOrder(tx, branchId, orderId);
    if (await alreadyDone(tx, orderId, input.eventId)) return orderResult(tx, branchId, orderId);
    if (before.cancelledAt || before.stage === 'picked_up') throw new ApiError('ORDER_CLOSED');
    if (input.baseEdit !== undefined ? before.editRev !== input.baseEdit : before.version !== input.baseVersion) throw new ApiError('STALE');
    const ctx = notBefore(context, before);

    const customerId = await resolveCustomer(tx, branchId, input.customer, rev);
    const moved = customerId !== before.customerId;
    // Saldo Rini tidak boleh membayar cucian orang lain; kembalikan dulu, baru pindahkan pesanannya.
    if (moved && netBalance(before) > 0) throw new ApiError('ORDER_HAS_BALANCE');
    // Antarannya memuat nama dan alamat pemilik lama.
    if (moved && (await tx.trip.count({ where: { orderId, status: { notIn: ['done', 'cancelled'] } } }))) throw new ApiError('TRIP_OPEN');
    const { phoneKey } = await tx.customer.findUniqueOrThrow({ where: { id: customerId }, select: { phoneKey: true } });

    const lines = await price(tx, input.lines, input.speed, { before, now: ctx.recordedAt ?? ctx.now });
    // Tidak dikirim = tidak diubah, sejauh masih muat di baris yang baru.
    const kept = moved ? [] : coverOf(before);
    const cover =
      input.cover ??
      lines.flatMap((line) => {
        const qtyCenti = canCover(line, input.speed) ? Math.min(line.qtyCenti, kept.find((c) => c.serviceId === line.serviceId)?.qtyCenti ?? 0) : 0;
        return qtyCenti ? [{ serviceId: line.serviceId, qtyCenti }] : [];
      });
    checkCover(lines, input.speed, cover);

    const code = input.promoCode === undefined ? before.promoCode : input.promoCode;
    const use = { customer: { id: customerId, phoneKey }, orderId, day: dayOf(ctx.now, await timezoneOf(tx, branchId)), base: chargeOf(lines, { cover }).total };
    const promo = code === null ? null : code === before.promoCode ? await keepPromo(tx, before.promoId!, use, moved) : await takePromo(tx, code, use);
    const charge = chargeOf(lines, { cover, promo, fee: before.fee });
    requireAgreed(charge, input.expectedTotal);
    if (charge.total < netPaid(before) && !input.allowExcess) throw new ApiError('TOTAL_BELOW_PAID');

    const workChanged = !sameWork({ speed: before.speed, lines: before.lines.map(lineDto) }, { speed: input.speed, lines });
    const chargeChanged = code !== before.promoCode || (['subtotal', 'covered', 'discount', 'total'] as const).some((key) => charge[key] !== before[key]);
    const detailsChanged = workChanged || chargeChanged || moved || input.note !== before.note;
    const contentsDiff = diffContents(orderDto(before).contents, input.contents);
    if (!detailsChanged && !contentsDiff) return orderResult(tx, branchId, orderId);

    if (workChanged) {
      await tx.orderLine.deleteMany({ where: { orderId } });
      await tx.orderLine.createMany({ data: lineRows(lines).map((l) => ({ ...l, orderId })) });
    }
    if (moved) await setCover(tx, ctx, rev, before, []);
    await setCover(tx, ctx, rev, { id: orderId, customerId }, cover);
    await touch(tx, orderId, rev, {
      customerId,
      speed: input.speed,
      ...charge,
      ...promoRow(promo),
      ...input.contents,
      note: input.note,
      // Mengubah catatan atau isi cucian tidak menggeser tenggat.
      ...(workChanged ? { dueAt: dueFrom(before.receivedAt, lines) } : {}),
      // Link yang sudah dipegang orang sebelumnya tidak boleh membuka cucian orang lain.
      ...(moved && before.trackToken ? { trackToken: newToken(), trackIssuedAt: new Date() } : {}),
      editRev: { increment: 1 },
    });
    if (moved) await lastOrderAt(tx, customerId, before.receivedAt, rev);
    const events: EventBody[] = [
      ...(detailsChanged ? [{ kind: 'details_edited' as const, data: { total: [before.total, charge.total] as [number, number] } }] : []),
      ...(contentsDiff ? [{ kind: 'contents_edited' as const, data: contentsDiff }] : []),
    ];
    for (const [i, event] of events.entries()) {
      await addEvent(tx, { ...ctx, now: new Date(ctx.now.getTime() + i) }, orderId, i === 0 ? input.eventId : randomUUID(), event);
    }
    return orderResult(tx, branchId, orderId);
  });
}

export function changeStage(context: Context, orderId: string, input: z.output<typeof stageSchema>): Promise<OrderResultDto> {
  const { branchId } = context;
  return inBranch(context, async (tx, rev) => {
    const order = await loadOrder(tx, branchId, orderId);
    if (await alreadyDone(tx, orderId, input.eventId)) return orderResult(tx, branchId, orderId);
    if (order.cancelledAt) throw new ApiError('ORDER_CLOSED');
    // Dua orang menekan tombol yang sama: yang kedua tidak melompati satu tahap.
    if (order.stage === input.to) return orderResult(tx, branchId, orderId);
    if (order.stage !== input.from) throw new ApiError('STALE');
    await advance(tx, context, rev, order, input.to, input.eventId);
    return orderResult(tx, branchId, orderId);
  });
}

const sameMoney = (row: { orderId: string; amount: number; method: string }, orderId: string, input: { amount: number; method: string }) =>
  row.orderId === orderId && row.amount === input.amount && row.method === input.method;

export function addPayment(context: Context, orderId: string, input: z.output<typeof paymentSchema>, payerId?: string): Promise<OrderResultDto> {
  const { branchId } = context;
  const { id, method, amount } = input;
  return inBranch(context, async (tx, rev) => {
    const order = await loadOrder(tx, branchId, orderId);
    if (payerId && order.customerId !== payerId) throw new ApiError('NOT_FOUND');
    const existing = await tx.payment.findUnique({ where: { id } });
    if (existing) {
      if (!sameMoney(existing, orderId, input)) throw new ApiError('ID_CONFLICT');
      return orderResult(tx, branchId, orderId);
    }
    // Pemilik pesanan bisa sudah berubah saat antrean dari HP lain masuk.
    if (input.customerId && input.customerId !== order.customerId) throw new ApiError('STALE');
    if (method === 'balance' && !payerId && !input.customerId) throw new ApiError('STALE');
    // Uang tunai yang sudah di tangan harus tercatat; saldo belum berpindah ke mana-mana, jadi tidak perlu kelonggaran itu.
    if (!input.allowExcess || method === 'balance') {
      if (order.cancelledAt) throw new ApiError('ORDER_CLOSED');
      if (amount > order.total - netPaid(order)) throw new ApiError('PAYMENT_TOO_LARGE');
    }
    const ctx = notBefore(context, order);
    if (method === 'balance') await post(tx, ctx, rev, order.customerId, { kind: 'pay', balance: -amount, orderId }, id);
    await tx.payment.create({ data: { id, method, amount, orderId, accountId: ctx.accountId, paidAt: ctx.now } });
    await touch(tx, orderId, rev);
    await addEvent(tx, ctx, orderId, id, { kind: 'paid', data: { method, amount } });
    await settlePoints(tx, ctx, rev, await loadOrder(tx, branchId, orderId));
    return orderResult(tx, branchId, orderId);
  });
}

/** Pengembalian adalah catatan baru. Yang lewat saldo langsung bisa dipakai pelanggan lagi. */
async function giveBack(tx: Tx, ctx: Context, rev: number, { id: orderId, customerId }: OrderRow, { id, method, amount, reason }: Pick<z.output<typeof refundSchema>, 'id' | 'method' | 'amount' | 'reason'>): Promise<void> {
  if (method === 'balance') await post(tx, ctx, rev, customerId, { kind: 'pay_back', balance: amount, orderId, note: reason }, id);
  await tx.refund.create({ data: { id, method, amount, reason, orderId, accountId: ctx.accountId, refundedAt: ctx.now } });
  await addEvent(tx, ctx, orderId, id, { kind: 'refunded', data: { method, amount, reason } });
}

/** Tidak pernah melebihi uang yang masih dipegang toko untuk pesanan ini. */
export function addRefund(context: Context, orderId: string, input: z.output<typeof refundSchema>): Promise<OrderResultDto> {
  const { branchId } = context;
  return inBranch(context, async (tx, rev) => {
    const order = await loadOrder(tx, branchId, orderId);
    const existing = await tx.refund.findUnique({ where: { id: input.id } });
    if (existing) {
      if (!sameMoney(existing, orderId, input)) throw new ApiError('ID_CONFLICT');
      return orderResult(tx, branchId, orderId);
    }
    if ((input.customerId || input.method === 'balance') && input.customerId !== order.customerId) throw new ApiError('STALE');
    if (input.amount > netPaid(order)) throw new ApiError('REFUND_TOO_LARGE');
    const ctx = notBefore(context, order);
    await giveBack(tx, ctx, rev, order, input);
    await touch(tx, orderId, rev);
    // Aturan poin yang baru dinyalakan tidak boleh memberi poin lewat sebuah pengembalian.
    await settlePoints(tx, ctx, rev, await loadOrder(tx, branchId, orderId), { gain: false });
    return orderResult(tx, branchId, orderId);
  });
}

/** Kejadian yang tidak mengubah rincian pesanannya. */
function noteEvent(context: Context, orderId: string, eventId: string, event: EventBody, data: object = {}): Promise<OrderResultDto> {
  const { branchId } = context;
  return inBranch(context, async (tx, rev) => {
    const order = await loadOrder(tx, branchId, orderId);
    if (!(await alreadyDone(tx, orderId, eventId))) {
      if (event.kind === 'track_link' && event.data.on && !validTrack(new Date(), order.cancelledAt ?? (order.stage === 'picked_up' ? order.stageAt : null))) throw new ApiError('LINK_INVALID');
      await touch(tx, orderId, rev, data);
      await addEvent(tx, notBefore(context, order), orderId, eventId, event);
    }
    return orderResult(tx, branchId, orderId);
  });
}
export const recordContact = (ctx: Context, orderId: string, { eventId, about }: z.output<typeof contactSchema>) => noteEvent(ctx, orderId, eventId, { kind: 'contacted', data: { about } });
/** Nota yang benar-benar dikirim atau dibuka. Sidiknya menolak kiriman kedua dengan teks yang sama. */
export const recordNotaSend = (ctx: Context, orderId: string, eventId: string, digest: string) =>
  noteEvent(ctx, orderId, eventId, { kind: 'contacted', data: { about: 'nota', digest } });
export const recordDrop = (ctx: Context, orderId: string, { eventId, what, method, amount }: z.output<typeof dropSchema>) =>
  noteEvent(ctx, orderId, eventId, { kind: 'money_dropped', data: { what, method, amount } });
/** Mematikan link lacak, atau menggantinya dengan yang baru; link lamanya langsung tidak berlaku. */
export const setTrackLink = (ctx: Context, orderId: string, { eventId, on }: z.output<typeof trackLinkSchema>) =>
  noteEvent(ctx, orderId, eventId, { kind: 'track_link', data: { on } }, { trackToken: on ? newToken() : null, trackIssuedAt: on ? new Date() : null });

/** Kg paket, jatah promo, dan bagian yang dibayar dari saldo kembali sendiri. Uang tunai tetap ditagih sebagai "harus dikembalikan". */
export function cancelOrder(context: Context, orderId: string, input: z.output<typeof cancelSchema>): Promise<OrderResultDto> {
  const { branchId } = context;
  return inBranch(context, async (tx, rev) => {
    const order = await loadOrder(tx, branchId, orderId);
    if (order.cancelledAt || (await alreadyDone(tx, orderId, input.eventId))) return orderResult(tx, branchId, orderId);
    if (order.stage === 'picked_up') throw new ApiError('ORDER_CLOSED');
    const ctx = notBefore(context, order);
    await touch(tx, orderId, rev, { cancelledAt: ctx.now, cancelReason: input.reason });
    await addEvent(tx, ctx, orderId, input.eventId, { kind: 'cancelled', data: { reason: input.reason } });
    await cancelTrips(tx, ctx, rev, { orderId });
    await setCover(tx, ctx, rev, order, []);
    const fromBalance = netBalance(order);
    if (fromBalance > 0) await giveBack(tx, { ...ctx, now: new Date(ctx.now.getTime() + 1) }, rev, order, { id: randomUUID(), method: 'balance', amount: fromBalance, reason: input.reason });
    await settlePoints(tx, ctx, rev, await loadOrder(tx, branchId, orderId));
    return orderResult(tx, branchId, orderId);
  });
}

export const readOrder = (db: Db, branchId: string, orderId: string): Promise<OrderResultDto> => orderResult(db, branchId, orderId);

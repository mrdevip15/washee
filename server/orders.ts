/**
 * Semua perubahan pesanan. Aturan umum:
 * - satu transaksi per permintaan, dan setiap transaksi mengunci cabangnya (lihat context.ts);
 * - setiap permintaan membawa ID dari perangkat, jadi kiriman ulang mengembalikan hasil yang sudah ada;
 * - total, tenggat, dan sisa bayar dihitung di sini. `expectedTotal` hanya dipakai untuk menolak bila
 *   kasir melihat angka yang berbeda.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type { OrderEventDto, OrderResultDto } from '../shared/api';
import { diffContents } from '../shared/changes';
import { countPieces } from '../shared/domain';
import { dueFrom, priceLines, sameWork, type LineInput } from '../shared/pricing';
import type { cancelSchema, contactSchema, dropSchema, orderCreateSchema, orderUpdateSchema, paymentSchema, refundSchema, stageSchema } from '../shared/schemas';
import { inBranch, traceOf, type Context } from './context';
import type { Db, Tx } from './db';
import { customerDto, lineDto, netPaid, orderDto, orderInclude, type OrderRow } from './dto';
import { ApiError } from './errors';
import { servicesAt } from './prices';

type EventBody = OrderEventDto extends infer E ? (E extends OrderEventDto ? Pick<E, 'kind' | 'data'> : never) : never;

export async function loadOrder(tx: Tx, branchId: string, id: string): Promise<OrderRow> {
  const order = await tx.order.findFirst({ where: { id, branchId }, include: orderInclude });
  if (!order) throw new ApiError('NOT_FOUND');
  return order;
}

export async function orderResult(tx: Tx, branchId: string, id: string): Promise<OrderResultDto> {
  const order = await loadOrder(tx, branchId, id);
  const customer = await tx.customer.findUniqueOrThrow({ where: { id: order.customerId } });
  return { order: orderDto(order), customer: customerDto(customer) };
}

/** true bila kejadian ini sudah pernah tersimpan untuk pesanan yang sama (kiriman ulang). */
export async function alreadyDone(tx: Tx, orderId: string, eventId: string): Promise<boolean> {
  const event = await tx.orderEvent.findUnique({ where: { id: eventId }, select: { orderId: true } });
  if (event && event.orderId !== orderId) throw new ApiError('ID_CONFLICT');
  return !!event;
}

export const addEvent = (tx: Tx, ctx: Context, orderId: string, id: string, { kind, data }: EventBody) =>
  tx.orderEvent.create({ data: { id, orderId, kind, data, ...traceOf(ctx) } });

/** Tidak ada kejadian yang lebih awal daripada penerimaan cuciannya, sekalipun jam perangkatnya mundur. */
const notBefore = (ctx: Context, order: Pick<OrderRow, 'receivedAt'>): Context => (ctx.now < order.receivedAt ? { ...ctx, now: order.receivedAt } : ctx);

/** Menandai pesanan berubah, supaya perangkat lain ikut memuatnya. */
export const touch = (tx: Tx, orderId: string, rev: number, data: object = {}) => tx.order.update({ where: { id: orderId }, data: { ...data, version: { increment: 1 }, rev } });

type WorkInput = z.output<typeof orderCreateSchema> | z.output<typeof orderUpdateSchema>;

async function resolveCustomer(tx: Tx, branchId: string, input: WorkInput['customer'], rev: number): Promise<string> {
  const existing = await tx.customer.findUnique({ where: { id: input.id } });
  if (existing) {
    if (existing.branchId !== branchId) throw new ApiError('name' in input ? 'ID_CONFLICT' : 'CUSTOMER_NOT_FOUND');
    return existing.id;
  }
  if (!('name' in input)) throw new ApiError('CUSTOMER_NOT_FOUND');
  await tx.customer.create({ data: { id: input.id, branchId, name: input.name, phone: input.phone, rev } });
  return input.id;
}

async function price(tx: Tx, lines: LineInput[], speed: WorkInput['speed'], expectedTotal: number, { before, pricesAt, now }: { before?: OrderRow; pricesAt?: number; now: Date }) {
  const ids = lines.map((l) => l.serviceId);
  const services = pricesAt === undefined ? await tx.service.findMany({ where: { id: { in: ids } } }) : await servicesAt(tx, ids, pricesAt, now);
  const priced = priceLines(lines, speed, services, before && { speed: before.speed, lines: before.lines.map(lineDto) });
  if (!priced.ok) throw new ApiError(priced.error);
  if (priced.total !== expectedTotal) throw new ApiError('PRICE_CHANGED');
  return priced;
}

const lineRows = (lines: Awaited<ReturnType<typeof price>>['lines']) => lines.map((l, position) => ({ ...l, position }));

export function createOrder(ctx: Context, { meta: _, ...input }: z.output<typeof orderCreateSchema>): Promise<OrderResultDto> {
  const { branchId, now } = ctx;
  const digest = createHash('sha256').update(JSON.stringify(input)).digest('hex');
  return inBranch(ctx, async (tx, rev) => {
    const existing = await tx.order.findUnique({ where: { id: input.id }, select: { branchId: true, createdDigest: true } });
    if (existing) {
      if (existing.branchId !== branchId || existing.createdDigest !== digest) throw new ApiError('ID_CONFLICT');
      return orderResult(tx, branchId, input.id);
    }

    const { lines, total } = await price(tx, input.lines, input.speed, input.expectedTotal, { pricesAt: input.pricesAt, now: ctx.recordedAt ?? now });
    const customerId = await resolveCustomer(tx, branchId, input.customer, rev);
    const paying = input.payment ? (input.payment.amount ?? total) : 0;
    if (paying > total) throw new ApiError('PAYMENT_TOO_LARGE');

    const [{ lastTagNo: tagNo }] = await tx.$queryRaw<{ lastTagNo: number }[]>`UPDATE "Branch" SET "lastTagNo" = "lastTagNo" + 1 WHERE id = ${branchId}::uuid RETURNING "lastTagNo"`;
    await tx.order.create({
      data: {
        id: input.id,
        branchId,
        tagNo,
        customerId,
        speed: input.speed,
        total,
        ...input.contents,
        note: input.note,
        receivedAt: now,
        dueAt: dueFrom(now, lines),
        stageAt: now,
        createdDigest: digest,
        rev,
        lines: { create: lineRows(lines) },
      },
    });
    await tx.customer.updateMany({ where: { id: customerId, OR: [{ lastOrderAt: null }, { lastOrderAt: { lt: now } }] }, data: { lastOrderAt: now, rev } });
    await addEvent(tx, ctx, input.id, input.id, { kind: 'created', data: { pieces: countPieces(input.contents) } });
    if (input.payment && paying > 0) {
      const { id, method } = input.payment;
      await tx.payment.create({ data: { id, orderId: input.id, method, amount: paying, accountId: ctx.accountId, paidAt: now } });
      await addEvent(tx, { ...ctx, now: new Date(now.getTime() + 1) }, input.id, id, { kind: 'paid', data: { method, amount: paying } });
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

    const { lines, total } = await price(tx, input.lines, input.speed, input.expectedTotal, { before, now: ctx.recordedAt ?? ctx.now });
    if (total < netPaid(before) && !input.allowExcess) throw new ApiError('TOTAL_BELOW_PAID');
    const customerId = await resolveCustomer(tx, branchId, input.customer, rev);

    const workChanged = !sameWork({ speed: before.speed, lines: before.lines.map(lineDto) }, { speed: input.speed, lines });
    const detailsChanged = workChanged || customerId !== before.customerId || input.note !== before.note;
    const contentsDiff = diffContents(orderDto(before).contents, input.contents);
    if (!detailsChanged && !contentsDiff) return orderResult(tx, branchId, orderId);

    if (workChanged) {
      await tx.orderLine.deleteMany({ where: { orderId } });
      await tx.orderLine.createMany({ data: lineRows(lines).map((l) => ({ ...l, orderId })) });
    }
    await touch(tx, orderId, rev, {
      customerId,
      speed: input.speed,
      total,
      ...input.contents,
      note: input.note,
      // Mengubah catatan atau isi cucian tidak menggeser tenggat.
      ...(workChanged ? { dueAt: dueFrom(before.receivedAt, lines) } : {}),
      editRev: { increment: 1 },
    });
    if (customerId !== before.customerId) await tx.customer.updateMany({ where: { id: customerId, OR: [{ lastOrderAt: null }, { lastOrderAt: { lt: before.receivedAt } }] }, data: { lastOrderAt: before.receivedAt, rev } });
    const events: EventBody[] = [
      ...(detailsChanged ? [{ kind: 'details_edited' as const, data: { total: [before.total, total] as [number, number] } }] : []),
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
    const ctx = notBefore(context, order);
    await touch(tx, orderId, rev, { stage: input.to, stageAt: ctx.now });
    await addEvent(tx, ctx, orderId, input.eventId, { kind: 'stage_changed', data: { from: input.from, to: input.to } });
    return orderResult(tx, branchId, orderId);
  });
}

const sameMoney = (row: { orderId: string; amount: number; method: string }, orderId: string, input: { amount: number; method: string }) =>
  row.orderId === orderId && row.amount === input.amount && row.method === input.method;

export function addPayment(context: Context, orderId: string, input: z.output<typeof paymentSchema>): Promise<OrderResultDto> {
  const { branchId } = context;
  const { id, method, amount } = input;
  return inBranch(context, async (tx, rev) => {
    const order = await loadOrder(tx, branchId, orderId);
    const existing = await tx.payment.findUnique({ where: { id } });
    if (existing) {
      if (!sameMoney(existing, orderId, input)) throw new ApiError('ID_CONFLICT');
      return orderResult(tx, branchId, orderId);
    }
    if (!input.allowExcess) {
      if (order.cancelledAt) throw new ApiError('ORDER_CLOSED');
      if (amount > order.total - netPaid(order)) throw new ApiError('PAYMENT_TOO_LARGE');
    }
    const ctx = notBefore(context, order);
    await tx.payment.create({ data: { id, method, amount, orderId, accountId: ctx.accountId, paidAt: ctx.now } });
    await touch(tx, orderId, rev);
    await addEvent(tx, ctx, orderId, id, { kind: 'paid', data: { method, amount } });
    return orderResult(tx, branchId, orderId);
  });
}

/** Pengembalian adalah catatan baru, dan tidak pernah melebihi uang yang masih dipegang toko untuk pesanan ini. */
export function addRefund(context: Context, orderId: string, input: z.output<typeof refundSchema>): Promise<OrderResultDto> {
  const { branchId } = context;
  const { id, method, amount, reason } = input;
  return inBranch(context, async (tx, rev) => {
    const order = await loadOrder(tx, branchId, orderId);
    const existing = await tx.refund.findUnique({ where: { id } });
    if (existing) {
      if (!sameMoney(existing, orderId, input)) throw new ApiError('ID_CONFLICT');
      return orderResult(tx, branchId, orderId);
    }
    if (amount > netPaid(order)) throw new ApiError('REFUND_TOO_LARGE');
    const ctx = notBefore(context, order);
    await tx.refund.create({ data: { id, method, amount, reason, orderId, accountId: ctx.accountId, refundedAt: ctx.now } });
    await touch(tx, orderId, rev);
    await addEvent(tx, ctx, orderId, id, { kind: 'refunded', data: { method, amount, reason } });
    return orderResult(tx, branchId, orderId);
  });
}

/** Kejadian yang tidak mengubah pesanannya: chat WhatsApp dibuka, atau uang offline yang tidak jadi dicatat. */
function noteEvent(context: Context, orderId: string, eventId: string, event: EventBody): Promise<OrderResultDto> {
  const { branchId } = context;
  return inBranch(context, async (tx, rev) => {
    const order = await loadOrder(tx, branchId, orderId);
    if (!(await alreadyDone(tx, orderId, eventId))) {
      await touch(tx, orderId, rev);
      await addEvent(tx, notBefore(context, order), orderId, eventId, event);
    }
    return orderResult(tx, branchId, orderId);
  });
}
export const recordContact = (ctx: Context, orderId: string, { eventId, about }: z.output<typeof contactSchema>) => noteEvent(ctx, orderId, eventId, { kind: 'contacted', data: { about } });
export const recordDrop = (ctx: Context, orderId: string, { eventId, what, method, amount }: z.output<typeof dropSchema>) =>
  noteEvent(ctx, orderId, eventId, { kind: 'money_dropped', data: { what, method, amount } });

export function cancelOrder(context: Context, orderId: string, input: z.output<typeof cancelSchema>): Promise<OrderResultDto> {
  const { branchId } = context;
  return inBranch(context, async (tx, rev) => {
    const order = await loadOrder(tx, branchId, orderId);
    if (order.cancelledAt || (await alreadyDone(tx, orderId, input.eventId))) return orderResult(tx, branchId, orderId);
    if (order.stage === 'picked_up') throw new ApiError('ORDER_CLOSED');
    const ctx = notBefore(context, order);
    await touch(tx, orderId, rev, { cancelledAt: ctx.now, cancelReason: input.reason });
    await addEvent(tx, ctx, orderId, input.eventId, { kind: 'cancelled', data: { reason: input.reason } });
    return orderResult(tx, branchId, orderId);
  });
}

export const readOrder = (db: Db, branchId: string, orderId: string): Promise<OrderResultDto> => orderResult(db, branchId, orderId);

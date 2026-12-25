/**
 * Semua perubahan pesanan. Aturan umum:
 * - satu transaksi per permintaan, dan setiap transaksi mengunci baris Branch lebih dulu, jadi perubahan
 *   di satu cabang berjalan berurutan (nomor tag, sisa bayar, dan kursor sinkron tidak bisa balapan);
 * - setiap permintaan membawa ID dari perangkat, jadi kiriman ulang mengembalikan hasil yang sudah ada;
 * - total, tenggat, dan sisa bayar dihitung di sini. `expectedTotal` hanya dipakai untuk menolak bila
 *   kasir melihat angka yang berbeda.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type { ContentsDiff, OrderEventDto, OrderResultDto } from '../shared/api';
import { countPieces, GARMENTS, type Contents } from '../shared/domain';
import { dueFrom, priceLines, sameWork, type LineInput } from '../shared/pricing';
import type { cancelSchema, orderCreateSchema, orderUpdateSchema, paymentSchema, stageSchema } from '../shared/schemas';
import type { Db, Tx } from './db';
import { customerDto, lineDto, orderDto, orderInclude, paidOf, type OrderRow } from './dto';
import { ApiError } from './errors';

interface Context {
  db: Db;
  branchId: string;
  accountId: string;
  now: Date;
}

type EventBody = OrderEventDto extends infer E ? (E extends OrderEventDto ? Pick<E, 'kind' | 'data'> : never) : never;

async function inBranch<T>({ db, branchId }: Context, work: (tx: Tx, rev: number) => Promise<T>): Promise<T> {
  return db.$transaction(
    async (tx) => {
      const [branch] = await tx.$queryRaw<{ rev: number }[]>`UPDATE "Branch" SET rev = rev + 1 WHERE id = ${branchId}::uuid AND active RETURNING rev`;
      if (!branch) throw new ApiError('NOT_FOUND');
      return work(tx, branch.rev);
    },
    { maxWait: 5_000, timeout: 10_000 },
  );
}

async function load(tx: Tx, branchId: string, id: string): Promise<OrderRow> {
  const order = await tx.order.findFirst({ where: { id, branchId }, include: orderInclude });
  if (!order) throw new ApiError('NOT_FOUND');
  return order;
}

async function result(tx: Tx, branchId: string, id: string): Promise<OrderResultDto> {
  const order = await load(tx, branchId, id);
  const customer = await tx.customer.findUniqueOrThrow({ where: { id: order.customerId } });
  return { order: orderDto(order), customer: customerDto(customer) };
}

/** true bila kejadian ini sudah pernah tersimpan untuk pesanan yang sama (kiriman ulang). */
async function alreadyDone(tx: Tx, orderId: string, eventId: string): Promise<boolean> {
  const event = await tx.orderEvent.findUnique({ where: { id: eventId }, select: { orderId: true } });
  if (event && event.orderId !== orderId) throw new ApiError('ID_CONFLICT');
  return !!event;
}

const addEvent = (tx: Tx, { accountId, now }: Context, orderId: string, id: string, { kind, data }: EventBody) =>
  tx.orderEvent.create({ data: { id, orderId, kind, data, accountId, at: now } });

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

async function price(tx: Tx, lines: LineInput[], speed: WorkInput['speed'], expectedTotal: number, before?: OrderRow) {
  const services = await tx.service.findMany({ where: { id: { in: lines.map((l) => l.serviceId) } } });
  const priced = priceLines(lines, speed, services, before && { speed: before.speed, lines: before.lines.map(lineDto) });
  if (!priced.ok) throw new ApiError(priced.error);
  if (priced.total !== expectedTotal) throw new ApiError('PRICE_CHANGED');
  return priced;
}

const lineRows = (lines: Awaited<ReturnType<typeof price>>['lines']) => lines.map((l, position) => ({ ...l, position }));

export function createOrder(ctx: Context, input: z.output<typeof orderCreateSchema>): Promise<OrderResultDto> {
  const { branchId, now } = ctx;
  const digest = createHash('sha256').update(JSON.stringify(input)).digest('hex');
  return inBranch(ctx, async (tx, rev) => {
    const existing = await tx.order.findUnique({ where: { id: input.id }, select: { branchId: true, createdDigest: true } });
    if (existing) {
      if (existing.branchId !== branchId || existing.createdDigest !== digest) throw new ApiError('ID_CONFLICT');
      return result(tx, branchId, input.id);
    }

    const customerId = await resolveCustomer(tx, branchId, input.customer, rev);
    const { lines, total } = await price(tx, input.lines, input.speed, input.expectedTotal);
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
    await addEvent(tx, ctx, input.id, input.id, { kind: 'created', data: { pieces: countPieces(input.contents) } });
    if (input.payment && paying > 0) {
      const { id, method } = input.payment;
      await tx.payment.create({ data: { id, orderId: input.id, method, amount: paying, accountId: ctx.accountId, paidAt: now } });
      await addEvent(tx, { ...ctx, now: new Date(now.getTime() + 1) }, input.id, id, { kind: 'paid', data: { method, amount: paying } });
    }
    return result(tx, branchId, input.id);
  });
}

function diffContents(before: Contents, after: Contents): ContentsDiff | null {
  const diff: ContentsDiff = {};
  for (const g of GARMENTS) if (before[g] !== after[g]) diff[g] = [before[g], after[g]];
  if (before.othersNote !== after.othersNote) diff.othersNote = [before.othersNote, after.othersNote];
  return Object.keys(diff).length ? diff : null;
}

export function updateOrder(ctx: Context, orderId: string, input: z.output<typeof orderUpdateSchema>): Promise<OrderResultDto> {
  const { branchId, now } = ctx;
  return inBranch(ctx, async (tx, rev) => {
    const before = await load(tx, branchId, orderId);
    if (await alreadyDone(tx, orderId, input.eventId)) return result(tx, branchId, orderId);
    if (before.cancelledAt || before.stage === 'picked_up') throw new ApiError('ORDER_CLOSED');
    if (before.version !== input.baseVersion) throw new ApiError('STALE');

    const customerId = await resolveCustomer(tx, branchId, input.customer, rev);
    const { lines, total } = await price(tx, input.lines, input.speed, input.expectedTotal, before);
    if (total < paidOf(before)) throw new ApiError('TOTAL_BELOW_PAID');

    const workChanged = !sameWork({ speed: before.speed, lines: before.lines.map(lineDto) }, { speed: input.speed, lines });
    const detailsChanged = workChanged || customerId !== before.customerId || input.note !== before.note;
    const contentsDiff = diffContents(orderDto(before).contents, input.contents);
    if (!detailsChanged && !contentsDiff) return result(tx, branchId, orderId);

    if (workChanged) {
      await tx.orderLine.deleteMany({ where: { orderId } });
      await tx.orderLine.createMany({ data: lineRows(lines).map((l) => ({ ...l, orderId })) });
    }
    await tx.order.update({
      where: { id: orderId },
      data: {
        customerId,
        speed: input.speed,
        total,
        ...input.contents,
        note: input.note,
        // Mengubah catatan atau isi cucian tidak menggeser tenggat.
        ...(workChanged ? { dueAt: dueFrom(before.receivedAt, lines) } : {}),
        version: { increment: 1 },
        rev,
      },
    });
    const events: EventBody[] = [
      ...(detailsChanged ? [{ kind: 'details_edited' as const, data: { total: [before.total, total] as [number, number] } }] : []),
      ...(contentsDiff ? [{ kind: 'contents_edited' as const, data: contentsDiff }] : []),
    ];
    for (const [i, event] of events.entries()) {
      await addEvent(tx, { ...ctx, now: new Date(now.getTime() + i) }, orderId, i === 0 ? input.eventId : randomUUID(), event);
    }
    return result(tx, branchId, orderId);
  });
}

export function changeStage(ctx: Context, orderId: string, input: z.output<typeof stageSchema>): Promise<OrderResultDto> {
  const { branchId, now } = ctx;
  return inBranch(ctx, async (tx, rev) => {
    const order = await load(tx, branchId, orderId);
    if (await alreadyDone(tx, orderId, input.eventId)) return result(tx, branchId, orderId);
    if (order.cancelledAt) throw new ApiError('ORDER_CLOSED');
    // Dua orang menekan tombol yang sama: yang kedua tidak melompati satu tahap.
    if (order.stage === input.to) return result(tx, branchId, orderId);
    if (order.stage !== input.from) throw new ApiError('STALE');
    await tx.order.update({ where: { id: orderId }, data: { stage: input.to, stageAt: now, version: { increment: 1 }, rev } });
    await addEvent(tx, ctx, orderId, input.eventId, { kind: 'stage_changed', data: { from: input.from, to: input.to } });
    return result(tx, branchId, orderId);
  });
}

export function addPayment(ctx: Context, orderId: string, input: z.output<typeof paymentSchema>): Promise<OrderResultDto> {
  const { branchId, now } = ctx;
  return inBranch(ctx, async (tx, rev) => {
    const order = await load(tx, branchId, orderId);
    const existing = await tx.payment.findUnique({ where: { id: input.id } });
    if (existing) {
      if (existing.orderId !== orderId || existing.amount !== input.amount || existing.method !== input.method) throw new ApiError('ID_CONFLICT');
      return result(tx, branchId, orderId);
    }
    if (order.cancelledAt) throw new ApiError('ORDER_CLOSED');
    if (input.amount > order.total - paidOf(order)) throw new ApiError('PAYMENT_TOO_LARGE');
    await tx.payment.create({ data: { ...input, orderId, accountId: ctx.accountId, paidAt: now } });
    await tx.order.update({ where: { id: orderId }, data: { version: { increment: 1 }, rev } });
    await addEvent(tx, ctx, orderId, input.id, { kind: 'paid', data: { method: input.method, amount: input.amount } });
    return result(tx, branchId, orderId);
  });
}

export function cancelOrder(ctx: Context, orderId: string, input: z.output<typeof cancelSchema>): Promise<OrderResultDto> {
  const { branchId, now } = ctx;
  return inBranch(ctx, async (tx, rev) => {
    const order = await load(tx, branchId, orderId);
    if (order.cancelledAt || (await alreadyDone(tx, orderId, input.eventId))) return result(tx, branchId, orderId);
    if (order.stage === 'picked_up') throw new ApiError('ORDER_CLOSED');
    await tx.order.update({ where: { id: orderId }, data: { cancelledAt: now, cancelReason: input.reason, version: { increment: 1 }, rev } });
    await addEvent(tx, ctx, orderId, input.eventId, { kind: 'cancelled', data: { reason: input.reason } });
    return result(tx, branchId, orderId);
  });
}

export async function readOrder(db: Db, branchId: string, orderId: string): Promise<OrderResultDto> {
  return result(db, branchId, orderId);
}

/** Potongan kecil yang dipakai semua perubahan pesanan: memuat, menandai berubah, dan mencatat jejaknya. */
import { randomBytes, randomUUID } from 'node:crypto';
import type { OrderEventDto, OrderResultDto } from '../shared/api';
import { isChargedTrip } from '../shared/domain';
import { traceOf, type Context } from './context';
import type { Tx } from './db';
import { customerDto, customerInclude, orderDto, orderInclude, type OrderRow } from './dto';
import { ApiError } from './errors';

/** Kunci link untuk pelanggan: 128 bit acak. */
export const newToken = () => randomBytes(16).toString('base64url');

export type EventBody = OrderEventDto extends infer E ? (E extends OrderEventDto ? Pick<E, 'kind' | 'data'> : never) : never;

export async function loadOrder(tx: Tx, branchId: string, id: string): Promise<OrderRow> {
  const order = await tx.order.findFirst({ where: { id, branchId }, include: orderInclude });
  if (!order) throw new ApiError('NOT_FOUND');
  return order;
}

export async function orderResult(tx: Tx, branchId: string, id: string): Promise<OrderResultDto> {
  const order = await loadOrder(tx, branchId, id);
  const customer = await tx.customer.findUniqueOrThrow({ where: { id: order.customerId }, include: customerInclude });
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
export const notBefore = (ctx: Context, order: Pick<OrderRow, 'receivedAt'>): Context => (ctx.now < order.receivedAt ? { ...ctx, now: order.receivedAt } : ctx);

/** Menandai pesanan berubah, supaya perangkat lain ikut memuatnya. */
export const touch = (tx: Tx, orderId: string, rev: number, data: object = {}) => tx.order.update({ where: { id: orderId }, data: { ...data, version: { increment: 1 }, rev } });

export const feeOf = (trips: { status: Parameters<typeof isChargedTrip>[0]; fee: number }[]) => trips.filter((t) => isChargedTrip(t.status)).reduce((sum, t) => sum + t.fee, 0);

/** Menyamakan ongkos di pesanan dengan antar-jemputnya. Pesanan batal tidak menagih apa pun, jadi dibiarkan. */
export async function recharge(tx: Tx, ctx: Context, rev: number, orderId: string): Promise<void> {
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { trips: true } });
  const fee = feeOf(order.trips);
  if (order.cancelledAt || fee === order.fee) return;
  const total = order.total - order.fee + fee;
  await touch(tx, orderId, rev, { fee, total });
  await addEvent(tx, notBefore(ctx, order), orderId, randomUUID(), { kind: 'details_edited', data: { total: [order.total, total] } });
}

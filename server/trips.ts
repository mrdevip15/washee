/** Antar-jemput: jadwal, kurir, dan statusnya. Mengantar sampai selesai berarti cuciannya sudah diambil pelanggan. */
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type { TripResultDto } from '../shared/api';
import { dayOf } from '../shared/days';
import { isOpenTrip, TRIP_NEXT, type Stage, type Timezone, type TripStatus } from '../shared/domain';
import type { myDeliverySchema, tripPlanSchema, tripSchema, tripStatusSchema } from '../shared/schemas';
import { isSlotOpen, type Slot } from '../shared/slots';
import { inBranch, traceOf, type Context } from './context';
import type { Tx } from './db';
import { bookingDto, bookingInclude, tripDto, tripInclude, type OrderRow, type TripRow } from './dto';
import { ApiError } from './errors';
import type { Prisma } from './generated/prisma/client';
import { addEvent, loadOrder, notBefore, orderResult, recharge, touch } from './order-store';
import { matchingPin, pinMatching, rememberAddress } from './place';
import { settlePoints } from './wallet';

export async function timezoneOf(tx: Tx, branchId: string): Promise<Timezone> {
  return (await tx.branch.findUniqueOrThrow({ where: { id: branchId }, select: { timezone: true } })).timezone as Timezone;
}

export async function requireSlot(tx: Tx, ctx: Context, day: string | null, slot: Slot | null): Promise<void> {
  if (day !== null && slot !== null && !isSlotOpen(day, slot, ctx.now, await timezoneOf(tx, ctx.branchId))) throw new ApiError('SLOT_CLOSED');
}

export async function requireCourier(tx: Tx, branchId: string, courierId: string | null): Promise<void> {
  if (courierId === null) return;
  const found = await tx.account.findFirst({ where: { id: courierId, active: true, role: { not: 'CUSTOMER' }, OR: [{ role: 'OWNER' }, { branches: { some: { branchId } } }] }, select: { id: true } });
  if (!found) throw new ApiError('VALIDATION', { fields: ['courierId'] });
}

export async function tripResult(tx: Tx, branchId: string, { bookingId, orderId }: { bookingId: string | null; orderId: string | null }): Promise<TripResultDto> {
  const same: Prisma.TripWhereInput[] = [...(bookingId ? [{ bookingId }] : []), ...(orderId ? [{ orderId }] : [])];
  const trips = await tx.trip.findMany({ where: { branchId, OR: same }, include: tripInclude, orderBy: { createdAt: 'asc' } });
  const booking = bookingId && (await tx.booking.findUnique({ where: { id: bookingId }, include: bookingInclude }));
  const order = orderId ? await orderResult(tx, branchId, orderId) : null;
  return { trips: trips.map(tripDto), booking: booking ? bookingDto(booking) : null, order: order?.order ?? null, customer: order?.customer ?? null };
}

export type NewTrip = Pick<Prisma.TripUncheckedCreateInput, 'kind' | 'status' | 'name' | 'phone' | 'address'> & Partial<Prisma.TripUncheckedCreateInput>;

export async function addTrip(tx: Tx, ctx: Context, rev: number, trip: NewTrip): Promise<void> {
  const id = trip.id ?? randomUUID();
  await tx.trip.create({ data: { ...trip, id, branchId: ctx.branchId, statusAt: ctx.now, rev } });
  await tx.tripEvent.create({ data: { id, tripId: id, status: trip.status!, ...traceOf(ctx) } });
}

export async function setTripStatus(tx: Tx, ctx: Context, rev: number, tripId: string, status: TripStatus, { eventId = randomUUID(), note = '' }: { eventId?: string; note?: string } = {}): Promise<void> {
  await tx.trip.update({ where: { id: tripId }, data: { status, statusAt: ctx.now, version: { increment: 1 }, rev } });
  await tx.tripEvent.create({ data: { id: eventId, tripId, status, note, ...traceOf(ctx) } });
}

/** Menutup perjalanan yang belum selesai, misalnya karena pesanannya batal atau cuciannya diambil sendiri. */
export async function cancelTrips(tx: Tx, ctx: Context, rev: number, where: Prisma.TripWhereInput): Promise<number> {
  const trips = await tx.trip.findMany({ where: { ...where, branchId: ctx.branchId, status: { notIn: ['done', 'cancelled'] } }, select: { id: true } });
  for (const { id } of trips) await setTripStatus(tx, ctx, rev, id, 'cancelled');
  return trips.length;
}

/** Semua perpindahan tahap lewat sini, juga yang terjadi karena kurir selesai mengantar. */
export async function advance(tx: Tx, context: Context, rev: number, order: OrderRow, to: Stage, eventId: string = randomUUID()): Promise<void> {
  const ctx = notBefore(context, order);
  await touch(tx, order.id, rev, { stage: to, stageAt: ctx.now });
  await addEvent(tx, ctx, order.id, eventId, { kind: 'stage_changed', data: { from: order.stage, to } });
  // Cuciannya sudah di tangan pelanggan, jadi antaran yang masih menunggu tidak akan terjadi dan ongkosnya dihapus.
  if (to === 'picked_up' && (await cancelTrips(tx, ctx, rev, { orderId: order.id, kind: 'delivery' }))) await recharge(tx, ctx, rev, order.id);
  await settlePoints(tx, ctx, rev, await loadOrder(tx, ctx.branchId, order.id));
}

async function loadTrip(tx: Tx, branchId: string, id: string): Promise<TripRow> {
  const trip = await tx.trip.findFirst({ where: { id, branchId }, include: tripInclude });
  if (!trip) throw new ApiError('NOT_FOUND');
  return trip;
}

/** Yang bisa diantar: pesanan berjalan yang belum punya antaran lain. */
export async function requireDeliverable(tx: Tx, order: Pick<OrderRow, 'id' | 'cancelledAt' | 'stage'>): Promise<void> {
  if (order.cancelledAt || order.stage === 'picked_up') throw new ApiError('ORDER_CLOSED');
  if (await tx.trip.count({ where: { orderId: order.id, kind: 'delivery', status: { notIn: ['done', 'cancelled'] } } })) throw new ApiError('TRIP_OPEN');
}

/** Antaran yang diminta di toko atau lewat telepon. */
export function createDelivery(ctx: Context, { orderId, ...plan }: z.output<typeof tripSchema>): Promise<TripResultDto> {
  const { branchId } = ctx;
  return inBranch(ctx, async (tx, rev) => {
    const order = await loadOrder(tx, branchId, orderId);
    const existing = await tx.trip.findUnique({ where: { id: plan.id } });
    if (existing) {
      if (existing.orderId !== orderId) throw new ApiError('ID_CONFLICT');
      return tripResult(tx, branchId, existing);
    }
    await requireDeliverable(tx, order);
    await requireSlot(tx, ctx, plan.day, plan.slot);
    await requireCourier(tx, branchId, plan.courierId);
    const customer = await tx.customer.findUniqueOrThrow({ where: { id: order.customerId } });
    if (!customer.address && plan.address) await tx.customer.update({ where: { id: customer.id }, data: { address: plan.address, rev } });
    const place = matchingPin({ ...customer, address: customer.address || plan.address }, plan.address);
    await addTrip(tx, ctx, rev, { ...plan, kind: 'delivery', status: 'planned', orderId, customerId: customer.id, name: customer.name, phone: customer.phone, ...place });
    await recharge(tx, ctx, rev, orderId);
    return tripResult(tx, branchId, { bookingId: null, orderId });
  });
}

/** Antaran yang diminta pelanggan dari aplikasinya. Baru ditagih setelah toko menyetujuinya. */
export function askDelivery(ctx: Context, customerId: string, orderId: string, { id, address, day, slot }: z.output<typeof myDeliverySchema>): Promise<void> {
  const { branchId } = ctx;
  return inBranch(ctx, async (tx, rev) => {
    const order = await loadOrder(tx, branchId, orderId);
    if (order.customerId !== customerId) throw new ApiError('NOT_FOUND');
    const existing = await tx.trip.findUnique({ where: { id }, select: { orderId: true } });
    if (existing) {
      if (existing.orderId !== orderId) throw new ApiError('ID_CONFLICT');
      return;
    }
    const shop = await tx.shop.findUniqueOrThrow({ where: { id: 1 } });
    if (!shop.bookingOpen) throw new ApiError('BOOKING_OFF');
    await requireDeliverable(tx, order);
    await requireSlot(tx, ctx, day, slot);
    const { name, phone } = await tx.customer.findUniqueOrThrow({ where: { id: customerId }, select: { name: true, phone: true } });
    const place = await rememberAddress(tx, customerId, address, rev);
    await addTrip(tx, ctx, rev, { id, kind: 'delivery', status: 'asked', orderId, customerId, name, phone, address, day, slot, fee: shop.tripFee, ...place });
  });
}

/** Selama belum disetujui, pelanggan boleh menariknya lagi. */
export function withdrawDelivery(ctx: Context, customerId: string, id: string): Promise<void> {
  return inBranch(ctx, async (tx, rev) => {
    const trip = await loadTrip(tx, ctx.branchId, id);
    if (trip.customerId !== customerId || trip.kind !== 'delivery') throw new ApiError('NOT_FOUND');
    if (trip.status === 'cancelled') return;
    if (trip.status !== 'asked') throw new ApiError('TRIP_CLOSED');
    await setTripStatus(tx, ctx, rev, id, 'cancelled');
  });
}

/** Menyetujui permintaan, menjadwalkan ulang yang gagal, atau mengganti jadwal, kurir, alamat, dan ongkosnya. */
export function planTrip(ctx: Context, id: string, { baseVersion, ...plan }: z.output<typeof tripPlanSchema>): Promise<TripResultDto> {
  const { branchId } = ctx;
  return inBranch(ctx, async (tx, rev) => {
    const trip = await loadTrip(tx, branchId, id);
    if (!isOpenTrip(trip.status)) throw new ApiError('TRIP_CLOSED');
    if (trip.version !== baseVersion) throw new ApiError('STALE');
    // Jadwal lama yang tidak disentuh tetap sah walau jamnya sudah lewat.
    if (plan.day !== trip.day || plan.slot !== trip.slot) await requireSlot(tx, ctx, plan.day, plan.slot);
    if (plan.courierId !== trip.courierId) await requireCourier(tx, branchId, plan.courierId);
    const place = plan.address.trim() === trip.address.trim() ? { lat: trip.lat, lng: trip.lng } : trip.customerId ? await pinMatching(tx, trip.customerId, plan.address) : { lat: null, lng: null };
    await tx.trip.update({ where: { id }, data: { ...plan, ...place, version: { increment: 1 }, rev } });
    if (trip.status === 'asked' || trip.status === 'failed') await setTripStatus(tx, ctx, rev, id, 'planned');
    if (trip.orderId) await recharge(tx, ctx, rev, trip.orderId);
    return tripResult(tx, branchId, trip);
  });
}

export function changeTripStatus(ctx: Context, id: string, { eventId, from, to, note }: z.output<typeof tripStatusSchema>): Promise<TripResultDto> {
  const { branchId } = ctx;
  return inBranch(ctx, async (tx, rev) => {
    const trip = await loadTrip(tx, branchId, id);
    const seen = await tx.tripEvent.findUnique({ where: { id: eventId }, select: { tripId: true } });
    if (seen && seen.tripId !== id) throw new ApiError('ID_CONFLICT');
    if (seen || trip.status === to) return tripResult(tx, branchId, trip);
    if (!isOpenTrip(trip.status)) throw new ApiError('TRIP_CLOSED');
    if (trip.status !== from) throw new ApiError('STALE');
    if (!TRIP_NEXT[from].includes(to)) throw new ApiError('VALIDATION', { fields: ['to'] });

    const leaving = trip.kind === 'delivery' && (to === 'on_way' || to === 'done');
    const order = trip.orderId ? await loadOrder(tx, branchId, trip.orderId) : null;
    if (leaving) {
      if (order && (order.cancelledAt || order.stage === 'picked_up')) throw new ApiError('ORDER_CLOSED');
      if (order?.stage !== 'ready') throw new ApiError('ORDER_NOT_READY');
    }
    await setTripStatus(tx, ctx, rev, id, to, { eventId, note });
    if (order) await recharge(tx, ctx, rev, order.id);
    if (order && leaving && to === 'done') await advance(tx, ctx, rev, await loadOrder(tx, branchId, order.id), 'picked_up');
    return tripResult(tx, branchId, trip);
  });
}

/** Hari ini menurut cabang, untuk aturan yang mengikuti tanggal. */
export const todayIn = async (tx: Tx, ctx: Context) => dayOf(ctx.now, await timezoneOf(tx, ctx.branchId));

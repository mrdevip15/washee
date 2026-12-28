/** Pesanan online: permintaan dari rumah yang baru menjadi pesanan setelah cuciannya ditimbang di toko. */
import { createHash } from 'node:crypto';
import type { z } from 'zod';
import type { TripResultDto } from '../shared/api';
import { bookingFee } from '../shared/charge';
import { isOpenBooking, type BookingSource } from '../shared/domain';
import { validTrack } from '../shared/links';
import { phoneKey } from '../shared/phone';
import { priceLines } from '../shared/pricing';
import type { acceptBookingSchema, myBookingSchema, staffBookingSchema } from '../shared/schemas';
import { inBranch, type Context } from './context';
import { resolveCustomer } from './customers';
import type { Tx } from './db';
import { bookingInclude, type BookingRow } from './dto';
import { ApiError } from './errors';
import { newToken } from './order-store';
import { takePromo } from './promos';
import { pinMatching, rememberAddress } from './place';
import { addTrip, cancelTrips, requireCourier, requireSlot, setTripStatus, todayIn, tripResult } from './trips';

/** Permintaan yang masih terbuka untuk satu orang. */
const OPEN_PER_PERSON = 3;
/** Permintaan dari formulir umum yang belum ditanggapi, untuk seluruh cabang: pagar terakhir terhadap kiriman sampah. */
const OPEN_PUBLIC = 60;
const OPEN = { in: ['new' as const, 'accepted' as const] };

type Work = Pick<z.output<typeof myBookingSchema>, 'id' | 'speed' | 'items' | 'note' | 'promoCode' | 'pickup' | 'delivery' | 'address' | 'day' | 'slot'>;
interface Asker {
  customerId: string | null;
  name: string;
  phone: string;
}

const digestOf = (input: object) => createHash('sha256').update(JSON.stringify(input)).digest('hex');

/** Layanannya masih ditawarkan, kecepatannya ada, dan jumlah potongnya bulat. Beratnya sendiri baru perkiraan. */
async function checkWork(tx: Tx, ctx: Context, { items, speed, day, slot }: Work): Promise<void> {
  const services = await tx.service.findMany({ where: { id: { in: items.map((i) => i.serviceId) } } });
  const priced = priceLines(items.map((i) => ({ serviceId: i.serviceId, qtyCenti: i.qtyCenti ?? 100 })), speed, services);
  if (!priced.ok) throw new ApiError(priced.error);
  await requireSlot(tx, ctx, day, slot);
}

const rowOf = ({ id, speed, items, note, promoCode, pickup, delivery, address, day, slot }: Work) => ({ id, speed, items, note, promoCode, pickup, delivery, address: pickup || delivery ? address : '', day, slot });

/** Permintaan dari pelanggan sendiri: lewat akunnya, atau lewat formulir umum bila `customerId` null. */
export function askBooking(ctx: Context, asker: Asker, work: Work): Promise<BookingRow> {
  const { branchId } = ctx;
  const source: BookingSource = asker.customerId ? 'account' : 'public';
  const createdDigest = digestOf({ asker, work });
  return inBranch(ctx, async (tx, rev) => {
    const existing = await tx.booking.findUnique({ where: { id: work.id }, include: bookingInclude });
    if (existing) {
      if (existing.branchId !== branchId || existing.createdDigest !== createdDigest) throw new ApiError('ID_CONFLICT');
      // Hanya kiriman asli boleh menerima link asli. Kiriman ulang tidak boleh mengambil penggantinya.
      if (source === 'public' && (existing.trackChanged || !existing.trackToken || !validTrack(existing.trackIssuedAt, isOpenBooking(existing.status) ? null : existing.handledAt))) throw new ApiError('LINK_INVALID');
      return existing;
    }
    const shop = await tx.shop.findUniqueOrThrow({ where: { id: 1 } });
    if (!shop.bookingOpen || (source === 'public' && !shop.bookingPublic)) throw new ApiError('BOOKING_OFF');
    const key = phoneKey(asker.phone);
    // Kiriman umum dihitung terpisah, supaya orang iseng tidak bisa menghabiskan jatah akun orang lain.
    const mine = asker.customerId ? { customerId: asker.customerId, source: { not: 'public' as const } } : { phoneKey: key, source };
    if ((await tx.booking.count({ where: { ...mine, status: OPEN } })) >= OPEN_PER_PERSON) throw new ApiError('BOOKING_LIMIT');
    if (source === 'public' && (await tx.booking.count({ where: { branchId, source, status: 'new' } })) >= OPEN_PUBLIC) throw new ApiError('BOOKING_LIMIT');
    await checkWork(tx, ctx, work);
    if (work.promoCode) await takePromo(tx, work.promoCode, { customer: asker.customerId ? { id: asker.customerId, phoneKey: key } : null, day: await todayIn(tx, ctx), base: null });

    const row = rowOf(work);
    const place = asker.customerId && row.address ? await rememberAddress(tx, asker.customerId, row.address, rev) : { lat: null, lng: null };
    const tripFee = work.pickup || work.delivery ? shop.tripFee : 0;
    return tx.booking.create({ data: { ...row, ...place, ...asker, branchId, source, phoneKey: key, tripFee, trackToken: newToken(), trackIssuedAt: ctx.now, createdDigest, createdAt: ctx.now, rev }, include: bookingInclude });
  });
}

interface Plan {
  day: string | null;
  slot: BookingRow['slot'];
  fee: number;
  courierId: string | null;
}

/** Jemputannya dijadwalkan sekarang; antarannya menunggu cuciannya siap. */
async function planTrips(tx: Tx, ctx: Context, rev: number, booking: Pick<BookingRow, 'id' | 'pickup' | 'delivery' | 'name' | 'phone' | 'address'>, customerId: string, { day, slot, fee, courierId }: Plan): Promise<void> {
  const place = await pinMatching(tx, customerId, booking.address);
  const base = { bookingId: booking.id, customerId, status: 'planned' as const, name: booking.name, phone: booking.phone, address: booking.address, ...place, fee };
  if (booking.pickup) await addTrip(tx, ctx, rev, { ...base, kind: 'pickup', day, slot, courierId });
  if (booking.delivery) await addTrip(tx, ctx, rev, { ...base, kind: 'delivery' });
}

/** Pesanan lewat telepon atau chat, dicatat staf: langsung diterima. */
export function createStaffBooking(ctx: Context, { customer, fee, courierId, ...work }: z.output<typeof staffBookingSchema>): Promise<TripResultDto> {
  const { branchId } = ctx;
  const createdDigest = digestOf({ customer, fee, courierId, work });
  return inBranch(ctx, async (tx, rev) => {
    const existing = await tx.booking.findUnique({ where: { id: work.id } });
    if (existing) {
      if (existing.branchId !== branchId || existing.createdDigest !== createdDigest) throw new ApiError('ID_CONFLICT');
      return tripResult(tx, branchId, { bookingId: work.id, orderId: existing.orderId });
    }
    await checkWork(tx, ctx, work);
    await requireCourier(tx, branchId, courierId);
    const customerId = await resolveCustomer(tx, branchId, customer, rev);
    const { name, phone, phoneKey: key } = await tx.customer.findUniqueOrThrow({ where: { id: customerId } });
    if (work.promoCode) await takePromo(tx, work.promoCode, { customer: { id: customerId, phoneKey: key }, day: await todayIn(tx, ctx), base: null });
    const row = rowOf(work);
    const place = row.address ? await rememberAddress(tx, customerId, row.address, rev) : { lat: null, lng: null };
    const booking = await tx.booking.create({
      data: { ...row, ...place, customerId, name, phone, phoneKey: key, branchId, source: 'staff', status: 'accepted', tripFee: fee, handledById: ctx.accountId, handledAt: ctx.now, trackToken: newToken(), trackIssuedAt: ctx.now, createdDigest, createdAt: ctx.now, rev },
    });
    await planTrips(tx, ctx, rev, booking, customerId, { day: work.day, slot: work.slot, fee, courierId });
    return tripResult(tx, branchId, { bookingId: booking.id, orderId: null });
  });
}

async function loadBooking(tx: Tx, branchId: string, id: string): Promise<BookingRow> {
  const booking = await tx.booking.findFirst({ where: { id, branchId }, include: bookingInclude });
  if (!booking) throw new ApiError('NOT_FOUND');
  return booking;
}

export const readBooking = (tx: Tx, branchId: string, id: string): Promise<TripResultDto> => loadBooking(tx, branchId, id).then((b) => tripResult(tx, branchId, { bookingId: id, orderId: b.orderId }));

/** Serialisasi cabang dan ID peristiwa mencegah percobaan ulang membuka kembali link yang sudah dimatikan. */
export function setBookingTrack(ctx: Context, id: string, { eventId, on }: { eventId: string; on: boolean }): Promise<TripResultDto> {
  return inBranch(ctx, async (tx, rev) => {
    const b = await loadBooking(tx, ctx.branchId, id);
    if (b.status === 'done') throw new ApiError('BOOKING_CLOSED');
    const action = on ? 'booking.track.on' : 'booking.track.off';
    const prior = await tx.auditLog.findUnique({ where: { id: eventId } });
    if (prior) {
      if (prior.action !== action || prior.accountId !== ctx.accountId || (prior.data as { bookingId?: string })?.bookingId !== id) throw new ApiError('ID_CONFLICT');
    } else {
      const issued = on ? new Date() : null;
      if (on && !validTrack(issued, isOpenBooking(b.status) ? null : b.handledAt)) throw new ApiError('LINK_INVALID');
      await tx.auditLog.create({ data: { id: eventId, accountId: ctx.accountId, action, data: { bookingId: id } } });
      await tx.booking.update({ where: { id }, data: { trackToken: on ? newToken() : null, trackIssuedAt: issued, trackChanged: true, version: { increment: 1 }, rev } });
    }
    return tripResult(tx, ctx.branchId, { bookingId: id, orderId: null });
  });
}

export function acceptBooking(ctx: Context, id: string, { customer, day, slot, fee, courierId }: z.output<typeof acceptBookingSchema>): Promise<TripResultDto> {
  const { branchId } = ctx;
  return inBranch(ctx, async (tx, rev) => {
    const booking = await loadBooking(tx, branchId, id);
    const result = () => tripResult(tx, branchId, { bookingId: id, orderId: booking.orderId });
    // Kiriman ulang, atau dua orang menekan Terima bersamaan.
    if (booking.status === 'accepted' || booking.status === 'done') return result();
    if (booking.status !== 'new') throw new ApiError('BOOKING_CLOSED');
    if (booking.pickup !== (day !== null)) throw new ApiError('VALIDATION', { fields: ['day'] });
    if (day !== booking.day || slot !== booking.slot) await requireSlot(tx, ctx, day, slot);
    await requireCourier(tx, branchId, courierId);
    // Permintaan lewat akun sudah jelas pemiliknya, jadi tidak bisa dialihkan ke orang lain.
    if (booking.customerId && booking.customerId !== customer.id) throw new ApiError('VALIDATION', { fields: ['customer'] });
    const customerId = await resolveCustomer(tx, branchId, customer, rev);
    if (booking.address) await tx.customer.updateMany({ where: { id: customerId, address: '' }, data: { address: booking.address, rev } });
    const place = await pinMatching(tx, customerId, booking.address);
    await tx.booking.update({ where: { id }, data: { status: 'accepted', customerId, day, slot, tripFee: fee, handledById: ctx.accountId, handledAt: ctx.now, ...place, version: { increment: 1 }, rev } });
    await planTrips(tx, ctx, rev, booking, customerId, { day, slot, fee, courierId });
    return result();
  });
}

/** `handledById` hanya diisi bila yang menutupnya staf. */
const close = (tx: Tx, ctx: Context, rev: number, id: string, data: { status: 'rejected' | 'cancelled'; reason?: string; handledById?: string }) =>
  tx.booking.update({ where: { id }, data: { ...data, handledAt: ctx.now, version: { increment: 1 }, rev } });

/** Toko menolak permintaan baru, atau membatalkan yang sudah diterima. */
export function refuseBooking(ctx: Context, id: string, reason: string): Promise<TripResultDto> {
  const { branchId } = ctx;
  return inBranch(ctx, async (tx, rev) => {
    const booking = await loadBooking(tx, branchId, id);
    if (booking.status === 'done') throw new ApiError('BOOKING_CLOSED');
    if (isOpenBooking(booking.status)) {
      await close(tx, ctx, rev, id, { status: booking.status === 'new' ? 'rejected' : 'cancelled', reason, handledById: ctx.accountId });
      await cancelTrips(tx, ctx, rev, { bookingId: id });
    }
    return tripResult(tx, branchId, { bookingId: id, orderId: null });
  });
}

/** Pelanggan membatalkan sendiri, selama kurirnya belum berangkat. */
export function withdrawBooking(ctx: Context, id: string, customerId: string): Promise<void> {
  return inBranch(ctx, async (tx, rev) => {
    const booking = await loadBooking(tx, ctx.branchId, id);
    if (booking.customerId !== customerId || booking.source === 'public') throw new ApiError('NOT_FOUND');
    if (booking.status === 'cancelled') return;
    const left = await tx.trip.count({ where: { bookingId: id, kind: 'pickup', status: { in: ['on_way', 'done'] } } });
    if (!isOpenBooking(booking.status) || left) throw new ApiError('BOOKING_CLOSED');
    await close(tx, ctx, rev, id, { status: 'cancelled' });
    await cancelTrips(tx, ctx, rev, { bookingId: id });
  });
}

/** Lewat link lacak, tanpa akun. Yang sudah diterima toko dibatalkan lewat chat, karena kurirnya mungkin sudah dijadwalkan. */
export function withdrawPublicBooking(ctx: Context, id: string, token: string): Promise<void> {
  return inBranch(ctx, async (tx, rev) => {
    const booking = await loadBooking(tx, ctx.branchId, id);
    if (booking.trackToken !== token || !validTrack(booking.trackIssuedAt, null)) throw new ApiError('LINK_INVALID');
    if (booking.status === 'cancelled') return;
    if (booking.status !== 'new' || booking.source !== 'public') throw new ApiError('BOOKING_CLOSED');
    await close(tx, ctx, rev, id, { status: 'cancelled' });
  });
}

/** Permintaan yang cuciannya sekarang ditimbang, beserta ongkos yang akan ikut ditagih. */
export async function openBooking(tx: Tx, branchId: string, id: string): Promise<{ booking: BookingRow; fee: number }> {
  const booking = await tx.booking.findFirst({ where: { id, branchId }, include: { ...bookingInclude, trips: true } });
  if (!booking) throw new ApiError('NOT_FOUND');
  if (!isOpenBooking(booking.status)) throw new ApiError('BOOKING_CLOSED');
  return { booking, fee: bookingFee(booking, booking.trips) };
}

/** Menyambungkan permintaan ke pesanan yang baru dibuat. Cuciannya sudah di toko, jadi jemputan yang masih terbuka ikut selesai; yang gagal batal. */
export async function finishBooking(tx: Tx, ctx: Context, rev: number, booking: BookingRow, orderId: string, customerId: string): Promise<void> {
  // Diantar sendiri tanpa menunggu diterima: tidak ada jemputan, tetapi permintaan antarnya tetap dijadwalkan.
  if (booking.status === 'new') await planTrips(tx, ctx, rev, { ...booking, pickup: false }, customerId, { day: null, slot: null, fee: booking.tripFee, courierId: null });
  const pickups = await tx.trip.findMany({ where: { bookingId: booking.id, kind: 'pickup', status: { notIn: ['done', 'cancelled'] } }, select: { id: true, status: true } });
  for (const { id, status } of pickups) await setTripStatus(tx, ctx, rev, id, status === 'failed' ? 'cancelled' : 'done');
  await tx.trip.updateMany({ where: { bookingId: booking.id }, data: { orderId, customerId, version: { increment: 1 }, rev } });
  await tx.booking.update({ where: { id: booking.id }, data: { status: 'done', orderId, customerId, handledById: ctx.accountId, handledAt: ctx.now, version: { increment: 1 }, rev } });
}

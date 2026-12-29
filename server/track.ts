/** Halaman yang bisa dibuka tanpa akun: link lacak dan formulir pesan. */
import type { PublicShopDto, TrackDto } from '../shared/api';
import { validTrack } from '../shared/links';
import type { z } from 'zod';
import type { publicBookingSchema } from '../shared/schemas';
import { askBooking, withdrawPublicBooking } from './bookings';
import type { Context } from './context';
import type { Db } from './db';
import { branchDto, serviceDto } from './dto';
import { ApiError } from './errors';
import { publicBookingDto, publicBookingInclude, publicOrderDto, publicOrderInclude, withoutAddress } from './public-dto';
import { IP_POLICY, refundAttempt, takeAttempt, type Policy } from './security/throttle';

const HOUR = 3_600_000;

/** Formulir umum: setiap kiriman dihitung, berhasil atau tidak. */
export const PUBLIC_IP_POLICY: Policy = { max: 10, windowMs: HOUR, lockMs: HOUR, maxLockMs: 6 * HOUR };
export const PUBLIC_BRANCH_POLICY: Policy = { max: 40, windowMs: HOUR, lockMs: HOUR / 4, maxLockMs: HOUR / 4 };

/** Tidak ada orang yang masuk, jadi tidak ada akun yang bisa dicatat sebagai pelakunya. */
const guest = (db: Db, branchId: string): Context => ({ db, branchId, accountId: '', now: new Date() });

export async function publicShopDto(db: Db): Promise<PublicShopDto> {
  const shop = await db.shop.findUnique({ where: { id: 1 } });
  if (!shop) throw new ApiError('SETUP_REQUIRED');
  const branches = await db.branch.findMany({ where: { active: true }, orderBy: { createdAt: 'asc' } });
  const services = await db.service.findMany({ where: { active: true }, orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] });
  return {
    name: shop.name,
    demo: shop.demo,
    lang: shop.noteLang,
    bookingOpen: shop.bookingOpen,
    bookingPublic: shop.bookingOpen && shop.bookingPublic,
    tripFee: shop.tripFee,
    branches: branches.map(branchDto),
    services: services.map(serviceDto),
    now: new Date().toISOString(),
  };
}

async function find(db: Db, token: string, now: Date) {
  const order = await db.order.findUnique({ where: { trackToken: token }, include: { ...publicOrderInclude, customer: { select: { name: true } }, branch: true, booking: { select: { name: true, source: true } } } });
  if (order?.branch.active) {
    const closedAt = order.cancelledAt ?? (order.stage === 'picked_up' ? order.stageAt : null);
    if (validTrack(order.trackIssuedAt, closedAt, now)) return { order, booking: null };
  }
  const booking = await db.booking.findUnique({ where: { trackToken: token }, include: { ...publicBookingInclude, branch: true } });
  // Yang sudah menjadi pesanan hanya bisa dibuka lewat pesanannya, supaya link yang dimatikan staf benar-benar mati.
  const open = booking?.branch.active && booking.status !== 'done' && validTrack(booking.trackIssuedAt, booking.status === 'new' || booking.status === 'accepted' ? null : booking.handledAt, now);
  return open ? { order: null, booking } : null;
}

/** Hanya kunci yang salah yang dihitung. */
async function open(db: Db, token: string, ip: string, now: Date) {
  const ticket = await takeAttempt(db, `track:${ip}`, IP_POLICY);
  const found = await find(db, token, now);
  if (!found) throw new ApiError('LINK_INVALID');
  await refundAttempt(db, ticket);
  return found;
}

export async function trackDto(db: Db, token: string, ip: string, now = new Date(), paymentLink = false): Promise<TrackDto> {
  const { order, booking } = await open(db, token, ip, now);
  const shop = await db.shop.findUniqueOrThrow({ where: { id: 1 } });
  const base = { shop: { name: shop.name, demo: shop.demo, lang: shop.noteLang, detailStages: shop.detailStages, tagNumbers: shop.tagNumbers, paidSticker: shop.paidSticker }, now: now.toISOString() };
  if (order) {
    // Nama yang ditulis pengirimnya sendiri: formulir umum tidak boleh menjadi cara mencari nama pemilik sebuah nomor.
    const customerName = order.booking?.source === 'public' ? order.booking.name : order.customer.name;
    return { ...base, branch: branchDto(order.branch), customerName, order: withoutAddress(publicOrderDto(order, shop.qrisStatic, paymentLink)), booking: null };
  }
  const services = await db.service.findMany();
  return { ...base, branch: branchDto(booking.branch), customerName: booking.name, order: null, booking: withoutAddress(publicBookingDto(booking, services, true)) };
}

export async function askFromForm(db: Db, input: z.output<typeof publicBookingSchema>, ip: string): Promise<{ token: string }> {
  const { branchId, name, phone, ...work } = input;
  await takeAttempt(db, `book:${ip}`, PUBLIC_IP_POLICY);
  if (!(await db.branch.findFirst({ where: { id: branchId, active: true }, select: { id: true } }))) throw new ApiError('NOT_FOUND');
  await takeAttempt(db, `book:branch:${branchId}`, PUBLIC_BRANCH_POLICY);
  const { trackToken } = await askBooking(guest(db, branchId), { customerId: null, name, phone }, work);
  if (!trackToken) throw new ApiError('LINK_INVALID');
  return { token: trackToken };
}

export async function withdrawByToken(db: Db, token: string, ip: string): Promise<void> {
  const { booking } = await open(db, token, ip, new Date());
  if (!booking) throw new ApiError('BOOKING_CLOSED');
  await withdrawPublicBooking(guest(db, booking.branchId), booking.id, token);
}

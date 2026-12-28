/** Isi aplikasi pelanggan. Setiap kueri disaring dengan `customerId` dari sesinya, tidak pernah dari permintaan. */
import type { z } from 'zod';
import type { MyDto, MyEntryDto, PublicOrderDto } from '../shared/api';
import { dayOf } from '../shared/days';
import type { Timezone } from '../shared/domain';
import type { myBookingSchema, myPaymentSchema } from '../shared/schemas';
import { askBooking } from './bookings';
import type { Context } from './context';
import { newestFirst, walletDto, walletInclude } from './customers';
import type { Db } from './db';
import { branchDto, customerDto, customerInclude, promoDto, rulesDto, serviceDto } from './dto';
import { ApiError } from './errors';
import { addPayment } from './orders';
import { publicBookingDto, publicBookingInclude, publicOrderDto, publicOrderInclude } from './public-dto';
import type { Prisma } from './generated/prisma/client';

const DAY = 24 * 3_600_000;
const FINISHED = 10;
const WALLET = 100;

const isFinished = { OR: [{ cancelledAt: { not: null } }, { stage: 'picked_up' }] } satisfies Prisma.OrderWhereInput;

async function finishedOrders(db: Db, customerId: string, before?: string, qrisStatic?: string): Promise<{ orders: PublicOrderDto[]; more: boolean }> {
  const code = qrisStatic ?? (await db.shop.findUnique({ where: { id: 1 }, select: { qrisStatic: true } }))?.qrisStatic ?? '';
  const rows = await db.order.findMany({
    where: { customerId, ...isFinished, ...(before ? { receivedAt: { lt: new Date(before) } } : {}) },
    include: publicOrderInclude,
    orderBy: [{ receivedAt: 'desc' }, { id: 'asc' }],
    take: FINISHED + 1,
  });
  return { orders: rows.slice(0, FINISHED).map((row) => publicOrderDto(row, code)), more: rows.length > FINISHED };
}
export const olderOrders = finishedOrders;

export async function myDto(db: Db, customerId: string, now = new Date()): Promise<MyDto> {
  const customer = await db.customer.findUniqueOrThrow({ where: { id: customerId }, include: { ...customerInclude, branch: true } });
  const shop = await db.shop.findUniqueOrThrow({ where: { id: 1 } });
  const services = await db.service.findMany({ orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] });
  const today = dayOf(now, customer.branch.timezone as Timezone);
  const promos = await db.promo.findMany({ where: { active: true, listed: true, startsOn: { lte: today }, OR: [{ endsOn: null }, { endsOn: { gte: today } }] }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }] });
  // Dua hitungan untuk seluruh daftar. Kuota tetap diperiksa lagi di transaksi pesanan.
  const counts = async (ids: string[], filter: Prisma.OrderWhereInput = {}) => {
    if (!ids.length) return new Map<string, number>();
    const rows = await db.order.groupBy({
      by: ['promoId'], where: { promoId: { in: ids }, cancelledAt: null, ...filter }, _count: true,
    });
    return new Map(rows.map((row) => [row.promoId, row._count]));
  };
  const used = await counts(promos.filter((p) => p.quota !== null).map((p) => p.id));
  const mine = await counts(promos.filter((p) => p.perCustomer !== null).map((p) => p.id), {
    OR: [{ customerId }, { customer: { phoneKey: customer.phoneKey } }],
  });
  const eligible = promos.filter((p) =>
    (p.quota === null || (used.get(p.id) ?? 0) < p.quota) &&
    (p.perCustomer === null || (mine.get(p.id) ?? 0) < p.perCustomer));
  const running = await db.order.findMany({ where: { customerId, NOT: isFinished }, include: publicOrderInclude, orderBy: [{ receivedAt: 'desc' }, { id: 'asc' }] });
  const finished = await finishedOrders(db, customerId, undefined, shop.qrisStatic);
  // Yang sudah menjadi pesanan tampil sebagai pesanan; yang ditolak atau batal masih terlihat seminggu, beserta alasannya.
  const bookings = await db.booking.findMany({
    where: { customerId, source: { not: 'public' }, OR: [{ status: { in: ['new', 'accepted'] } }, { status: { in: ['rejected', 'cancelled'] }, handledAt: { gt: new Date(now.getTime() - 7 * DAY) } }] },
    include: publicBookingInclude,
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
    take: 20,
  });
  const { name, phone, address, pin, balance, points, pointHold, packages } = customerDto(customer);
  return {
    shop: { name: shop.name, demo: shop.demo, lang: shop.noteLang },
    branch: branchDto(customer.branch),
    me: { name, phone, address, pin },
    balance,
    points,
    pointHold,
    packages: packages.filter((p) => !p.expiresAt || new Date(p.expiresAt) > now),
    rules: rulesDto(shop),
    services: services.filter((s) => s.active).map(serviceDto),
    // Sisa kuota adalah urusan toko; pelanggan cukup tahu bila kodenya sudah habis.
    promos: eligible.map((p) => ({ ...promoDto(p), quota: null })),
    orders: [...running.map((row) => publicOrderDto(row, shop.qrisStatic)), ...finished.orders],
    moreOrders: finished.more,
    bookings: bookings.map((b) => publicBookingDto(b, services)),
    now: now.toISOString(),
  };
}

export async function myWallet(db: Db, customerId: string): Promise<MyEntryDto[]> {
  const rows = await db.walletEntry.findMany({ where: { customerId }, include: walletInclude, orderBy: newestFirst, take: WALLET });
  return rows.map((row) => {
    const { id, at, kind, balance, points, pointHold, qtyCenti, cash, orderId, tagNo, packageName, packageNameEn } = walletDto(row);
    return { id, at, kind, balance, points, pointHold, qtyCenti, cash, orderId, tagNo, packageName, packageNameEn };
  });
}

/** Membayar pesanannya sendiri dari saldonya sendiri. */
export async function payMyOrder(ctx: Context, customerId: string, orderId: string, { id, amount }: z.output<typeof myPaymentSchema>): Promise<void> {
  if (!(await ctx.db.order.findFirst({ where: { id: orderId, customerId }, select: { id: true } }))) throw new ApiError('NOT_FOUND');
  await addPayment(ctx, orderId, { id, method: 'balance', amount }, customerId);
}

export async function askMyBooking(ctx: Context, customerId: string, work: z.output<typeof myBookingSchema>): Promise<void> {
  const { name, phone } = await ctx.db.customer.findUniqueOrThrow({ where: { id: customerId }, select: { name: true, phone: true } });
  await askBooking(ctx, { customerId, name, phone }, work);
}

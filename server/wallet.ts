/**
 * Buku saldo, poin, dan paket pelanggan. Aturannya:
 * - semua perubahan berjalan di dalam inBranch, jadi berurutan untuk satu cabang, dan setiap pelanggan milik satu cabang;
 * - saldo dan poin hanya berubah lewat `post`, bersama satu baris WalletEntry yang tidak pernah diubah lagi;
 * - ID barisnya dari perangkat, jadi kiriman ulang mengembalikan hasil yang sudah ada.
 */
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type { CustomerDetailDto } from '../shared/api';
import { isUsable, pointsFor, type Cover } from '../shared/charge';
import { addDays, dayOf, dayStart } from '../shared/days';
import type { PayMethod, Timezone, WalletKind } from '../shared/domain';
import type { buyPackageSchema, closePackageSchema, redeemSchema, topupSchema, withdrawSchema } from '../shared/schemas';
import { inBranch, traceOf, type Context } from './context';
import { customerDetail } from './customers';
import type { Tx } from './db';
import { netPaid, type OrderRow } from './dto';
import { ApiError } from './errors';

/** Paket yang kedaluwarsa selama cuciannya dikerjakan tetap bisa dipakai lagi selama ini setelah pesanannya batal. */
const RETURN_GRACE = 14 * 24 * 3_600_000;

interface Entry {
  kind: WalletKind;
  balance?: number;
  points?: number;
  pointHold?: number;
  qtyCenti?: number;
  cash?: number;
  method?: PayMethod | null;
  packageId?: string;
  orderId?: string;
  note?: string;
}

/** Satu baris buku, beserta saldo dan poinnya. Syaratnya ikut di UPDATE, jadi keduanya tidak pernah minus. */
export async function post(tx: Tx, ctx: Context, rev: number, customerId: string, entry: Entry, id: string = randomUUID()): Promise<void> {
  const { balance = 0, points = 0, pointHold = 0 } = entry;
  const { count } = await tx.customer.updateMany({
    where: { id: customerId, balance: { gte: -balance }, points: { gte: -points } },
    data: { balance: { increment: balance }, points: { increment: points }, pointHold: { increment: pointHold }, rev },
  });
  if (!count) throw new ApiError(balance < 0 ? 'BALANCE_TOO_LOW' : 'POINTS_TOO_LOW');
  await tx.walletEntry.create({ data: { ...entry, id, customerId, ...traceOf(ctx) } });
}

/** Satu perubahan buku untuk satu pelanggan. `same`: baris yang sudah tersimpan memang kiriman yang sama. */
async function record(ctx: Context, customerId: string, id: string, same: (row: { kind: WalletKind; cash: number; points: number; method: PayMethod | null }) => boolean, work: (tx: Tx, rev: number) => Promise<void>): Promise<CustomerDetailDto> {
  const { db, branchId } = ctx;
  await inBranch(ctx, async (tx, rev) => {
    if (!(await tx.customer.findFirst({ where: { id: customerId, branchId }, select: { id: true } }))) throw new ApiError('CUSTOMER_NOT_FOUND');
    const existing = await tx.walletEntry.findUnique({ where: { id } });
    if (!existing) return work(tx, rev);
    if (existing.customerId !== customerId || !same({ ...existing, method: existing.method as PayMethod | null })) throw new ApiError('ID_CONFLICT');
  });
  return customerDetail(db, branchId, customerId);
}

export const topUp = (ctx: Context, customerId: string, { id, method, amount, note = '' }: z.output<typeof topupSchema>) =>
  record(
    ctx,
    customerId,
    id,
    (e) => e.kind === 'topup' && e.cash === amount && e.method === method,
    (tx, rev) => post(tx, ctx, rev, customerId, { kind: 'topup', balance: amount, cash: amount, method, note }, id),
  );

export const withdraw = (ctx: Context, customerId: string, { id, method, amount, reason }: z.output<typeof withdrawSchema>) =>
  record(
    ctx,
    customerId,
    id,
    (e) => e.kind === 'withdraw' && e.cash === -amount && e.method === method,
    (tx, rev) => post(tx, ctx, rev, customerId, { kind: 'withdraw', balance: -amount, cash: -amount, method, note: reason }, id),
  );

export const redeemPoints = (ctx: Context, customerId: string, { id, points, expectedAmount }: z.output<typeof redeemSchema>) =>
  record(
    ctx,
    customerId,
    id,
    (e) => e.kind === 'redeem' && e.points === -points,
    async (tx, rev) => {
      const shop = await tx.shop.findUniqueOrThrow({ where: { id: 1 } });
      if (shop.pointsEvery === null || shop.pointValue === 0) throw new ApiError('POINTS_OFF');
      if (points < shop.redeemMin) throw new ApiError('POINTS_TOO_LOW');
      const amount = points * shop.pointValue;
      if (amount !== expectedAmount) throw new ApiError('PRICE_CHANGED');
      await post(tx, ctx, rev, customerId, { kind: 'redeem', points: -points, balance: amount }, id);
    },
  );

export const buyPackage = (ctx: Context, customerId: string, { id, planId, method, expectedPrice }: z.output<typeof buyPackageSchema>) =>
  record(
    ctx,
    customerId,
    id,
    (e) => e.kind === 'package_bought' && e.cash === expectedPrice && (e.method ?? method) === method,
    async (tx, rev) => {
      const plan = await tx.packagePlan.findUnique({ where: { id: planId } });
      if (!plan?.active) throw new ApiError('PLAN_INACTIVE');
      if (plan.price !== expectedPrice) throw new ApiError('PRICE_CHANGED');
      const { timezone } = await tx.branch.findUniqueOrThrow({ where: { id: ctx.branchId } });
      // Berlaku sampai akhir hari terakhirnya, bukan sampai jam pembeliannya.
      const expiresAt = plan.validDays === null ? null : dayStart(addDays(dayOf(ctx.now, timezone as Timezone), plan.validDays + 1), timezone as Timezone);
      const { serviceId, name, nameEn, qtyCenti, price } = plan;
      await tx.customerPackage.create({ data: { id, customerId, planId, serviceId, name, nameEn, qtyCenti, leftCenti: qtyCenti, price, boughtAt: ctx.now, expiresAt } });
      await post(tx, ctx, rev, customerId, { kind: 'package_bought', qtyCenti, cash: price, method: price ? method : null, packageId: id }, id);
    },
  );

/** Paket yang berhenti di tengah jalan: sisa kg-nya hangus dan sebagian uangnya dikembalikan. */
export const closePackage = (ctx: Context, customerId: string, packageId: string, { id, method, amount, reason }: z.output<typeof closePackageSchema>) =>
  record(
    ctx,
    customerId,
    id,
    (e) => e.kind === 'package_closed' && e.cash === -amount,
    async (tx, rev) => {
      const owned = await tx.customerPackage.findFirst({ where: { id: packageId, customerId } });
      if (!owned) throw new ApiError('NOT_FOUND');
      if (owned.closedAt) throw new ApiError('PACKAGE_CLOSED');
      if (amount > owned.price) throw new ApiError('REFUND_TOO_LARGE');
      if (await tx.orderCover.count({ where: { packageId, order: { cancelledAt: null, stage: { not: 'picked_up' } } } })) throw new ApiError('PACKAGE_IN_USE');
      await tx.customerPackage.update({ where: { id: packageId }, data: { leftCenti: 0, closedAt: ctx.now } });
      await post(tx, ctx, rev, customerId, { kind: 'package_closed', qtyCenti: -owned.leftCenti, cash: -amount, method: amount ? method : null, packageId, note: reason }, id);
    },
  );

type OrderRef = Pick<OrderRow, 'id' | 'customerId'>;

/**
 * Menyamakan kg paket yang dipakai pesanan ini dengan `cover`. Paket yang sudah dipakainya didahulukan (juga bila
 * sudah kedaluwarsa), lalu yang paling cepat kedaluwarsa. Hanya selisihnya yang masuk buku.
 */
export async function setCover(tx: Tx, ctx: Context, rev: number, order: OrderRef, cover: Cover[]): Promise<void> {
  const current = await tx.orderCover.findMany({ where: { orderId: order.id } });
  const usedOf = (packageId: string) => current.find((c) => c.packageId === packageId)?.qtyCenti ?? 0;
  const packages = await tx.customerPackage.findMany({ where: { customerId: order.customerId, serviceId: { in: cover.map((c) => c.serviceId) } }, orderBy: [{ boughtAt: 'asc' }, { id: 'asc' }] });
  const expiry = (p: { expiresAt: Date | null }) => p.expiresAt?.getTime() ?? Infinity;
  packages.sort((a, b) => Number(usedOf(b.id) > 0) - Number(usedOf(a.id) > 0) || (expiry(a) === expiry(b) ? 0 : expiry(a) - expiry(b)));

  const next = new Map<string, number>();
  for (const { serviceId, qtyCenti } of cover) {
    let need = qtyCenti;
    for (const p of packages.filter((x) => x.serviceId === serviceId)) {
      const usable = isUsable({ leftCenti: p.leftCenti, expiresAt: p.expiresAt?.toISOString() ?? null }, ctx.now) ? p.leftCenti : 0;
      const take = Math.min(need, usable + usedOf(p.id));
      if (take > 0) next.set(p.id, take);
      need -= take;
    }
    if (need > 0) throw new ApiError('PACKAGE_TOO_LOW');
  }

  for (const id of new Set([...current.map((c) => c.packageId), ...next.keys()])) {
    const qty = next.get(id) ?? 0;
    const change = qty - usedOf(id);
    if (!change) continue;
    const owned = await tx.customerPackage.findUniqueOrThrow({ where: { id } });
    await tx.customerPackage.update({
      where: { id },
      data: {
        leftCenti: { decrement: change },
        ...(change < 0 ? { closedAt: null, ...(owned.expiresAt && owned.expiresAt <= ctx.now ? { expiresAt: new Date(ctx.now.getTime() + RETURN_GRACE) } : {}) } : {}),
      },
    });
    if (qty) {
      const row = { orderId: order.id, packageId: id };
      await tx.orderCover.upsert({ where: { orderId_packageId: row }, create: { ...row, serviceId: owned.serviceId, qtyCenti: qty }, update: { qtyCenti: qty } });
    } else await tx.orderCover.delete({ where: { orderId_packageId: { orderId: order.id, packageId: id } } });
    // Pemilik paketnya, bukan pelanggan pesanannya: keduanya berbeda saat pesanan dipindah ke orang lain.
    await post(tx, ctx, rev, owned.customerId, { kind: change > 0 ? 'package_used' : 'package_returned', qtyCenti: -change, packageId: id, orderId: order.id });
  }
}

/**
 * Menyamakan poin dari pesanan ini dengan uang yang benar-benar dibayar. Poin baru ada setelah cuciannya diambil.
 * Selisih yang sudah ditukar dicatat terpisah. Poin berikutnya melunasi selisih itu sebelum bisa dipakai.
 */
export async function settlePoints(tx: Tx, ctx: Context, rev: number, order: OrderRow, { gain = true } = {}): Promise<void> {
  const { pointsEvery } = await tx.shop.findUniqueOrThrow({ where: { id: 1 }, select: { pointsEvery: true } });
  const every = order.pointRate ?? pointsEvery;
  const { _sum } = await tx.walletEntry.aggregate({ where: { orderId: order.id, customerId: order.customerId, kind: 'points' }, _sum: { points: true, pointHold: true } });
  const given = (_sum.points ?? 0) - (_sum.pointHold ?? 0);
  const target = every !== null && order.stage === 'picked_up' && !order.cancelledAt ? pointsFor(Math.min(netPaid(order), order.total), every) : 0;
  const change = target - given;
  if (!change || (change > 0 && !gain)) return;
  const current = await tx.customer.findUniqueOrThrow({ where: { id: order.customerId }, select: { points: true, pointHold: true } });
  const net = current.points - current.pointHold + change;
  const points = Math.max(0, net) - current.points;
  const pointHold = Math.max(0, -net) - current.pointHold;
  if (order.pointRate === null) await tx.order.update({ where: { id: order.id }, data: { pointRate: every } });
  await post(tx, ctx, rev, order.customerId, { kind: 'points', points, pointHold, orderId: order.id });
}

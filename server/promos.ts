/** Promo, paket yang dijual, dan aturan poin. Mengaturnya hanya untuk Owner; memakainya lewat pesanan. */
import type { z } from 'zod';
import type { PromoRowDto } from '../shared/api';
import { promoProblem } from '../shared/charge';
import type { planSchema, planUpdateSchema, promoSchema, promoUpdateSchema, displaySchema, rulesSchema } from '../shared/schemas';
import { audit } from './accounts';
import { bumpConfig, lockShop, type Db, type Tx } from './db';
import { promoDto } from './dto';
import { ApiError } from './errors';
import type { Prisma, Promo } from './generated/prisma/client';

interface PromoUse {
  /** Null untuk formulir umum: nomornya belum terbukti, jadi batas per orang baru diperiksa saat ditimbang. */
  customer: { id: string; phoneKey: string } | null;
  /** Pesanan yang memakainya sendiri tidak ikut dihitung. */
  orderId?: string;
  /** Hari menurut zona waktu cabang. */
  day: string;
  /** Null = nilainya belum diketahui, misalnya cucian yang belum ditimbang. */
  base: number | null;
}

const inUse = (promoId: string, orderId?: string): Prisma.OrderWhereInput => ({ promoId, cancelledAt: null, ...(orderId ? { id: { not: orderId } } : {}) });

/** Batas per orang mengikuti nomor HP, jadi mendaftar dua kali dengan nomor yang sama tidak menambah jatah. */
async function checkPerson(tx: Tx, promo: Promo, { customer, orderId }: PromoUse): Promise<void> {
  if (promo.perCustomer === null || !customer) return;
  const used = await tx.order.count({ where: { ...inUse(promo.id, orderId), OR: [{ customerId: customer.id }, { customer: { phoneKey: customer.phoneKey } }] } });
  if (used >= promo.perCustomer) throw new ApiError('PROMO_LIMIT');
}

/**
 * Memakai kode promo. Barisnya dikunci sampai transaksinya selesai, jadi dua cabang yang memakai sisa kuota terakhir
 * bersamaan tidak bisa lolos dua-duanya. Pesanan batal otomatis mengembalikan jatahnya karena tidak lagi dihitung.
 */
export async function takePromo(tx: Tx, code: string, use: PromoUse): Promise<Promo> {
  await tx.$queryRaw`SELECT id FROM "Promo" WHERE code = ${code} FOR UPDATE`;
  const promo = await tx.promo.findUnique({ where: { code } });
  if (!promo) throw new ApiError('PROMO_NOT_FOUND');
  const problem = promoProblem(promo, use.day, use.base ?? Infinity);
  if (problem) throw new ApiError(problem);
  if (promo.quota !== null && (await tx.order.count({ where: inUse(promo.id, use.orderId) })) >= promo.quota) throw new ApiError('PROMO_USED_UP');
  await checkPerson(tx, promo, use);
  return promo;
}

/** Promo yang sudah menempel di pesanan tetap berlaku walau kemudian berakhir, selama nilai minimumnya terpenuhi. */
export async function keepPromo(tx: Tx, promoId: string, use: PromoUse, customerChanged: boolean): Promise<Promo> {
  await tx.$queryRaw`SELECT id FROM "Promo" WHERE id = ${promoId}::uuid FOR UPDATE`;
  const promo = await tx.promo.findUniqueOrThrow({ where: { id: promoId } });
  if (use.base !== null && use.base < promo.minSpend) throw new ApiError('PROMO_MIN_SPEND');
  if (customerChanged) await checkPerson(tx, promo, use);
  return promo;
}

export async function listPromos(db: Db): Promise<PromoRowDto[]> {
  const promos = await db.promo.findMany({ orderBy: [{ active: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }], include: { orders: { where: { cancelledAt: null }, select: { discount: true } } } });
  return promos.map((p) => ({ ...promoDto(p), used: p.orders.length, given: p.orders.reduce((sum, o) => sum + o.discount, 0) }));
}

export async function createPromo(db: Db, actorId: string, input: z.output<typeof promoSchema>): Promise<PromoRowDto[]> {
  await db.$transaction(async (tx) => {
    await lockShop(tx);
    if (await tx.promo.findUnique({ where: { id: input.id }, select: { id: true } })) return;
    if (await tx.promo.findUnique({ where: { code: input.code }, select: { id: true } })) throw new ApiError('PROMO_CODE_TAKEN');
    await tx.promo.create({ data: input });
    await bumpConfig(tx);
    await audit(tx, actorId, 'promo.created', input);
  });
  return listPromos(db);
}

export async function updatePromo(db: Db, actorId: string, id: string, input: z.output<typeof promoUpdateSchema>): Promise<PromoRowDto[]> {
  await db.$transaction(async (tx) => {
    await lockShop(tx);
    await tx.$queryRaw`SELECT id FROM "Promo" WHERE id = ${id}::uuid FOR UPDATE`;
    const before = await tx.promo.findUnique({ where: { id } });
    if (!before) throw new ApiError('NOT_FOUND');
    // Potongannya dihitung ulang saat pesanan diubah, jadi nilainya tidak boleh berganti setelah ada yang memakai.
    const changed = (['kind', 'value', 'maxDiscount', 'minSpend'] as const).some((key) => before[key] !== input[key]);
    if (changed && (await tx.order.count({ where: { promoId: id } }))) throw new ApiError('PROMO_LOCKED');
    await tx.promo.update({ where: { id }, data: input });
    await bumpConfig(tx);
    await audit(tx, actorId, 'promo.updated', { id, before: promoDto(before), after: input });
  });
  return listPromos(db);
}

async function requireKilo(tx: Tx, serviceId: string): Promise<void> {
  const service = await tx.service.findUnique({ where: { id: serviceId }, select: { unit: true } });
  if (!service) throw new ApiError('SERVICE_NOT_FOUND');
  if (service.unit !== 'kg') throw new ApiError('VALIDATION', { fields: ['serviceId'] });
}

export async function createPlan(db: Db, actorId: string, input: z.output<typeof planSchema>): Promise<void> {
  await db.$transaction(async (tx) => {
    await lockShop(tx);
    if (await tx.packagePlan.findUnique({ where: { id: input.id }, select: { id: true } })) return;
    await requireKilo(tx, input.serviceId);
    await tx.packagePlan.create({ data: input });
    await bumpConfig(tx);
    await audit(tx, actorId, 'plan.created', input);
  });
}

/** Paket yang sudah dibeli menyimpan isi dan harganya sendiri, jadi mengubah di sini hanya berlaku untuk pembelian berikutnya. */
export async function updatePlan(db: Db, actorId: string, id: string, input: z.output<typeof planUpdateSchema>): Promise<void> {
  await db.$transaction(async (tx) => {
    await lockShop(tx);
    const before = await tx.packagePlan.findUnique({ where: { id } });
    if (!before) throw new ApiError('NOT_FOUND');
    await requireKilo(tx, input.serviceId);
    await tx.packagePlan.update({ where: { id }, data: input });
    await bumpConfig(tx);
    await audit(tx, actorId, 'plan.updated', { id, before: { ...before, createdAt: undefined, updatedAt: undefined }, after: input });
  });
}

export async function updateRules(db: Db, actorId: string, input: z.output<typeof rulesSchema>): Promise<void> {
  await db.$transaction(async (tx) => {
    await lockShop(tx);
    await tx.shop.update({ where: { id: 1 }, data: input });
    await bumpConfig(tx);
    await audit(tx, actorId, 'rules.updated', input);
  });
}

/** Tahap lacak, nomor tag, dan stiker lunas: hanya cara pesanan ditampilkan, tidak menyentuh uang. */
export async function updateDisplay(db: Db, actorId: string, input: z.output<typeof displaySchema>): Promise<void> {
  await db.$transaction(async (tx) => {
    await lockShop(tx);
    await tx.shop.update({ where: { id: 1 }, data: input });
    await bumpConfig(tx);
    await audit(tx, actorId, 'display.updated', input);
  });
}

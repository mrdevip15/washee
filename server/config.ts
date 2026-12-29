/** Profil toko, QRIS, dan layanan. Setiap perubahan menaikkan configRev supaya perangkat lain memuat ulang harga. */
import type { z } from 'zod';
import { qrisMerchant } from '../shared/qris';
import type { serviceSchema, serviceUpdateSchema, shopUpdateSchema } from '../shared/schemas';
import { audit } from './accounts';
import { bumpConfig, lockShop, type Db, type Tx } from './db';
import { ApiError } from './errors';
import { recordPrice } from './prices';

export async function updateShop(db: Db, actorId: string, branchId: string, input: z.output<typeof shopUpdateSchema>): Promise<void> {
  const { shopName, noteLang, ...place } = input;
  await db.$transaction(async (tx) => {
    await lockShop(tx);
    const branch = await tx.branch.findUnique({ where: { id: branchId } });
    if (!branch) throw new ApiError('NOT_FOUND');
    const onlyBranch = (await tx.branch.count()) === 1;
    await tx.shop.update({ where: { id: 1 }, data: { name: shopName, noteLang } });
    await tx.branch.update({ where: { id: branchId }, data: { ...place, ...(onlyBranch ? { name: shopName } : {}) } });
    await bumpConfig(tx);
    await audit(tx, actorId, 'shop.updated', input);
  });
}

/** Memasang atau mengganti QRIS toko. Nama penerimanya ikut dicatat, karena ke situlah uang pelanggan masuk. */
export async function updateQris(db: Db, actorId: string, payload: string): Promise<void> {
  await db.$transaction(async (tx) => {
    await lockShop(tx);
    const { qrisStatic: before } = await tx.shop.findUniqueOrThrow({ where: { id: 1 } });
    if (before === payload) return;
    await tx.shop.update({ where: { id: 1 }, data: { qrisStatic: payload } });
    await bumpConfig(tx);
    await audit(tx, actorId, 'shop.qris', { before: qrisMerchant(before), after: qrisMerchant(payload) });
  });
}

/** Harga contoh sudah dilihat: Owner menyimpan sebuah layanan, atau menyatakan daftar harganya benar. */
const pricesChecked = (tx: Tx) => tx.shop.updateMany({ where: { id: 1, pricesCheckedAt: null }, data: { pricesCheckedAt: new Date() } });

export async function confirmPrices(db: Db, actorId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    await lockShop(tx);
    if (!(await pricesChecked(tx)).count) return;
    await bumpConfig(tx);
    await audit(tx, actorId, 'prices.checked', {});
  });
}

export async function createService(db: Db, actorId: string, input: z.output<typeof serviceSchema>): Promise<void> {
  await db.$transaction(async (tx) => {
    await lockShop(tx);
    if (await tx.service.findUnique({ where: { id: input.id }, select: { id: true } })) return;
    const last = await tx.service.aggregate({ _max: { position: true } });
    await tx.service.create({ data: { ...input, position: (last._max.position ?? -1) + 1 } });
    await pricesChecked(tx);
    await bumpConfig(tx);
    await recordPrice(tx, input.id);
    await audit(tx, actorId, 'service.created', input);
  });
}

export async function updateService(db: Db, actorId: string, id: string, input: z.output<typeof serviceUpdateSchema>): Promise<void> {
  await db.$transaction(async (tx) => {
    await lockShop(tx);
    const before = await tx.service.findUnique({ where: { id } });
    if (!before) throw new ApiError('NOT_FOUND');
    if (!input.active && (await tx.service.count({ where: { active: true, id: { not: id } } })) === 0) throw new ApiError('LAST_SERVICE');
    await tx.service.update({ where: { id }, data: input });
    await pricesChecked(tx);
    await bumpConfig(tx);
    await recordPrice(tx, id);
    await audit(tx, actorId, 'service.updated', { id, before: { ...before, createdAt: undefined, updatedAt: undefined }, after: input });
  });
}

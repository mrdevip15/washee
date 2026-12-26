/** Profil toko dan layanan. Setiap perubahan menaikkan configRev supaya perangkat lain memuat ulang harga. */
import type { z } from 'zod';
import type { serviceSchema, serviceUpdateSchema, shopUpdateSchema } from '../shared/schemas';
import { audit } from './accounts';
import { lockShop, type Db, type Tx } from './db';
import { ApiError } from './errors';
import { recordPrice } from './prices';

const bump = (tx: Tx) => tx.shop.update({ where: { id: 1 }, data: { configRev: { increment: 1 } } });

export async function updateShop(db: Db, actorId: string, branchId: string, input: z.output<typeof shopUpdateSchema>): Promise<void> {
  const { shopName, noteLang, ...place } = input;
  await db.$transaction(async (tx) => {
    await lockShop(tx);
    const branch = await tx.branch.findUnique({ where: { id: branchId } });
    if (!branch) throw new ApiError('NOT_FOUND');
    const onlyBranch = (await tx.branch.count()) === 1;
    await tx.shop.update({ where: { id: 1 }, data: { name: shopName, noteLang } });
    await tx.branch.update({ where: { id: branchId }, data: { ...place, ...(onlyBranch ? { name: shopName } : {}) } });
    await bump(tx);
    await audit(tx, actorId, 'shop.updated', input);
  });
}

export async function createService(db: Db, actorId: string, input: z.output<typeof serviceSchema>): Promise<void> {
  await db.$transaction(async (tx) => {
    await lockShop(tx);
    if (await tx.service.findUnique({ where: { id: input.id }, select: { id: true } })) return;
    const last = await tx.service.aggregate({ _max: { position: true } });
    await tx.service.create({ data: { ...input, position: (last._max.position ?? -1) + 1 } });
    await bump(tx);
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
    await bump(tx);
    await recordPrice(tx, id);
    await audit(tx, actorId, 'service.updated', { id, before: { ...before, createdAt: undefined, updatedAt: undefined }, after: input });
  });
}

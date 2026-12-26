/**
 * Foto cucian. Berkasnya di PHOTO_DIR/<branchId>/<photoId>.jpg; keduanya UUID yang sudah divalidasi, jadi alamatnya
 * tidak bisa dibelokkan ke folder lain. Tidak ada URL publik: setiap pembacaan melewati login dan pemeriksaan cabang.
 */
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { OrderResultDto } from '../shared/api';
import { PHOTO_LIMIT, PHOTO_MAX_BYTES, PHOTO_MAX_SIDE } from '../shared/photo';
import { inBranch, type Context } from './context';
import type { Db } from './db';
import { ApiError } from './errors';
import { cleanJpeg } from './jpeg';
import { addEvent, alreadyDone, loadOrder, orderResult, touch } from './order-store';

const fileOf = (dir: string, branchId: string, photoId: string) => path.join(dir, branchId, `${photoId}.jpg`);

export async function addPhoto(ctx: Context, dir: string, orderId: string, photoId: string, body: unknown): Promise<OrderResultDto> {
  const { branchId } = ctx;
  if (!Buffer.isBuffer(body)) throw new ApiError('PHOTO_INVALID');
  if (body.length > PHOTO_MAX_BYTES) throw new ApiError('PAYLOAD_TOO_LARGE');
  const image = cleanJpeg(body);
  if (!image || Math.max(image.width, image.height) > PHOTO_MAX_SIDE) throw new ApiError('PHOTO_INVALID');
  const sha256 = createHash('sha256').update(body).digest('hex');

  const file = fileOf(dir, branchId, photoId);
  const temporary = `${file}.${randomBytes(6).toString('hex')}.tmp`;
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(temporary, image.data, { flag: 'wx' });
  let placed = false;
  try {
    return await inBranch(ctx, async (tx, rev) => {
      const order = await loadOrder(tx, branchId, orderId);
      const existing = await tx.photo.findUnique({ where: { id: photoId } });
      if (existing) {
        if (existing.orderId !== orderId || existing.sha256 !== sha256) throw new ApiError('ID_CONFLICT');
        return orderResult(tx, branchId, orderId);
      }
      if (order.photos.length >= PHOTO_LIMIT) throw new ApiError('PHOTO_LIMIT');
      const now = ctx.now < order.receivedAt ? order.receivedAt : ctx.now;
      await tx.photo.create({ data: { id: photoId, orderId, sha256, bytes: image.data.length, width: image.width, height: image.height, accountId: ctx.accountId, takenAt: now } });
      await touch(tx, orderId, rev);
      await addEvent(tx, { ...ctx, now }, orderId, photoId, { kind: 'photo_added', data: { photoId } });
      // Berkas dipasang sebelum transaksi selesai: catatan tanpa foto lebih buruk daripada foto tanpa catatan.
      await rename(temporary, file);
      placed = true;
      return orderResult(tx, branchId, orderId);
    });
  } catch (error) {
    if (placed) await rm(file, { force: true });
    throw error;
  } finally {
    await rm(temporary, { force: true });
  }
}

/** Lokasi berkas, setelah dipastikan foto ini milik pesanan di cabang tersebut. */
export async function photoFile(db: Db, branchId: string, orderId: string, photoId: string): Promise<{ root: string; name: string }> {
  const photo = await db.photo.findFirst({ where: { id: photoId, orderId, removedAt: null, order: { branchId } }, select: { id: true } });
  if (!photo) throw new ApiError('NOT_FOUND');
  return { root: branchId, name: `${photo.id}.jpg` };
}

/** Untuk foto yang salah atau memuat orang lain. Berkasnya benar-benar dihapus; siapa dan kapan tetap tercatat. */
export async function removePhoto(ctx: Context, dir: string, orderId: string, photoId: string, eventId: string): Promise<OrderResultDto> {
  const { branchId, now } = ctx;
  const result = await inBranch(ctx, async (tx, rev) => {
    await loadOrder(tx, branchId, orderId);
    if (await alreadyDone(tx, orderId, eventId)) return orderResult(tx, branchId, orderId);
    const photo = await tx.photo.findFirst({ where: { id: photoId, orderId, removedAt: null } });
    if (!photo) throw new ApiError('NOT_FOUND');
    await tx.photo.update({ where: { id: photoId }, data: { removedAt: now } });
    await touch(tx, orderId, rev);
    await addEvent(tx, ctx, orderId, eventId, { kind: 'photo_removed', data: { photoId } });
    return orderResult(tx, branchId, orderId);
  });
  await rm(fileOf(dir, branchId, photoId), { force: true });
  return result;
}

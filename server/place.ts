/** Titik rumah: disimpan di pelanggan, disalin ke perjalanan hanya bila tulisan alamatnya sama. */
import type { z } from 'zod';
import { placeOf, type Place } from '../shared/place';
import type { placeSchema } from '../shared/schemas';
import { inBranch, type Context } from './context';
import type { Tx } from './db';
import { ApiError } from './errors';

const pair = (place: Place | null) => ({ lat: place?.lat ?? null, lng: place?.lng ?? null });

/** Titik yang boleh menempel di perjalanan ini. Tulisan yang beda tidak mendapat titik rumah. */
export const matchingPin = (customer: { address: string; lat: number | null; lng: number | null }, address: string) =>
  pair(customer.address.trim() === address.trim() ? placeOf(customer) : null);

export async function pinMatching(tx: Tx, customerId: string, address: string): Promise<{ lat: number | null; lng: number | null }> {
  const customer = await tx.customer.findUnique({ where: { id: customerId }, select: { address: true, lat: true, lng: true } });
  return customer ? matchingPin(customer, address) : { lat: null, lng: null };
}

/**
 * Mencatat alamat tulisan.
 * Alamat kosong diisi, dan titik yang sudah ada tetap menempel karena itu rumah yang sama.
 * Alamat lain tidak menimpa rumah yang sudah bertitik, dan tidak membawa titik itu.
 * Tanpa titik, alamat tulisan tetap mengikuti permintaan terakhir, seperti sebelumnya.
 */
export async function rememberAddress(tx: Tx, customerId: string, address: string, rev: number): Promise<{ lat: number | null; lng: number | null }> {
  const home = address.trim();
  const customer = await tx.customer.findUniqueOrThrow({ where: { id: customerId }, select: { address: true, lat: true, lng: true } });
  if (!home) return { lat: null, lng: null };
  if (customer.address.trim() === home) return matchingPin(customer, home);
  if (!customer.address.trim()) {
    await tx.customer.update({ where: { id: customerId }, data: { address: home, rev } });
    return pair(placeOf(customer));
  }
  if (placeOf(customer)) return { lat: null, lng: null };
  await tx.customer.update({ where: { id: customerId }, data: { address: home, rev } });
  return { lat: null, lng: null };
}

const OPEN_TRIP = { notIn: ['done' as const, 'cancelled' as const] };
const OPEN_BOOKING = { in: ['new' as const, 'accepted' as const] };

/** Pelanggan menandai atau menghapus titik rumah. Perjalanan terbuka dengan alamat yang sama ikut berubah. */
export function setMyPlace(ctx: Context, customerId: string, body: z.output<typeof placeSchema>): Promise<void> {
  return inBranch(ctx, async (tx, rev) => {
    const customer = await tx.customer.findFirst({ where: { id: customerId, branchId: ctx.branchId }, select: { address: true } });
    if (!customer) throw new ApiError('NOT_FOUND');
    const place = body.lat === null ? { lat: null, lng: null } : { lat: body.lat, lng: body.lng };
    await tx.customer.update({ where: { id: customerId }, data: { ...place, rev } });
    const address = customer.address.trim();
    if (!address) return;
    await tx.trip.updateMany({ where: { branchId: ctx.branchId, customerId, address, status: OPEN_TRIP }, data: { ...place, rev } });
    await tx.booking.updateMany({ where: { branchId: ctx.branchId, customerId, address, status: OPEN_BOOKING }, data: { ...place, rev } });
  });
}

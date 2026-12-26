/** Riwayat harga layanan, supaya harga yang sudah disepakati saat offline masih bisa dibuktikan. */
import { randomUUID } from 'node:crypto';
import type { PricedService } from '../shared/pricing';
import type { Tx } from './db';
import { MAX_AGE } from './stamp';

/** Dipanggil setiap layanan dibuat atau diubah, setelah configRev dinaikkan. */
export async function recordPrice(tx: Tx, serviceId: string): Promise<void> {
  const s = await tx.service.findUniqueOrThrow({ where: { id: serviceId } });
  const { configRev } = await tx.shop.findUniqueOrThrow({ where: { id: 1 }, select: { configRev: true } });
  const { name, nameEn, unit, priceRegular, hoursRegular, priceExpress, hoursExpress, active } = s;
  const price = { name, nameEn, unit, priceRegular, hoursRegular, priceExpress, hoursExpress, active };
  await tx.servicePrice.upsert({
    where: { serviceId_sinceRev: { serviceId, sinceRev: configRev } },
    create: { id: randomUUID(), serviceId, sinceRev: configRev, ...price },
    update: price,
  });
}

/** Layanan persis seperti pada configRev itu. Harga yang sudah lama diganti tidak berlaku lagi. */
export async function servicesAt(tx: Tx, ids: string[], configRev: number, now: Date): Promise<PricedService[]> {
  const rows = await tx.servicePrice.findMany({ where: { serviceId: { in: ids } }, orderBy: { sinceRev: 'asc' } });
  return ids.flatMap((id) => {
    const history = rows.filter((r) => r.serviceId === id);
    const index = history.findLastIndex((r) => r.sinceRev <= configRev);
    const row = history[index];
    const replaced = history[index + 1];
    if (!row || (replaced && now.getTime() - replaced.createdAt.getTime() > MAX_AGE)) return [];
    return [{ ...row, id }];
  });
}

/** Salinan data cabang di perangkat: diisi dari server lewat kursor perubahan, dan dibatasi pada yang masih dipakai. */
import type { ChangesDto, CustomerDto, OrderDto } from '../../../shared/api';
import { isDone } from '../../../shared/domain';
import type { Call } from '../lib/api';
import type { Cursor, DeviceDb } from './db';

const DAY = 24 * 3_600_000;
/** Pesanan selesai dan pelanggan lama tidak disimpan di perangkat; halamannya mengambil dari server. */
const KEEP_DONE = 3 * DAY;
export const KEEP_CUSTOMER = 180 * DAY;

/**
 * Menyimpan jawaban server; versi yang lebih lama tidak menimpa yang lebih baru.
 * Jawaban yang baru tiba setelah orangnya keluar tidak disimpan.
 */
export async function saveCopies(db: DeviceDb, orders: OrderDto[], customers: CustomerDto[]): Promise<void> {
  await db.transaction('rw', db.orders, db.customers, db.kv, async () => {
    if (!(await db.recall('boot'))) return;
    const have = await db.orders.bulkGet(orders.map((o) => o.id));
    await db.orders.bulkPut(orders.filter((o, i) => (have[i]?.version ?? 0) <= o.version));
    await db.customers.bulkPut(customers);
  });
}

/** Mengambil perubahan sejak kontak terakhir. */
export async function pull(db: DeviceDb, call: Call, branchId: string): Promise<{ configRev: number }> {
  const fetchSince = (since: number) => call<ChangesDto>('GET', `/branches/${branchId}/changes?since=${since}`);
  const stored = await db.recall('cursor');
  const before = stored?.branchId === branchId ? stored : undefined;
  let changes = await fetchSince(before?.rev ?? 0);
  // Database server diganti atau dipulihkan dari cadangan: salinan lama tidak bisa dilanjutkan.
  const restart = !before || changes.rev < before.rev;
  if (before && restart) changes = await fetchSince(0);

  await db.transaction('rw', db.orders, db.customers, db.kv, async () => {
    if (!(await db.recall('boot'))) return;
    if (restart) {
      await db.orders.clear();
      await db.customers.clear();
    }
    await saveCopies(db, changes.orders, changes.customers);
    // Tab lain mungkin sudah menyimpan kursor yang lebih baru selama permintaan ini berjalan.
    const latest = restart ? undefined : await db.recall('cursor');
    const cursor: Cursor = {
      branchId,
      rev: Math.max(changes.rev, latest?.branchId === branchId ? latest.rev : 0),
      unpaid: changes.unpaid ?? latest?.unpaid ?? 0,
      serverNow: changes.now,
      offset: Date.parse(changes.now) - Date.now(),
    };
    await db.keep('cursor', cursor);
  });
  return { configRev: changes.configRev };
}

/** Dipanggil saat aplikasi dibuka: membuang salinan yang sudah tidak diperlukan. */
export async function prune(db: DeviceDb): Promise<void> {
  const cursor = await db.recall('cursor');
  if (!cursor) return;
  const now = Date.now() + cursor.offset;
  await db.transaction('rw', db.orders, db.customers, db.ops, async () => {
    const queued = new Set((await db.ops.toArray()).map((op) => op.orderId));
    const orders = await db.orders.toArray();
    const old = orders.filter((o) => {
      const closedAt = o.cancelledAt ?? (isDone(o.stage) ? o.stageAt : null);
      return closedAt !== null && now - Date.parse(closedAt) > KEEP_DONE && !queued.has(o.id);
    });
    await db.orders.bulkDelete(old.map((o) => o.id));
    const gone = new Set(old.map((o) => o.id));
    const needed = new Set(orders.filter((o) => !gone.has(o.id)).map((o) => o.customerId));
    const idle = await db.customers.filter((c) => !needed.has(c.id) && (!c.lastOrderAt || now - Date.parse(c.lastOrderAt) > KEEP_CUSTOMER)).primaryKeys();
    await db.customers.bulkDelete(idle);
  });
}

/** Migrasi M2 dijalankan di atas database yang sudah berisi data M1, bukan hanya database kosong. */
import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { changesDto } from '../server/dto';
import { createOrder } from '../server/orders';
import { reportDto } from '../server/reports';
import { dueOf } from '../shared/money';
import { NO_CONTENTS } from './fixtures';
import { openDatabase } from './harness';

test('data M1 utuh, terisi nilai awal yang benar, dan langsung bisa dipakai', async () => {
  const id = { branch: randomUUID(), owner: randomUUID(), service: randomUUID(), customer: randomUUID(), order: randomUUID(), cancelled: randomUUID(), payment: randomUUID() };
  // Persis cara versi pertama menulis: jam UTC tanpa zona, di PostgreSQL yang zonanya bukan UTC.
  const m1 = `
    SET TIME ZONE 'Asia/Makassar';
    INSERT INTO "Shop" (id, name, "configRev", "updatedAt") VALUES (1, 'Toko Lama', 7, now());
    INSERT INTO "Branch" (id, name, address, phone, timezone, "lastTagNo", rev, "updatedAt") VALUES ('${id.branch}', 'Toko Lama', 'Jl. Contoh', '0800', 'Asia/Makassar', 2, 9, now());
    INSERT INTO "Account" (id, role, username, name, "pinHash", "updatedAt") VALUES ('${id.owner}', 'OWNER', 'sari', 'Sari', 'x', now());
    INSERT INTO "Service" (id, name, unit, "priceRegular", "hoursRegular", "updatedAt") VALUES ('${id.service}', 'Cuci setrika', 'kg', 8000, 48, now());
    INSERT INTO "Customer" (id, "branchId", name, phone, rev, "updatedAt") VALUES ('${id.customer}', '${id.branch}', 'Bu Lama (contoh)', '0800-0000-0001', 1, now());
    INSERT INTO "Order" (id, "branchId", "tagNo", "customerId", speed, total, "receivedAt", "dueAt", "stageAt", "createdDigest", version, rev, "updatedAt") VALUES
      ('${id.order}', '${id.branch}', 1, '${id.customer}', 'regular', 36000, '2026-12-20T02:00:00', '2026-12-22T02:00:00', '2026-12-20T02:00:00', 'a', 3, 8, now()),
      ('${id.cancelled}', '${id.branch}', 2, '${id.customer}', 'regular', 8000, '2026-12-19T02:00:00', '2026-12-21T02:00:00', '2026-12-19T02:00:00', 'b', 1, 9, now());
    UPDATE "Order" SET "cancelledAt" = '2026-12-19T03:00:00' WHERE id = '${id.cancelled}';
    INSERT INTO "OrderLine" ("orderId", "serviceId", position, name, unit, "qtyCenti", price, hours, amount) VALUES ('${id.order}', '${id.service}', 0, 'Cuci setrika', 'kg', 450, 8000, 48, 36000);
    INSERT INTO "Payment" (id, "orderId", method, amount, "accountId", "paidAt") VALUES ('${id.payment}', '${id.order}', 'cash', 10000, '${id.owner}', '2026-12-20T02:01:00');
    INSERT INTO "OrderEvent" (id, "orderId", kind, data, "accountId", at) VALUES
      ('${id.order}', '${id.order}', 'created', '{"pieces":0}', '${id.owner}', '2026-12-20T02:00:00'),
      ('${id.payment}', '${id.order}', 'paid', '{"method":"cash","amount":10000}', '${id.owner}', '2026-12-20T02:01:00');`;
  const { db, close } = await openDatabase({ after: '20261225000000_init', sql: m1 });
  try {
    const changes = await changesDto(db, id.branch, 0);
    const order = changes.orders.find((o) => o.id === id.order)!;
    expect(order).toMatchObject({ tagNo: 1, total: 36_000, paid: 10_000, refunded: 0, photos: [], editRev: 1, version: 3 });
    expect(dueOf(order)).toBe(26_000);
    // Kejadian lama tidak tiba-tiba disebut "dicatat offline".
    expect(order.events.map((e) => [e.kind, e.recordedAt, e.doubt])).toEqual([['created', undefined, undefined], ['paid', undefined, undefined]]);
    expect(changes.unpaid).toBe(26_000);
    expect(changes.customers).toMatchObject([{ id: id.customer, lastOrderAt: '2026-12-20T02:00:00.000Z' }]);
    expect(await reportDto(db, id.branch, { from: '2026-12-20', to: '2026-12-20' })).toMatchObject({ totals: { orders: 1, revenue: 36_000, paidIn: 10_000 }, owed: 26_000 });

    const input = { customer: { id: id.customer }, speed: 'regular' as const, lines: [{ serviceId: id.service, qtyCenti: 100 }], contents: NO_CONTENTS, note: '', expectedTotal: 8000, payment: null };
    const ctx = { db, branchId: id.branch, accountId: id.owner, now: new Date() };
    expect((await createOrder(ctx, { id: randomUUID(), ...input })).order.tagNo).toBe(3);
    // Harga yang berlaku sebelum migrasi dikenal, untuk pesanan offline.
    expect((await createOrder(ctx, { id: randomUUID(), ...input, pricesAt: 7 })).order.tagNo).toBe(4);
  } finally {
    await close();
  }
});

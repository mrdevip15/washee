/** Antrean perangkat terhadap server sungguhan: ganti orang, sesi habis, akses dicabut, dan salinan di perangkat. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { OpOf } from '../web/src/offline/ops';
import { Device } from './device';
import { jpegWith } from './fixtures';
import { seedShop, startServer, type Client, type Seeded, type TestServer } from './harness';

let server: TestServer;
let s: Seeded;
let owner: Client;
beforeAll(async () => {
  server = await startServer();
  s = await seedShop(server.db);
  owner = await server.signIn(s.owner);
});
afterAll(() => server.close());

const phone = async (account = s.adminA) => new Device(await server.signIn(account)).enter();
const onServer = (id: string) => server.db.order.findUniqueOrThrow({ where: { id }, include: { payments: true, events: { orderBy: { at: 'asc' } }, photos: true, refunds: true } });
const photo = (orderId: string) => {
  const file = jpegWith({ width: 8, height: 8 });
  return { orderId, op: { kind: 'photo', body: { width: 8, height: 8 } } as OpOf<'photo'>, data: new Uint8Array(file).buffer };
};

describe('orang dan sesi', () => {
  test('antrean Dedi menunggu Dedi; dikirimkan Sari hanya bila Sari memutuskannya, dan keduanya tercatat', async () => {
    const hp = await phone(s.adminA);
    hp.link = false;
    const order = hp.newOrder(s.kiloan);
    await hp.outbox.submit([order]);
    hp.link = true;
    await hp.enter(owner);
    expect(await hp.outbox.flush()).toBe('done');
    expect(await hp.ops()).toHaveLength(1);
    // Cuciannya tetap terlihat oleh siapa pun yang masuk.
    expect((await hp.view(order.orderId)).waiting).toBe(1);

    await hp.outbox.takeOver(s.adminA);
    await hp.outbox.flush();
    expect(await hp.ops()).toEqual([]);
    const [event] = (await onServer(order.orderId)).events;
    expect(event).toMatchObject({ accountId: s.owner, madeById: s.adminA });
  });

  test('sesi habis: antrean tetap ada dan terkirim setelah masuk lagi', async () => {
    const client = await server.signIn(s.adminA);
    const hp = await new Device(client).enter();
    hp.link = false;
    const order = hp.newOrder(s.kiloan);
    await hp.outbox.submit([order, photo(order.orderId)]);
    await server.db.session.deleteMany({ where: { accountId: s.adminA } });
    hp.link = true;
    expect(await hp.outbox.flush()).toBe('ended');
    // Seperti yang dilakukan aplikasi saat sesi berakhir.
    await hp.db.clearCopies();
    expect([await hp.db.orders.count(), await hp.db.customers.count(), await hp.db.ops.count(), await hp.db.blobs.count()]).toEqual([0, 0, 2, 1]);
    await hp.enter(await server.signIn(s.adminA));
    await hp.outbox.flush();
    expect((await onServer(order.orderId)).photos).toHaveLength(1);
  });

  test('akun lain masuk lewat tab lain: antrean tidak berpindah tangan', async () => {
    const hp = await phone(s.adminA);
    hp.link = false;
    await hp.outbox.submit([hp.newOrder(s.kiloan)]);
    hp.client = owner;
    hp.link = true;
    expect(await hp.outbox.flush()).toBe('ended');
    expect(hp.accessLost).toBe(1);
    expect((await hp.ops())[0]).toMatchObject({ state: 'waiting', by: s.adminA });
  });

  test('cabang dicabut: antrean tidak dianggap salah isi', async () => {
    const extra = randomUUID();
    await server.db.account.create({ data: { id: extra, username: 'pindahan', name: 'Pindahan', role: 'ADMIN', pinHash: 'x', branches: { create: { branchId: s.branchA } } } });
    const hp = await phone(extra);
    hp.link = false;
    await hp.outbox.submit([hp.newOrder(s.kiloan)]);
    await server.db.accountBranch.deleteMany({ where: { accountId: extra } });
    hp.link = true;
    expect(await hp.outbox.flush()).toBe('ended');
    expect((await hp.ops())[0].state).toBe('waiting');
  });

  test('jawaban yang tiba setelah keluar tidak menyimpan data pelanggan lagi', async () => {
    const hp = await phone();
    await hp.outbox.submit([hp.newOrder(s.kiloan)]);
    await hp.db.clearCopies();
    await hp.pull();
    expect(await hp.db.customers.count()).toBe(0);
  });
});

describe('server menolak saat orangnya masih menunggu', () => {
  test('galatnya dilempar ke formulir dan tidak tertinggal di antrean', async () => {
    const hp = await phone();
    const order = hp.newOrder(s.kiloan);
    order.op.body.expectedTotal = 1;
    await expect(hp.outbox.submit([order, photo(order.orderId)])).rejects.toMatchObject({ code: 'PRICE_CHANGED' });
    expect([await hp.db.ops.count(), await hp.db.blobs.count()]).toEqual([0, 0]);
  });
});

describe('salinan di perangkat', () => {
  test('server dipulihkan dari cadangan: salinan dimuat ulang dari awal', async () => {
    const hp = await phone();
    const cursor = (await hp.db.recall('cursor'))!;
    await hp.db.keep('cursor', { ...cursor, rev: cursor.rev + 1000 });
    await hp.pull();
    expect((await hp.db.recall('cursor'))!.rev).toBeLessThanOrEqual(cursor.rev + 1);
    expect(await hp.db.orders.count()).toBeGreaterThan(0);
  });

  test('pelanggan lama tidak ikut disimpan, kecuali punya pesanan berjalan', async () => {
    const old = new Date(Date.now() - 200 * 86_400_000);
    const branchId = s.branchA;
    const [idle, busy] = [randomUUID(), randomUUID()];
    await server.db.customer.createMany({ data: [idle, busy].map((id) => ({ id, branchId, name: 'Lama (contoh)', phone: '0800-0000-0009', rev: 1, lastOrderAt: old })) });
    const order = (await owner.post(`/branches/${branchId}/orders`, { ...(await phone()).newOrder(s.kiloan).op.body, customer: { id: busy } })).body.order;
    await server.db.customer.update({ where: { id: busy }, data: { lastOrderAt: old } });
    const hp = await phone();
    expect(order.customerId).toBe(busy);
    expect(await hp.db.customers.get(idle)).toBeUndefined();
    expect(await hp.db.customers.get(busy)).toBeDefined();
  });
});

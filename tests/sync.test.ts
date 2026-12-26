/** Antrean perangkat terhadap server sungguhan: putus sambungan, dua HP, dua tab, dan bentrokan. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { tempCode } from '../shared/temp-code';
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
const stage = (orderId: string, from: string, to: string) => ({ orderId, op: { kind: 'stage', body: { from, to } } as OpOf<'stage'> });
const pay = (orderId: string, amount: number) => ({ orderId, op: { kind: 'pay', body: { method: 'cash', amount } } as OpOf<'pay'> });
const photo = (orderId: string) => {
  const file = jpegWith({ width: 8, height: 8 });
  return { orderId, op: { kind: 'photo', body: { width: 8, height: 8 } } as OpOf<'photo'>, data: new Uint8Array(file).buffer };
};

describe('tanpa sambungan', () => {
  test('pesanan dibuat, dibayar, difoto, dan dipindah tahap; semuanya sampai berurutan saat tersambung', async () => {
    const hp = await phone();
    hp.link = false;
    const order = hp.newOrder(s.kiloan);
    expect(await hp.outbox.submit([order, photo(order.orderId)])).toEqual({ queued: true });
    await hp.outbox.submit([pay(order.orderId, 10_000)]);
    await hp.outbox.submit([stage(order.orderId, 'received', 'washing')]);
    await hp.outbox.submit([hp.edit(await hp.view(order.orderId), { note: 'pisah putih' })]);

    const local = await hp.view(order.orderId);
    expect(local).toMatchObject({ tagNo: null, stage: 'washing', total: 36_000, paid: 10_000, note: 'pisah putih', waiting: 5, check: 0 });
    expect(local.photos).toHaveLength(1);

    hp.link = true;
    expect(await hp.outbox.flush()).toBe('done');
    expect(await hp.ops()).toEqual([]);
    expect(await hp.db.blobs.count()).toBe(0);
    const saved = await onServer(order.orderId);
    expect(saved).toMatchObject({ stage: 'washing', note: 'pisah putih', total: 36_000 });
    expect(saved.payments.map((p) => p.amount)).toEqual([10_000]);
    expect(saved.photos).toHaveLength(1);
    // Foto paling akhir supaya uang dan tahap tidak menunggu unggahan.
    expect(hp.sent.at(-1)).toMatch(/^PUT .*photos/);
    const shown = await hp.view(order.orderId);
    expect(shown).toMatchObject({ tagNo: saved.tagNo, waiting: 0 });
    expect(tempCode(shown.id)).toBe(tempCode(local.id));
  });

  test('jawaban server hilang: dikirim ulang tanpa pesanan atau uang ganda', async () => {
    const hp = await phone();
    hp.link = 'lost';
    const order = hp.newOrder(s.kiloan, { paid: true });
    expect(await hp.outbox.submit([order])).toEqual({ queued: true });
    // Data dari server sudah memuat pesanannya, tetapi antreannya belum tahu: layar tidak menghitung dua kali.
    hp.link = true;
    await hp.pull();
    expect(await hp.view(order.orderId)).toMatchObject({ paid: 36_000, waiting: 1 });
    await hp.outbox.flush();
    expect((await onServer(order.orderId)).payments).toHaveLength(1);
    hp.link = 'lost';
    const refund = { orderId: order.orderId, op: { kind: 'refund', body: { method: 'cash', amount: 1_000, reason: '' } } as OpOf<'refund'> };
    await hp.outbox.submit([refund]);
    hp.link = true;
    await hp.outbox.flush();
    expect((await onServer(order.orderId)).refunds).toHaveLength(1);
    expect(await hp.ops()).toEqual([]);
  });

  test('aplikasi ditutup di tengah kirim: antrean dilanjutkan oleh aplikasi yang dibuka lagi', async () => {
    const name = randomUUID();
    const before = await new Device(await server.signIn(s.adminA), name).enter();
    before.link = false;
    const order = before.newOrder(s.kiloan);
    await before.outbox.submit([order]);
    // Gilirannya masih tercatat atas tab yang mati.
    await before.db.keep('lease', { owner: 'tab-mati', until: Date.now() + 500 });
    before.db.close();

    const after = await new Device(await server.signIn(s.adminA), name).enter();
    expect(await after.outbox.flush()).toBe('busy');
    await new Promise((resolve) => setTimeout(resolve, 550));
    expect(await after.outbox.flush()).toBe('done');
    expect((await onServer(order.orderId)).tagNo).toBeGreaterThan(0);
  });

  test('dua tab mengirim bersamaan: setiap perubahan sampai sekali', async () => {
    const hp = await phone();
    hp.link = false;
    const orders = Array.from({ length: 4 }, () => hp.newOrder(s.kiloan, { paid: true }));
    for (const o of orders) await hp.outbox.add(o);
    hp.link = true;
    const other = hp.openTab();
    await Promise.all([hp.outbox.flush(), other.flush()]);
    await hp.outbox.flush();
    expect(hp.sent).toHaveLength(4);
    for (const o of orders) expect((await onServer(o.orderId)).payments).toHaveLength(1);
  });

  test('piutang di layar ikut memperhitungkan antrean', async () => {
    const hp = await phone();
    hp.link = false;
    const order = hp.newOrder(s.kiloan);
    await hp.outbox.submit([order]);
    await hp.outbox.submit([pay(order.orderId, 6_000)]);
    const { project } = await import('../web/src/offline/project');
    expect(project(await hp.db.orders.toArray(), await hp.db.customers.toArray(), await hp.ops()).unpaidDelta).toBe(30_000);
  });
});

describe('dua HP, satu pesanan', () => {
  const shared = async () => {
    const [a, b] = [await phone(), await phone()];
    const order = a.newOrder(s.kiloan);
    await a.outbox.submit([order]);
    await b.pull();
    return { a, b, id: order.orderId };
  };

  test('ubahan yang bentrok menunggu keputusan; versi kedua belah pihak masih ada', async () => {
    const { a, b, id } = await shared();
    b.link = false;
    await b.outbox.submit([b.edit(await b.view(id), { note: 'dari B' })]);
    await b.outbox.submit([b.edit(await b.view(id), { note: 'dari B lagi' })]);
    await a.outbox.submit([a.edit(await a.view(id), { note: 'dari A' })]);
    b.link = true;
    await b.outbox.flush();
    expect((await onServer(id)).note).toBe('dari A');
    const ops = await b.ops();
    // Ubahan kedua dibuat di atas yang pertama, jadi tidak boleh lolos sendiri.
    expect(ops.map((op) => [op.state, op.code])).toEqual([['check', 'STALE'], ['check', 'STALE']]);
    expect(await b.view(id)).toMatchObject({ note: 'dari A', check: 2, waiting: 0 });

    const [first, last] = ops as OpOf<'update'>[];
    await b.outbox.discard(first);
    const current = await b.view(id);
    await b.outbox.retry(last, { body: { ...last.body, baseEdit: current.editRev } });
    await b.outbox.flush();
    expect((await onServer(id)).note).toBe('dari B lagi');
    expect(await b.ops()).toEqual([]);
  });

  test('tahap dan pembayaran dari HP lain tidak membentrokkan ubahan', async () => {
    const { a, b, id } = await shared();
    b.link = false;
    await b.outbox.submit([b.edit(await b.view(id), { note: 'dari B' })]);
    await a.outbox.submit([stage(id, 'received', 'washing')]);
    await a.outbox.submit([pay(id, 5_000)]);
    b.link = true;
    await b.outbox.flush();
    expect(await b.ops()).toEqual([]);
    expect(await onServer(id)).toMatchObject({ note: 'dari B', stage: 'washing' });
  });

  test('uang yang diterima dua kasir: yang berlebih ditahan, lalu bisa dicatat atau meninggalkan jejak', async () => {
    const { a, b, id } = await shared();
    b.link = false;
    await b.outbox.submit([pay(id, 36_000)]);
    await b.outbox.submit([pay(id, 1_000)]).catch(() => {});
    await a.outbox.submit([pay(id, 36_000)]);
    b.link = true;
    await b.outbox.flush();
    const [first, second] = (await b.ops()) as OpOf<'pay'>[];
    expect([first.code, second.code]).toEqual(['PAYMENT_TOO_LARGE', 'PAYMENT_TOO_LARGE']);
    expect(await b.view(id)).toMatchObject({ paid: 36_000, check: 2 });

    await b.outbox.retry(first, { body: { ...first.body, allowExcess: true } });
    await b.outbox.dropMoney(second);
    await b.outbox.flush();
    expect(await b.ops()).toEqual([]);
    const saved = await onServer(id);
    expect(saved.payments.map((p) => p.amount)).toEqual([36_000, 36_000]);
    expect(saved.events.filter((e) => e.kind === 'money_dropped')).toHaveLength(1);
  });

  test('pembayaran untuk pesanan yang dibatalkan HP lain tidak lenyap', async () => {
    const { a, b, id } = await shared();
    b.link = false;
    await b.outbox.submit([pay(id, 36_000)]);
    await a.outbox.submit([{ orderId: id, op: { kind: 'cancel', body: { reason: '' } } }]);
    b.link = true;
    await b.outbox.flush();
    const [op] = (await b.ops()) as OpOf<'pay'>[];
    expect(op).toMatchObject({ state: 'check', code: 'ORDER_CLOSED', body: { amount: 36_000 } });
  });

  test('tahap: tujuan yang sama tidak bentrok, dan hanya pilihan terakhir yang ditanyakan', async () => {
    const { a, b, id } = await shared();
    b.link = false;
    await b.outbox.submit([stage(id, 'received', 'washing')]);
    await a.outbox.submit([stage(id, 'received', 'washing')]);
    b.link = true;
    await b.outbox.flush();
    expect(await b.ops()).toEqual([]);

    b.link = false;
    await b.outbox.submit([stage(id, 'washing', 'drying')]);
    await b.outbox.submit([stage(id, 'drying', 'ironing')]);
    await a.outbox.submit([stage(id, 'washing', 'ready')]);
    b.link = true;
    await b.outbox.flush();
    const ops = (await b.ops()) as OpOf<'stage'>[];
    expect(ops.map((op) => [op.body.to, op.code])).toEqual([['ironing', 'STALE']]);
    // Tampilannya mengikuti server, bukan mundur ke pilihan yang ditolak.
    expect((await b.view(id)).stage).toBe('ready');
    await b.outbox.retry(ops[0], { body: { from: 'ready', to: 'ironing' } });
    await b.outbox.flush();
    expect((await onServer(id)).stage).toBe('ironing');
  });
});

describe('harga berubah selama offline', () => {
  const raise = async (price: number) => {
    const boot = (await owner.get('/me')).body;
    const { id, position: _, ...service } = boot.services.find((x: { id: string }) => x.id === s.kiloan);
    expect((await owner.put(`/settings/services/${id}`, { ...service, priceRegular: price })).status).toBe(200);
  };
  afterAll(() => raise(8_000));

  test('pesanan ditahan, tetap terlihat, dan harga yang disepakati bisa dipertahankan', async () => {
    const hp = await phone();
    hp.link = false;
    const order = hp.newOrder(s.kiloan, { paid: true });
    await hp.outbox.submit([order]);
    await hp.outbox.submit([stage(order.orderId, 'received', 'washing')]);
    await raise(9_000);
    hp.link = true;
    await hp.outbox.flush();
    const [create, next] = await hp.ops();
    expect(create).toMatchObject({ state: 'check', code: 'PRICE_CHANGED' });
    // Yang menempel padanya ikut menunggu.
    expect(next.state).toBe('waiting');
    expect(await hp.view(order.orderId)).toMatchObject({ total: 36_000, stage: 'washing', check: 1, waiting: 1 });

    const op = create as OpOf<'create'>;
    await hp.outbox.retry(op, { body: { ...op.body, pricesAt: op.configRev } });
    await hp.outbox.flush();
    expect(await onServer(order.orderId)).toMatchObject({ total: 36_000, stage: 'washing' });
  });

  test('memilih harga baru yang lebih murah tidak menghilangkan uang yang sudah diterima', async () => {
    const hp = await phone();
    hp.link = false;
    const order = hp.newOrder(s.kiloan, { paid: true });
    const before = order.op.body.expectedTotal;
    await hp.outbox.submit([order]);
    await raise(4_000);
    hp.link = true;
    await hp.outbox.flush();
    const [op] = (await hp.ops()) as OpOf<'create'>[];
    const lines = op.view.lines.map((l) => ({ ...l, price: 4_000, amount: 18_000 }));
    await hp.outbox.retryCreate(op, { ...op.body, expectedTotal: 18_000 }, lines);
    await hp.outbox.flush();
    expect(await hp.ops()).toEqual([]);
    const saved = await onServer(order.orderId);
    expect(saved.total).toBe(18_000);
    expect(saved.payments.map((p) => p.amount)).toEqual([before]);
  });
});

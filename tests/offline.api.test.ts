/** Aturan server untuk perubahan yang datang dari antrean perangkat. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { OrderDto } from '../shared/api';
import { stampOf } from '../server/stamp';
import { draftFor, editOf, metaOf, NO_CONTENTS, stageBody } from './fixtures';
import { seedShop, startServer, type Client, type Seeded, type TestServer } from './harness';

let server: TestServer;
let s: Seeded;
let owner: Client;
let adminA: Client;
let orders: string;
beforeAll(async () => {
  server = await startServer();
  s = await seedShop(server.db);
  owner = await server.signIn(s.owner);
  adminA = await server.signIn(s.adminA);
  orders = `/branches/${s.branchA}/orders`;
});
afterAll(() => server.close());

const create = async (over: Parameters<typeof draftFor>[1] = {}): Promise<OrderDto> => {
  const reply = await adminA.post(orders, draftFor(s, over));
  expect(reply.status).toBe(201);
  return reply.body.order;
};
const minutesAgo = (iso: string) => (Date.now() - Date.parse(iso)) / 60_000;

describe('waktu kejadian', () => {
  const now = new Date('2026-12-26T05:00:00Z');
  const at = (iso: string, sentAt: string, after: string | null = null) => stampOf({ by: s?.owner ?? '', at: iso, sentAt, after }, now);

  test('yang dipakai lamanya menunggu, bukan jam perangkat', () => {
    expect(at('2026-12-26T03:00:00Z', '2026-12-26T05:00:00Z')).toMatchObject({ at: new Date('2026-12-26T03:00:00Z'), doubt: false });
    // Jam HP meleset enam tahun: tetap dua jam yang lalu.
    expect(at('2020-01-01T00:00:00Z', '2020-01-01T02:00:00Z')).toMatchObject({ at: new Date('2026-12-26T03:00:00Z'), doubt: false });
  });

  test('jam yang diubah di tengah jalan dijepit ke batas yang pasti dan ditandai', () => {
    expect(at('2026-12-26T09:00:00Z', '2026-12-26T05:00:00Z')).toMatchObject({ at: now, doubt: true });
    const after = '2026-12-26T01:00:00Z';
    expect(at('2020-01-01T00:00:00Z', '2026-12-26T05:00:00Z', after)).toMatchObject({ at: new Date(after), doubt: true });
    expect(at('2020-01-01T00:00:00Z', '2026-12-26T05:00:00Z')).toMatchObject({ doubt: true });
    expect(at('2026-12-26T04:00:00Z', '2026-12-26T05:00:00Z', '2030-01-01T00:00:00Z').doubt).toBe(true);
  });

  test('pesanan offline memakai jam terima yang sebenarnya, untuk tenggat dan tanggal bayar', async () => {
    const order = await create({ meta: metaOf(s.adminA, 180, { skewMs: -400 * 86_400_000 }), payment: { id: randomUUID(), method: 'cash', amount: null } });
    expect(minutesAgo(order.receivedAt)).toBeCloseTo(180, 0);
    expect(Date.parse(order.dueAt) - Date.parse(order.receivedAt)).toBe(48 * 3_600_000);
    expect(minutesAgo(order.payments[0].at)).toBeCloseTo(180, 0);
    expect(order.events[0]).toMatchObject({ kind: 'created', by: 'admin.a' });
    expect(minutesAgo(order.events[0].recordedAt!)).toBeLessThan(1);
    // Yang langsung tersimpan tidak diberi keterangan offline.
    expect((await create()).events[0].recordedAt).toBeUndefined();
  });

  test('kejadian tidak pernah lebih awal daripada cuciannya diterima', async () => {
    const order = await create();
    const moved = (await adminA.post(`${orders}/${order.id}/stage`, stageBody('received', 'washing', metaOf(s.adminA, 600)))).body.order as OrderDto;
    expect(moved.stageAt).toBe(order.receivedAt);
  });
});

describe('pelaku', () => {
  test('perubahan milik orang lain ditolak, kecuali sengaja dikirimkan dan keduanya tercatat', async () => {
    const body = draftFor(s, { meta: metaOf(s.adminA, 30) });
    expect((await owner.post(orders, body)).code).toBe('ACTOR_MISMATCH');
    expect(await server.db.order.findUnique({ where: { id: body.id } })).toBeNull();
    const sent = await owner.post(orders, { ...body, meta: { ...body.meta!, takeover: true } });
    expect(sent.body.order.events[0]).toMatchObject({ by: 'admin.a', sentBy: 'owner' });
    // Orang cabang lain, pelanggan, dan ID karangan tidak bisa dijadikan nama pembuat.
    for (const by of [s.adminB, s.customerAccount, randomUUID()]) {
      expect((await owner.post(orders, draftFor(s, { meta: metaOf(by, 1, { takeover: true }) }))).code).toBe('ACTOR_MISMATCH');
    }
  });

  test('menonaktifkan staf tidak membuat perubahannya yang belum terkirim ikut hilang', async () => {
    const temp = randomUUID();
    await server.db.account.create({ data: { id: temp, username: 'sementara', name: 'Sementara', role: 'ADMIN', pinHash: 'x', active: false, branches: { create: { branchId: s.branchA } } } });
    const sent = await adminA.post(orders, draftFor(s, { meta: metaOf(temp, 90, { takeover: true }) }));
    expect(sent.body.order.events[0]).toMatchObject({ by: 'Sementara', sentBy: 'admin.a' });
  });
});

describe('dua perangkat', () => {
  test('ubahan rincian tidak bentrok dengan tahap atau pembayaran dari HP lain', async () => {
    const order = await create();
    const url = `${orders}/${order.id}`;
    await owner.post(`${url}/stage`, stageBody('received', 'washing'));
    await owner.post(`${url}/payments`, { id: randomUUID(), method: 'cash', amount: 10_000 });
    const edited = await adminA.put(url, editOf(order, { note: 'pisah warna' }));
    expect(edited.body.order).toMatchObject({ note: 'pisah warna', stage: 'washing', paid: 10_000, editRev: 2 });
    // Ubahan kedua dari versi yang sama bentrok dengan ubahan pertama.
    expect((await owner.put(url, editOf(order, { note: 'lain' }))).code).toBe('STALE');
    expect((await owner.put(url, { ...editOf(order), baseEdit: undefined })).code).toBe('VALIDATION');
  });

  test('uang yang sudah diterima tetap bisa dicatat walau berlebih atau pesanannya batal', async () => {
    const order = await create({ payment: { id: randomUUID(), method: 'transfer', amount: null } });
    const url = `${orders}/${order.id}`;
    const cash = { id: randomUUID(), method: 'cash', amount: 36_000 };
    expect((await adminA.post(`${url}/payments`, cash)).code).toBe('PAYMENT_TOO_LARGE');
    const over = await adminA.post(`${url}/payments`, { ...cash, allowExcess: true });
    expect(over.body.order).toMatchObject({ total: 36_000, paid: 72_000 });
    const cancelled = await create();
    await adminA.post(`${orders}/${cancelled.id}/cancel`, { eventId: randomUUID(), reason: '' });
    expect((await adminA.post(`${orders}/${cancelled.id}/payments`, { ...cash, id: randomUUID() })).code).toBe('ORDER_CLOSED');
    expect((await adminA.post(`${orders}/${cancelled.id}/payments`, { ...cash, id: randomUUID(), allowExcess: true })).body.order.paid).toBe(36_000);
  });

  test('uang yang tidak jadi dicatat meninggalkan jejak, sekali saja', async () => {
    const order = await create();
    const drop = { eventId: randomUUID(), what: 'payment', method: 'cash', amount: 5_000 };
    await adminA.post(`${orders}/${order.id}/drops`, drop);
    const after = (await adminA.post(`${orders}/${order.id}/drops`, drop)).body.order as OrderDto;
    expect(after.paid).toBe(0);
    expect(after.events.filter((e) => e.kind === 'money_dropped')).toHaveLength(1);
  });

  test('chat WhatsApp yang dibuka dicatat sekali dan terlihat perangkat lain', async () => {
    const order = await create();
    const { rev } = (await adminA.get(`/branches/${s.branchA}/changes`)).body;
    const contact = { eventId: randomUUID(), about: 'ready' };
    await Promise.all([1, 2].map(() => adminA.post(`${orders}/${order.id}/contacts`, contact)));
    const { orders: changed } = (await owner.get(`/branches/${s.branchA}/changes?since=${rev}`)).body as { orders: OrderDto[] };
    expect(changed.find((o) => o.id === order.id)?.events.filter((e) => e.kind === 'contacted')).toHaveLength(1);
  });
});

describe('harga saat offline', () => {
  const service = { name: 'Cuci setrika', nameEn: 'Wash & iron', unit: 'kg', hoursRegular: 48, priceExpress: 13000, hoursExpress: 8, active: true };

  test('harga yang memang pernah berlaku boleh dipertahankan; harga karangan tidak', async () => {
    const seen = (await adminA.get('/me')).body.shop.configRev as number;
    await owner.put(`/settings/services/${s.kiloan}`, { ...service, priceRegular: 9000 });
    const old = draftFor(s);
    expect((await adminA.post(orders, old)).code).toBe('PRICE_CHANGED');
    const kept = await adminA.post(orders, { ...old, pricesAt: seen });
    expect(kept.body.order).toMatchObject({ total: 36_000 });
    expect(kept.body.order.lines[0].price).toBe(8000);
    expect((await adminA.post(orders, draftFor(s, { expectedTotal: 4_500, pricesAt: seen }))).code).toBe('PRICE_CHANGED');
    // Setelah 45 hari, harga lama tidak bisa dihidupkan lagi.
    await server.db.servicePrice.updateMany({ where: { serviceId: s.kiloan, sinceRev: { gt: seen } }, data: { createdAt: new Date(Date.now() - 46 * 86_400_000) } });
    expect((await adminA.post(orders, draftFor(s, { pricesAt: seen }))).code).toBe('SERVICE_NOT_FOUND');
    await owner.put(`/settings/services/${s.kiloan}`, { ...service, priceRegular: 8000 });
  });

  test('layanan yang baru diarsipkan masih bisa dipakai pesanan yang terlanjur dibuat', async () => {
    const seen = (await adminA.get('/me')).body.shop.configRev as number;
    const carpet = { name: 'Karpet', nameEn: '', unit: 'm2', priceRegular: 15000, hoursRegular: 96, priceExpress: null, hoursExpress: null };
    await owner.put(`/settings/services/${s.carpet}`, { ...carpet, active: false });
    const late = draftFor(s, { lines: [{ serviceId: s.carpet, qtyCenti: 200 }], expectedTotal: 30_000 });
    expect((await adminA.post(orders, late)).code).toBe('SERVICE_INACTIVE');
    expect((await adminA.post(orders, { ...late, pricesAt: seen })).body.order.total).toBe(30_000);
    await owner.put(`/settings/services/${s.carpet}`, { ...carpet, active: true });
  });
});

describe('server baru, antrean lama', () => {
  // Bentuk persis yang ditulis aplikasi versi antrean 1. Jangan diubah: HP yang lama offline masih mengirim ini.
  test('isi antrean versi 1 tetap diterima', async () => {
    const meta = { by: s.adminA, at: '2026-12-26T01:00:00.000Z', sentAt: '2026-12-26T01:05:00.000Z', after: null };
    const id = randomUUID();
    const customer = { id: randomUUID(), name: 'Pak Bima (contoh)', phone: '0800-0000-0002' };
    const lines = [{ serviceId: s.kiloan, qtyCenti: 300 }];
    const work = { customer, speed: 'regular', lines, contents: NO_CONTENTS, note: '', expectedTotal: 24_000 };
    const steps: [string, string, object][] = [
      ['POST', orders, { id, ...work, payment: null, meta }],
      ['PUT', `${orders}/${id}`, { eventId: randomUUID(), baseEdit: 1, ...work, note: 'x', meta }],
      ['POST', `${orders}/${id}/stage`, { eventId: randomUUID(), from: 'received', to: 'washing', meta }],
      ['POST', `${orders}/${id}/payments`, { id: randomUUID(), method: 'cash', amount: 24_000, meta }],
      ['POST', `${orders}/${id}/refunds`, { id: randomUUID(), method: 'cash', amount: 4_000, reason: '', meta }],
      ['POST', `${orders}/${id}/contacts`, { eventId: randomUUID(), about: 'nota', meta }],
      ['POST', `${orders}/${id}/drops`, { eventId: randomUUID(), what: 'payment', method: 'qris', amount: 1, meta }],
      ['POST', `${orders}/${id}/cancel`, { eventId: randomUUID(), reason: '', meta }],
      ['POST', `/branches/${s.branchA}/expenses`, { id: randomUUID(), category: 'supplies', method: 'cash', amount: 5_000, note: '', day: null, meta }],
    ];
    for (const [method, url, body] of steps) expect((await adminA.send(method, url, body)).status, url).toBeLessThan(300);
  });
});

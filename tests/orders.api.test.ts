import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { DEMO_QRIS_STATIC } from '../scripts/demo-qris';
import type { ChangesDto, OrderDto, TrackDto } from '../shared/api';
import { dynamicQris } from '../shared/qris';
import type { OrderCreateInput } from '../shared/schemas';
import { seedShop, startServer, type Client, type Seeded, type TestServer } from './harness';

let server: TestServer;
let s: Seeded;
let owner: Client;
let adminA: Client;
let adminB: Client;
let orders: string;
beforeAll(async () => {
  server = await startServer();
  s = await seedShop(server.db);
  owner = await server.signIn(s.owner);
  adminA = await server.signIn(s.adminA);
  adminB = await server.signIn(s.adminB);
  orders = `/branches/${s.branchA}/orders`;
});
afterAll(() => server.close());

const contents = { tops: 0, bottoms: 0, underwear: 0, others: 0, othersNote: '' };
const draft = (over: Partial<OrderCreateInput> = {}): OrderCreateInput => ({
  id: randomUUID(),
  customer: { id: randomUUID(), name: 'Bu Melati (contoh)', phone: '0800-0000-0001' },
  speed: 'regular',
  lines: [{ serviceId: s.kiloan, qtyCenti: 450 }],
  contents,
  note: '',
  expectedTotal: 36_000,
  payment: null,
  ...over,
});
const create = async (over: Partial<OrderCreateInput> = {}, client = adminA): Promise<OrderDto> => {
  const reply = await client.post(orders, draft(over));
  expect(reply.status).toBe(201);
  return reply.body.order;
};
const editOf = (o: OrderDto, over: object = {}) => ({
  eventId: randomUUID(),
  baseVersion: o.version,
  customer: { id: o.customerId },
  speed: o.speed,
  lines: o.lines.map((l) => ({ serviceId: l.serviceId, qtyCenti: l.qtyCenti })),
  contents: o.contents,
  note: o.note,
  expectedTotal: o.total,
  ...over,
});
const stage = (from: string, to: string) => ({ eventId: randomUUID(), from, to });

test('server menghitung total, tenggat, dan sisa; angka browser yang beda ditolak', async () => {
  const order = await create({ lines: [{ serviceId: s.kiloan, qtyCenti: 450 }, { serviceId: s.bedcover, qtyCenti: 200 }], expectedTotal: 96_000 });
  expect(order).toMatchObject({ total: 96_000, paid: 0, stage: 'received' });
  expect(Date.parse(order.dueAt) - Date.parse(order.receivedAt)).toBe(72 * 3_600_000);
  expect(order.events.map((e) => [e.kind, e.by])).toEqual([['created', 'admin.a']]);

  const before = await server.db.order.count();
  expect((await adminA.post(orders, draft({ expectedTotal: 1 }))).code).toBe('PRICE_CHANGED');
  expect((await adminA.post(orders, { ...draft(), total: 1 })).code).toBe('VALIDATION');
  expect((await adminA.post(orders, draft({ lines: [{ serviceId: s.kiloan, qtyCenti: -100 }] }))).code).toBe('VALIDATION');
  expect((await adminA.post(orders, draft({ lines: [{ serviceId: s.bedcover, qtyCenti: 150 }], expectedTotal: 45_000 }))).code).toBe('WHOLE_ITEMS_ONLY');
  expect((await adminA.post(orders, draft({ speed: 'express', lines: [{ serviceId: s.carpet, qtyCenti: 100 }], expectedTotal: 0 }))).code).toBe('EXPRESS_NOT_AVAILABLE');
  expect((await adminA.post(orders, draft({ customer: { id: randomUUID() } }))).code).toBe('CUSTOMER_NOT_FOUND');
  expect(await server.db.order.count()).toBe(before);
});

test('kiriman ulang dengan ID yang sama tidak membuat pesanan, pelanggan, atau pembayaran ganda', async () => {
  const body = draft({ payment: { id: randomUUID(), method: 'cash', amount: null } });
  const count = async () => [await server.db.order.count(), await server.db.customer.count(), await server.db.payment.count()];
  const [o, c, p] = await count();
  const replies = await Promise.all([1, 2, 3, 4].map(() => adminA.post(orders, body)));
  expect(new Set(replies.map((r) => r.body.order?.tagNo)).size).toBe(1);
  expect(replies[0].body.order).toMatchObject({ total: 36_000, paid: 36_000 });
  expect(await count()).toEqual([o + 1, c + 1, p + 1]);
  expect((await adminA.post(orders, { ...body, note: 'isi lain' })).code).toBe('ID_CONFLICT');
});

test('nomor tag unik per cabang walau pesanan masuk bersamaan', async () => {
  const replies = await Promise.all(Array.from({ length: 12 }, () => adminA.post(orders, draft())));
  const tags = replies.map((r) => r.body.order.tagNo as number).sort((a, b) => a - b);
  expect(new Set(tags).size).toBe(12);
  expect(tags[11] - tags[0]).toBe(11);
  const other = await adminB.post(`/branches/${s.branchB}/orders`, draft());
  expect(other.body.order.tagNo).toBe(1);
});

test('perubahan harga tidak menyentuh nota lama, dan edit tetap memakai harga lamanya', async () => {
  const order = await create();
  const service = { name: 'Cuci setrika', nameEn: 'Wash & iron', unit: 'kg', hoursRegular: 48, priceExpress: 13000, hoursExpress: 8, active: true };
  expect((await owner.put(`/settings/services/${s.kiloan}`, { ...service, priceRegular: 9000 })).status).toBe(200);
  expect((await adminA.get(`${orders}/${order.id}`)).body.order.total).toBe(36_000);
  expect((await adminA.post(orders, draft())).code).toBe('PRICE_CHANGED');
  const more = await adminA.put(`${orders}/${order.id}`, editOf(order, { lines: [{ serviceId: s.kiloan, qtyCenti: 500 }], expectedTotal: 40_000 }));
  expect(more.body.order.total).toBe(40_000);
  expect(more.body.order.events.at(-1)).toMatchObject({ kind: 'details_edited', data: { total: [36_000, 40_000] } });
  await owner.put(`/settings/services/${s.kiloan}`, { ...service, priceRegular: 8000 });
});

test('ubah isi cucian tercatat, tidak menggeser tenggat atau harga; versi basi ditolak', async () => {
  const order = await create({ contents: { ...contents, tops: 7, others: 1, othersNote: 'jaket' } });
  const edit = editOf(order, { contents: { ...contents, tops: 8, others: 1, othersNote: 'jaket hitam' } });
  const edited = (await adminA.put(`${orders}/${order.id}`, edit)).body.order as OrderDto;
  expect(edited).toMatchObject({ dueAt: order.dueAt, total: order.total, version: 2 });
  expect(edited.events.at(-1)).toMatchObject({ kind: 'contents_edited', data: { tops: [7, 8], othersNote: ['jaket', 'jaket hitam'] } });
  expect((await adminA.put(`${orders}/${order.id}`, edit)).body.order.events).toHaveLength(2);
  expect((await adminA.put(`${orders}/${order.id}`, editOf(edited))).body.order.version).toBe(2);
  expect((await adminA.put(`${orders}/${order.id}`, editOf(order, { note: 'dari HP lain' }))).code).toBe('STALE');
});

test('pembayaran: DP, pelunasan, kiriman ulang, dan kelebihan bayar', async () => {
  const order = await create({ payment: { id: randomUUID(), method: 'transfer', amount: 10_000 } });
  expect(order.paid).toBe(10_000);
  const url = `${orders}/${order.id}/payments`;
  expect((await adminA.post(url, { id: randomUUID(), method: 'cash', amount: 26_001 })).code).toBe('PAYMENT_TOO_LARGE');
  const rest = { id: randomUUID(), method: 'cash', amount: 26_000 };
  // Kiriman ulang yang berbarengan tetap satu pembayaran.
  const same = await Promise.all([adminA.post(url, rest), adminA.post(url, rest)]);
  expect(same.map((r) => r.status)).toEqual([200, 200]);
  expect(same[0].body.order.payments).toHaveLength(2);
  // Dua kasir melunasi pesanan yang sama: siapa pun yang duluan, hanya satu yang tercatat.
  const other = await create();
  const race = await Promise.all([1, 2].map(() => adminA.post(`${orders}/${other.id}/payments`, { id: randomUUID(), method: 'cash', amount: 36_000 })));
  expect(race.map((r) => r.status).sort()).toEqual([200, 409]);
  expect((await adminA.post(url, { ...rest, amount: 1 })).code).toBe('ID_CONFLICT');
  const after = (await adminA.get(`${orders}/${order.id}`)).body.order as OrderDto;
  expect(after.paid).toBe(36_000);
  expect((await adminA.put(`${orders}/${order.id}`, editOf(after, { lines: [{ serviceId: s.kiloan, qtyCenti: 100 }], expectedTotal: 8000 }))).code).toBe('TOTAL_BELOW_PAID');
  expect((await adminA.post(orders, draft({ payment: { id: randomUUID(), method: 'cash', amount: 36_001 } }))).code).toBe('PAYMENT_TOO_LARGE');
});

test('tahap: dua orang menekan bersamaan hanya maju satu; pesanan yang diambil atau batal terkunci', async () => {
  const order = await create();
  const url = `${orders}/${order.id}`;
  const twice = await Promise.all([adminA.post(`${url}/stage`, stage('received', 'washing')), owner.post(`${url}/stage`, stage('received', 'washing'))]);
  expect(twice.map((r) => r.body.order.stage)).toEqual(['washing', 'washing']);
  expect((await adminA.get(url)).body.order.events).toHaveLength(2);
  expect((await adminA.post(`${url}/stage`, stage('received', 'drying'))).code).toBe('STALE');
  expect((await adminA.post(`${url}/stage`, stage('washing', 'terbang'))).code).toBe('VALIDATION');

  const done = (await adminA.post(`${url}/stage`, stage('washing', 'picked_up'))).body.order as OrderDto;
  expect((await adminA.put(url, editOf(done, { note: 'x' }))).code).toBe('ORDER_CLOSED');
  expect((await adminA.post(`${url}/cancel`, { eventId: randomUUID(), reason: '' })).code).toBe('ORDER_CLOSED');
  expect((await adminA.post(`${url}/payments`, { id: randomUUID(), method: 'cash', amount: 36_000 })).body.order.paid).toBe(36_000);

  const cancelled = await create();
  const cancel = await adminA.post(`${orders}/${cancelled.id}/cancel`, { eventId: randomUUID(), reason: ' salah  input ' });
  expect(cancel.body.order).toMatchObject({ cancelReason: 'salah input', stage: 'received' });
  expect((await adminA.post(`${orders}/${cancelled.id}/stage`, stage('received', 'washing'))).code).toBe('ORDER_CLOSED');
  expect((await adminA.post(`${orders}/${cancelled.id}/payments`, { id: randomUUID(), method: 'cash', amount: 1 })).code).toBe('ORDER_CLOSED');
});

test('Admin cabang lain tidak bisa melihat atau mengubah apa pun di cabang ini', async () => {
  const order = await create();
  const inB = `/branches/${s.branchB}/orders`;
  const attempts = [
    adminB.get(`/branches/${s.branchA}/changes`),
    adminB.get(`${orders}/${order.id}`),
    adminB.post(orders, draft()),
    adminB.post(`${orders}/${order.id}/stage`, stage('received', 'washing')),
    // Lewat cabangnya sendiri tetapi dengan ID pesanan cabang A.
    adminB.get(`${inB}/${order.id}`),
    adminB.put(`${inB}/${order.id}`, editOf(order)),
    adminB.post(`${inB}/${order.id}/stage`, stage('received', 'washing')),
    adminB.post(`${inB}/${order.id}/payments`, { id: randomUUID(), method: 'cash', amount: 1000 }),
    adminB.post(`${inB}/${order.id}/cancel`, { eventId: randomUUID(), reason: '' }),
    adminB.post(`${inB}/${order.id}/refunds`, { id: randomUUID(), method: 'cash', amount: 1000, reason: '' }),
    adminB.post(`${inB}/${order.id}/drops`, { eventId: randomUUID(), what: 'payment', method: 'cash', amount: 1000 }),
    adminB.post(`${inB}/${order.id}/contacts`, { eventId: randomUUID(), about: 'ready' }),
  ];
  for (const reply of await Promise.all(attempts)) expect([reply.status, reply.code]).toEqual([404, 'NOT_FOUND']);
  expect((await adminB.post(inB, draft({ customer: { id: order.customerId } }))).code).toBe('CUSTOMER_NOT_FOUND');
  expect((await adminB.post(inB, draft({ id: order.id }))).code).toBe('ID_CONFLICT');
  const changesB = (await adminB.get(`/branches/${s.branchB}/changes`)).body as ChangesDto;
  expect(changesB.orders.map((o) => o.id)).not.toContain(order.id);
  expect((await owner.get(`/branches/${s.branchB}/changes`)).status).toBe(200);
  // Tidak ada jejak apa pun yang tertinggal di pesanan cabang A.
  expect(await server.db.orderEvent.count({ where: { orderId: order.id } })).toBe(1);
  expect((await adminA.get(`${orders}/${order.id}`)).body.order.stage).toBe('received');
});

test('kursor perubahan hanya mengirim yang baru, tanpa ada yang terlewat', async () => {
  const url = `/branches/${s.branchA}/changes`;
  const first = (await adminA.get(url)).body as ChangesDto;
  expect(((await adminA.get(`${url}?since=${first.rev}`)).body as ChangesDto).orders).toHaveLength(0);
  const made = await Promise.all([create(), create(), create()]);
  await adminA.post(`${orders}/${made[0].id}/stage`, stage('received', 'washing'));
  const next = (await adminA.get(`${url}?since=${first.rev}`)).body as ChangesDto;
  expect(new Set(next.orders.map((o) => o.id))).toEqual(new Set(made.map((o) => o.id)));
  expect(next.customers).toHaveLength(3);
  expect(next.orders.find((o) => o.id === made[0].id)?.stage).toBe('washing');

  // Pesanan lama yang sudah diambil tidak membebani muatan pertama, tetapi tetap bisa dibuka.
  await server.db.order.update({ where: { id: made[1].id }, data: { stage: 'picked_up', stageAt: new Date(Date.now() - 10 * 86_400_000) } });
  expect(((await adminA.get(url)).body as ChangesDto).orders.map((o) => o.id)).not.toContain(made[1].id);
  expect((await adminA.get(`${orders}/${made[1].id}`)).status).toBe(200);
});

test('total piutang mencakup pesanan lama yang tidak ikut dimuat, tanpa pesanan batal', async () => {
  const url = `/branches/${s.branchA}/changes`;
  const first = (await adminA.get(url)).body as ChangesDto;
  const old = await create({ payment: { id: randomUUID(), method: 'cash', amount: 6_000 } });
  await server.db.order.update({ where: { id: old.id }, data: { stage: 'picked_up', stageAt: new Date(Date.now() - 10 * 86_400_000) } });
  const cancelled = await create();
  await adminA.post(`${orders}/${cancelled.id}/cancel`, { eventId: randomUUID(), reason: '' });

  const fresh = (await adminA.get(url)).body as ChangesDto;
  expect(fresh.orders.map((o) => o.id)).not.toContain(old.id);
  expect(fresh.unpaid! - first.unpaid!).toBe(30_000);
  // Tidak ada perubahan = tidak perlu dihitung ulang.
  expect(((await adminA.get(`${url}?since=${fresh.rev}`)).body as ChangesDto).unpaid).toBeNull();
});

test('cara bayar tidak melunasi pesanan; tautan bayar memakai sisa terkini tanpa mengubah tautan lacak biasa', async () => {
  const shop = await server.db.shop.findFirstOrThrow();
  await server.db.shop.update({ where: { id: shop.id }, data: { qrisStatic: DEMO_QRIS_STATIC } });
  const guest = server.client();
  const qrisOf = async (order: OrderDto, paymentLink = false) => {
    const reply = await guest.post<TrackDto>('/public/track', { token: order.track, ...(paymentLink ? { paymentLink } : {}) });
    expect(reply.status).toBe(200);
    return reply.body.order?.qrisPay ?? '';
  };
  try {
    const now = await create({ intent: { method: 'qris', when: 'now' } });
    const later = await create({ intent: { method: 'qris', when: 'later' } });
    const cash = await create({ intent: { method: 'cash' } });
    const balance = await create({ intent: { method: 'balance' } });
    const old = await create();
    for (const order of [now, later, cash, balance, old]) expect(order.paid).toBe(0);
    expect(now).toMatchObject({ payMethod: 'qris', qrisWhen: 'now', payments: [] });
    expect(later).toMatchObject({ payMethod: 'qris', qrisWhen: 'later' });
    expect(cash).toMatchObject({ payMethod: 'cash', qrisWhen: null });
    expect(balance).toMatchObject({ payMethod: 'balance', qrisWhen: null });
    expect(old).toMatchObject({ payMethod: null, qrisWhen: null });

    const bill = dynamicQris(DEMO_QRIS_STATIC, 36_000);
    expect(await qrisOf(now)).toBe('');
    expect(await qrisOf(cash)).toBe('');
    expect(await qrisOf(balance)).toBe('');
    expect(await qrisOf(later)).toBe(bill);
    expect(await qrisOf(old)).toBe(bill);
    // Lewat nota wa.me, tautan bayar juga harus berfungsi bila pilihan awalnya tunai.
    expect(await qrisOf(cash, true)).toBe(bill);

    expect((await adminA.post(orders, draft({ intent: { method: 'qris' } }))).code).toBe('VALIDATION');
    expect((await adminA.post(orders, draft({ intent: { method: 'cash', when: 'later' } }))).code).toBe('VALIDATION');
    expect((await adminA.post(orders, draft({ intent: { method: 'balance', when: 'now' } }))).code).toBe('VALIDATION');
    expect((await adminA.post(orders, { ...draft(), intent: { method: 'transfer' } })).code).toBe('VALIDATION');

    const recorded = await create({ intent: { method: 'qris', when: 'later' }, payment: { id: randomUUID(), method: 'cash', amount: null } });
    expect(recorded).toMatchObject({ paid: 36_000, payMethod: 'qris', qrisWhen: 'later' });
    expect(await qrisOf(recorded)).toBe('');
    expect(await qrisOf(recorded, true)).toBe('');
  } finally {
    await server.db.shop.update({ where: { id: shop.id }, data: { qrisStatic: '' } });
  }
});

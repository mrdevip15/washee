/** Saldo, poin, dan paket: tidak bisa minus, tidak bisa terpakai dua kali, dan kembali dengan benar. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import type { CustomerDetailDto, OrderDto, OrderResultDto, ReportDto } from '../shared/api';
import type { OrderCreateInput } from '../shared/schemas';
import { draftFor, editOf, metaOf, stageBody } from './fixtures';
import { seedShop, startServer, type Client, type Reply, type Seeded, type TestServer } from './harness';

let server: TestServer;
let s: Seeded;
let owner: Client;
let kasir: Client;
let adminB: Client;
let base: string;
let rini: { id: string; name: string; phone: string };
let plan: string;
beforeAll(async () => {
  server = await startServer();
});
afterAll(() => server.close());
beforeEach(async () => {
  await server.reset();
  s = await seedShop(server.db);
  owner = await server.signIn(s.owner);
  kasir = await server.signIn(s.adminA);
  adminB = await server.signIn(s.adminB);
  base = `/branches/${s.branchA}`;
  rini = { id: randomUUID(), name: 'Bu Rini (contoh)', phone: '0800-0000-0001' };
  plan = randomUUID();
  await owner.post('/settings/plans', { id: plan, serviceId: s.kiloan, name: 'Paket 10 kg', nameEn: '10 kg package', qtyCenti: 1000, price: 70_000, validDays: 30 });
});

const order = async (over: Partial<OrderCreateInput> = {}): Promise<OrderDto> => {
  const reply = await kasir.post<OrderResultDto>(`${base}/orders`, draftFor(s, { customer: rini, ...over }));
  expect([reply.status, reply.code]).toEqual([201, undefined]);
  return reply.body.order;
};
const card = async () => (await kasir.get<CustomerDetailDto>(`${base}/customers/${rini.id}`)).body;
const wallet = async () => {
  const { balance, points, packages } = (await card()).customer;
  return { balance, points, kg: packages.reduce((sum, p) => sum + p.leftCenti, 0) };
};
const about = (action: string, body: object, client = kasir) => client.post<CustomerDetailDto>(`${base}/customers/${rini.id}/${action}`, body);
const topUp = (amount: number, over: object = {}) => about('topups', { id: randomUUID(), method: 'cash', amount, ...over });
const pay = (orderId: string, amount: number, over: object = {}, client = kasir) => client.post<OrderResultDto>(`${base}/orders/${orderId}/payments`, { id: randomUUID(), method: 'balance', customerId: rini.id, amount, ...over });
const act = (orderId: string, action: string, body: object) => kasir.post<OrderResultDto>(`${base}/orders/${orderId}/${action}`, body);
const buy = (over: object = {}) => about('packages', { id: randomUUID(), planId: plan, method: 'cash', expectedPrice: 70_000, ...over });
const codes = (replies: Reply[]) => replies.map((r) => r.code ?? 'ok').sort();
/** Saldo, poin, dan kg selalu sama dengan jumlah bukunya. */
const booksMatch = async () => {
  for (const c of await server.db.customer.findMany({ include: { wallet: true, packages: true } })) {
    const sum = (key: 'balance' | 'points' | 'pointHold' | 'qtyCenti') => c.wallet.reduce((total, w) => total + w[key], 0);
    expect(c.pointHold).toBe(sum('pointHold'));
    expect([c.name, c.balance, c.points, c.packages.reduce((total, p) => total + p.leftCenti, 0)]).toEqual([c.name, sum('balance'), sum('points'), sum('qtyCenti')]);
  }
};

test('isi saldo dan tarik saldo tercatat sekali walau dikirim berulang', async () => {
  await order();
  const body = { id: randomUUID(), method: 'transfer', amount: 100_000 };
  await Promise.all([1, 2, 3].map(() => about('topups', body)));
  expect(await wallet()).toMatchObject({ balance: 100_000 });
  expect((await about('topups', { ...body, amount: 200_000 })).code).toBe('ID_CONFLICT');

  expect((await about('withdrawals', { id: randomUUID(), method: 'cash', amount: 100_001, reason: '' })).code).toBe('BALANCE_TOO_LOW');
  const out = await Promise.all([1, 2].map(() => about('withdrawals', { id: randomUUID(), method: 'cash', amount: 60_000, reason: 'pindah kota' })));
  expect(codes(out)).toEqual(['BALANCE_TOO_LOW', 'ok']);
  const detail = await card();
  expect(detail.customer.balance).toBe(40_000);
  expect(detail.wallet.map((w) => [w.kind, w.balance, w.cash, w.method])).toEqual([['withdraw', -60_000, -60_000, 'cash'], ['topup', 100_000, 100_000, 'transfer']]);
  await booksMatch();
});

test('dua HP memakai saldo yang sama bersamaan: hanya satu yang berhasil', async () => {
  const [a, b] = [await order(), await order()];
  await topUp(40_000);
  const other = await server.signIn(s.owner);
  const replies = await Promise.all([pay(a.id, 36_000), pay(b.id, 36_000, {}, other)]);
  expect(codes(replies)).toEqual(['BALANCE_TOO_LOW', 'ok']);
  expect(await wallet()).toMatchObject({ balance: 4_000 });
  await booksMatch();
});

test('pembayaran saldo yang dikirim ulang, termasuk dari antrean offline, hanya memotong sekali', async () => {
  await order();
  await topUp(100_000);
  const draft = draftFor(s, { customer: { id: rini.id }, payment: { id: randomUUID(), method: 'balance', amount: null }, meta: metaOf(s.adminA, 90) });
  const replies = await Promise.all([1, 2, 3].map(() => kasir.post<OrderResultDto>(`${base}/orders`, { ...draft, meta: metaOf(s.adminA, 90) })));
  expect(replies.map((r) => r.status)).toEqual([201, 201, 201]);
  expect(replies[0].body.order).toMatchObject({ paid: 36_000, paidByBalance: 36_000 });
  expect(await wallet()).toMatchObject({ balance: 64_000 });

  const second = await order();
  const body = { id: randomUUID(), method: 'balance', customerId: rini.id, amount: 10_000, meta: metaOf(s.adminA, 30) };
  await pay(second.id, 0, body);
  await pay(second.id, 0, body);
  expect(await wallet()).toMatchObject({ balance: 54_000 });
  // Kelonggaran untuk uang tunai yang sudah telanjur diterima tidak berlaku untuk saldo.
  expect((await pay(second.id, 40_000, { allowExcess: true })).code).toBe('PAYMENT_TOO_LARGE');
  await booksMatch();
});

test('pesanan yang gagal tidak meninggalkan potongan saldo atau paket', async () => {
  await order();
  await topUp(10_000);
  await buy();
  const failed = await kasir.post(`${base}/orders`, draftFor(s, { customer: { id: rini.id }, lines: [{ serviceId: s.kiloan, qtyCenti: 450 }, { serviceId: s.bedcover, qtyCenti: 100 }], cover: [{ serviceId: s.kiloan, qtyCenti: 450 }], expectedTotal: 30_000, payment: { id: randomUUID(), method: 'balance', amount: null } }));
  expect(failed.code).toBe('BALANCE_TOO_LOW');
  expect(await wallet()).toEqual({ balance: 10_000, points: 0, kg: 1000 });
  expect(await server.db.order.count()).toBe(1);
});

test('batal mengembalikan bagian saldo dan kg paket; uang tunainya tetap harus dikembalikan', async () => {
  await order();
  await topUp(20_000);
  await buy();
  const o = await order({ lines: [{ serviceId: s.kiloan, qtyCenti: 450 }, { serviceId: s.bedcover, qtyCenti: 100 }], cover: [{ serviceId: s.kiloan, qtyCenti: 450 }], expectedTotal: 30_000, payment: { id: randomUUID(), method: 'balance', amount: 20_000 } });
  expect(o).toMatchObject({ subtotal: 66_000, covered: 36_000, total: 30_000, cover: [{ serviceId: s.kiloan, qtyCenti: 450 }] });
  await pay(o.id, 5_000, { method: 'cash' });
  expect(await wallet()).toEqual({ balance: 0, points: 0, kg: 550 });

  const eventId = randomUUID();
  await Promise.all([1, 2].map(() => act(o.id, 'cancel', { eventId, reason: 'salah catat' })));
  const cancelled = (await kasir.get<OrderResultDto>(`${base}/orders/${o.id}`)).body.order;
  expect(cancelled).toMatchObject({ paid: 5_000, refunded: 20_000, paidByBalance: 0, cover: [] });
  expect(cancelled.events.map((e) => e.kind)).toEqual(['created', 'paid', 'paid', 'cancelled', 'refunded']);
  expect(await wallet()).toEqual({ balance: 20_000, points: 0, kg: 1000 });
  expect((await pay(o.id, 1_000)).code).toBe('ORDER_CLOSED');
  await booksMatch();
});

test('pengembalian bisa masuk ke saldo, juga untuk pesanan yang dibayar tunai', async () => {
  const o = await order({ payment: { id: randomUUID(), method: 'cash', amount: null } });
  const body = { id: randomUUID(), method: 'balance', customerId: rini.id, amount: 6_000, reason: 'kurang bersih' };
  await Promise.all([1, 2].map(() => act(o.id, 'refunds', body)));
  expect(await wallet()).toMatchObject({ balance: 6_000 });
  expect((await act(o.id, 'refunds', { id: randomUUID(), method: 'balance', customerId: rini.id, amount: 30_001, reason: '' })).code).toBe('REFUND_TOO_LARGE');
  await booksMatch();
});

test('poin mengikuti uang yang dibayar untuk cucian yang sudah diambil, dan ditarik lagi bila uangnya kembali', async () => {
  await owner.put('/settings/rules', { pointsEvery: 10_000, pointValue: 500, redeemMin: 3, bookingOpen: false, bookingPublic: false, tripFee: 0 });
  const o = await order({ payment: { id: randomUUID(), method: 'cash', amount: 25_000 } });
  expect(await wallet()).toMatchObject({ points: 0 });
  const done = stageBody('received', 'picked_up');
  await Promise.all([1, 2].map(() => act(o.id, 'stage', done)));
  expect(await wallet()).toMatchObject({ points: 2 });
  await pay(o.id, 11_000, { method: 'qris' });
  expect(await wallet()).toMatchObject({ points: 3 });

  // Aturan baru tidak mengubah hitungan pesanan lama.
  await owner.put('/settings/rules', { pointsEvery: 1_000, pointValue: 500, redeemMin: 3, bookingOpen: false, bookingPublic: false, tripFee: 0 });
  await act(o.id, 'refunds', { id: randomUUID(), method: 'cash', amount: 7_000, reason: '' });
  expect(await wallet()).toMatchObject({ points: 2 });
  await act(o.id, 'stage', stageBody('picked_up', 'ready'));
  expect(await wallet()).toMatchObject({ points: 0 });
  await act(o.id, 'stage', stageBody('ready', 'picked_up'));
  expect(await wallet()).toMatchObject({ points: 2 });
  await booksMatch();
});

test('poin ditukar menjadi saldo sekali saja, dan penarikan setelahnya tidak membuatnya minus', async () => {
  const rules = { pointsEvery: 1_000, pointValue: 100, redeemMin: 10, bookingOpen: false, bookingPublic: false, tripFee: 0 };
  await owner.put('/settings/rules', rules);
  const o = await order({ payment: { id: randomUUID(), method: 'cash', amount: null } });
  await act(o.id, 'stage', stageBody('received', 'picked_up'));
  expect(await wallet()).toMatchObject({ points: 36 });
  const redeem = (points: number, over: object = {}) => about('redeem', { id: randomUUID(), points, expectedAmount: points * 100, ...over });
  expect((await redeem(5)).code).toBe('POINTS_TOO_LOW');
  expect((await redeem(37)).code).toBe('POINTS_TOO_LOW');
  expect((await redeem(30, { expectedAmount: 1 })).code).toBe('PRICE_CHANGED');
  expect(codes(await Promise.all([redeem(30), redeem(30)]))).toEqual(['POINTS_TOO_LOW', 'ok']);
  const id = randomUUID();
  expect(await wallet()).toEqual({ balance: 3_000, points: 6, kg: 0 });

  await act(o.id, 'refunds', { id, method: 'cash', amount: 36_000, reason: '' });
  expect(await wallet()).toEqual({ balance: 3_000, points: 0, kg: 0 });
  await owner.put('/settings/rules', { ...rules, pointsEvery: null });
  expect((await redeem(10)).code).toBe('POINTS_OFF');
  await booksMatch();
});

test('poin yang sudah ditukar sebelum refund diperhitungkan sekali saat poin berikutnya masuk', async () => {
  await owner.put('/settings/rules', { pointsEvery: 1_000, pointValue: 100, redeemMin: 10, bookingOpen: false, bookingPublic: false, tripFee: 0 });
  const paid = () => order({ payment: { id: randomUUID(), method: 'cash', amount: null } });
  const a = await paid();
  await act(a.id, 'stage', stageBody('received', 'picked_up'));
  await about('redeem', { id: randomUUID(), points: 30, expectedAmount: 3_000 });
  const refund = { id: randomUUID(), method: 'cash', amount: 36_000, reason: '' };
  await act(a.id, 'refunds', refund);
  await act(a.id, 'refunds', refund);
  expect(await wallet()).toMatchObject({ points: 0, balance: 3_000 });
  expect((await card()).customer).toMatchObject({ pointHold: 30 });
  expect((await card()).wallet).toContainEqual(expect.objectContaining({ orderId: a.id, pointHold: 30 }));
  const b = await paid();
  await act(b.id, 'stage', stageBody('received', 'picked_up'));
  expect(await wallet()).toMatchObject({ points: 6, balance: 3_000 });
  await pay(a.id, 36_000, { method: 'cash' });
  expect(await wallet()).toMatchObject({ points: 42 });
  await booksMatch();
});

test('paket: dua HP memakai kg terakhir bersamaan, hanya satu yang berhasil', async () => {
  await order();
  const purchase = { id: randomUUID() };
  await Promise.all([1, 2].map(() => buy(purchase)));
  expect(await wallet()).toMatchObject({ kg: 1000 });
  expect((await buy({ expectedPrice: 1 })).code).toBe('PRICE_CHANGED');

  const use = (qtyCenti: number) => kasir.post<OrderResultDto>(`${base}/orders`, draftFor(s, { customer: { id: rini.id }, lines: [{ serviceId: s.kiloan, qtyCenti }], cover: [{ serviceId: s.kiloan, qtyCenti }], expectedTotal: 0 }));
  expect(codes(await Promise.all([use(600), use(600)]))).toEqual(['PACKAGE_TOO_LOW', 'ok']);
  expect(await wallet()).toMatchObject({ kg: 400 });
  await booksMatch();
});

test('kg paket hanya untuk kiloan reguler milik pelanggannya, dan tidak lebih dari beratnya', async () => {
  await order();
  await buy();
  const attempt = async (over: Partial<OrderCreateInput>) => (await kasir.post(`${base}/orders`, draftFor(s, { customer: { id: rini.id }, cover: [{ serviceId: s.kiloan, qtyCenti: 450 }], expectedTotal: 0, ...over }))).code;
  expect(await attempt({ cover: [{ serviceId: s.kiloan, qtyCenti: 451 }] })).toBe('VALIDATION');
  expect(await attempt({ speed: 'express' })).toBe('VALIDATION');
  expect(await attempt({ lines: [{ serviceId: s.bedcover, qtyCenti: 100 }], cover: [{ serviceId: s.bedcover, qtyCenti: 100 }] })).toBe('VALIDATION');
  expect(await attempt({ customer: { id: randomUUID(), name: 'Orang lain (contoh)', phone: '0800-0000-0002' } })).toBe('PACKAGE_TOO_LOW');
  expect(await attempt({ expectedTotal: 36_000 })).toBe('PRICE_CHANGED');
});

test('mengubah pesanan menyamakan kg paketnya; ganti pelanggan mengembalikannya ke pemiliknya', async () => {
  await order();
  await buy();
  await topUp(50_000);
  let o = await order({ cover: [{ serviceId: s.kiloan, qtyCenti: 450 }], expectedTotal: 0 });
  const edit = async (over: object) => {
    const reply = await kasir.put<OrderResultDto>(`${base}/orders/${o.id}`, editOf(o, over));
    if (reply.status === 200) o = reply.body.order;
    return reply.code ?? 'ok';
  };
  // Aplikasi lama tidak mengirim `cover`: yang sudah dipakai tetap dipakai, sebanyak yang masih muat.
  expect(await edit({ lines: [{ serviceId: s.kiloan, qtyCenti: 300 }], expectedTotal: 0 })).toBe('ok');
  expect(await wallet()).toMatchObject({ kg: 700 });
  expect(await edit({ lines: [{ serviceId: s.kiloan, qtyCenti: 1200 }], cover: [{ serviceId: s.kiloan, qtyCenti: 1000 }], expectedTotal: 16_000 })).toBe('ok');
  expect(await wallet()).toMatchObject({ kg: 0 });
  expect(o).toMatchObject({ subtotal: 96_000, covered: 80_000, total: 16_000 });
  expect(await edit({ speed: 'express', expectedTotal: 156_000 })).toBe('ok');
  expect(await wallet()).toMatchObject({ kg: 1000 });
  expect(await edit({ speed: 'regular', cover: [{ serviceId: s.kiloan, qtyCenti: 1000 }], expectedTotal: 16_000 })).toBe('ok');

  await pay(o.id, 16_000);
  const tari = { id: randomUUID(), name: 'Bu Tari (contoh)', phone: '0800-0000-0003' };
  expect(await edit({ customer: tari, expectedTotal: 96_000 })).toBe('ORDER_HAS_BALANCE');
  await act(o.id, 'refunds', { id: randomUUID(), method: 'balance', customerId: rini.id, amount: 16_000, reason: '' });
  expect(await edit({ customer: tari, expectedTotal: 96_000 })).toBe('ok');
  expect(await wallet()).toEqual({ balance: 50_000, points: 0, kg: 1000 });
  await booksMatch();
});

test('paket yang ditutup atau kedaluwarsa tidak bisa dipakai; kg dari pesanan batal diberi masa tambahan', async () => {
  await order();
  const packageId = randomUUID();
  await buy({ id: packageId });
  const cover = [{ serviceId: s.kiloan, qtyCenti: 450 }];
  const o = await order({ cover, expectedTotal: 0 });
  const close = (over: object = {}) => about(`packages/${packageId}/close`, { id: randomUUID(), method: 'cash', amount: 30_000, reason: '', ...over });
  expect((await close()).code).toBe('PACKAGE_IN_USE');

  await server.db.customerPackage.update({ where: { id: packageId }, data: { expiresAt: new Date(Date.now() - 1000) } });
  expect((await kasir.post(`${base}/orders`, draftFor(s, { customer: { id: rini.id }, cover, expectedTotal: 0 }))).code).toBe('PACKAGE_TOO_LOW');
  await act(o.id, 'cancel', { eventId: randomUUID(), reason: '' });
  expect((await kasir.post(`${base}/orders`, draftFor(s, { customer: { id: rini.id }, cover, expectedTotal: 0 }))).status).toBe(201);
  await server.db.order.updateMany({ data: { stage: 'picked_up' } });

  expect((await close({ amount: 70_001 })).code).toBe('REFUND_TOO_LARGE');
  expect((await close()).status).toBe(200);
  expect((await close()).code).toBe('PACKAGE_CLOSED');
  expect(await wallet()).toMatchObject({ kg: 0 });
  await booksMatch();
});

test('laporan: isi saldo dan jual paket dihitung masuk sekali, bukan lagi saat saldonya dipakai', async () => {
  await owner.put('/settings/rules', { pointsEvery: 1_000, pointValue: 100, redeemMin: 1, bookingOpen: false, bookingPublic: false, tripFee: 0 });
  await order();
  await topUp(100_000, { method: 'qris' });
  await buy();
  const o = await order();
  await pay(o.id, 36_000);
  await act(o.id, 'stage', stageBody('received', 'picked_up'));
  await about('redeem', { id: randomUUID(), points: 10, expectedAmount: 1_000 });
  await about('withdrawals', { id: randomUUID(), method: 'cash', amount: 5_000, reason: '' });
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
  const report = (await owner.get<ReportDto>(`${base}/reports?from=${day}&to=${day}`)).body;
  expect(report).toMatchObject({
    totals: { orders: 2, revenue: 72_000 + 70_000, paidIn: 170_000, refunded: 5_000 },
    methods: { cash: { paidIn: 70_000, refunded: 5_000 }, qris: { paidIn: 100_000 } },
    topups: 100_000,
    packages: 70_000,
    redeemed: 1_000,
    held: 60_000,
    owed: 36_000,
  });
});

test('saldo pelanggan cabang lain tidak bisa disentuh, dan kasir tidak bisa mengatur paket atau aturan poin', async () => {
  await order();
  await topUp(50_000);
  const inB = `/branches/${s.branchB}`;
  for (const [action, body] of [
    ['topups', { id: randomUUID(), method: 'cash', amount: 1 }],
    ['withdrawals', { id: randomUUID(), method: 'cash', amount: 1, reason: '' }],
    ['access-link', {}],
    ['access/close', {}],
  ] as const) {
    expect([action, (await adminB.post(`${inB}/customers/${rini.id}/${action}`, body)).code]).toEqual([action, action.startsWith('access') ? 'NOT_FOUND' : 'CUSTOMER_NOT_FOUND']);
  }
  const [theirs] = [draftFor(s, { customer: { id: rini.id }, payment: { id: randomUUID(), method: 'balance', amount: null } })];
  expect((await adminB.post(`${inB}/orders`, theirs)).code).toBe('CUSTOMER_NOT_FOUND');
  for (const url of ['/settings/plans', '/settings/promos']) expect((await kasir.post(url, {})).code).toBe('FORBIDDEN');
  expect((await kasir.put('/settings/rules', {})).code).toBe('FORBIDDEN');
  expect(await wallet()).toMatchObject({ balance: 50_000 });
});

/** Kode promo: kuotanya tidak bisa terlewati, dan pesanan batal mengembalikan jatahnya. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import type { OrderDto, OrderResultDto, PromoRowDto } from '../shared/api';
import type { OrderCreateInput, PromoInput } from '../shared/schemas';
import { draftFor, editOf, metaOf } from './fixtures';
import { seedShop, startServer, type Client, type Seeded, type TestServer } from './harness';

let server: TestServer;
let s: Seeded;
let owner: Client;
let kasir: Client;
let adminB: Client;
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
const shift = (days: number) => new Date(Date.parse(today()) + days * 86_400_000).toISOString().slice(0, 10);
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
});

const promo = (over: Partial<PromoInput> = {}): PromoInput => ({ id: randomUUID(), code: 'HEMAT10', title: 'Hemat', titleEn: '', kind: 'percent', value: 10, maxDiscount: null, minSpend: 0, startsOn: shift(-1), endsOn: null, quota: null, perCustomer: null, listed: true, ...over });
const make = async (over: Partial<PromoInput> = {}) => {
  const input = promo(over);
  expect((await owner.post('/settings/promos', input)).status).toBe(201);
  return input;
};
const person = (n: number) => ({ id: randomUUID(), name: `Pelanggan ${n} (contoh)`, phone: `0800-0000-00${String(n).padStart(2, '0')}` });
const send = (over: Partial<OrderCreateInput> = {}, client = kasir, branch = s.branchA) => client.post<OrderResultDto>(`/branches/${branch}/orders`, draftFor(s, { customer: person(1), promoCode: 'HEMAT10', expectedTotal: 32_400, ...over }));
const listed = async () => (await owner.get<PromoRowDto[]>('/settings/promos')).body;

test('potongan persen, batas potongan, dan potongan rupiah dihitung server', async () => {
  await make();
  await make({ code: 'MAKS2RB', maxDiscount: 2_000, value: 50 });
  await make({ code: 'POTONG50', kind: 'amount', value: 50_000 });
  expect((await send({ promoCode: ' hemat10 ' })).body.order).toMatchObject({ subtotal: 36_000, discount: 3_600, total: 32_400, promoCode: 'HEMAT10' });
  expect((await send({ promoCode: 'MAKS2RB', expectedTotal: 34_000 })).body.order).toMatchObject({ discount: 2_000 });
  expect((await send({ promoCode: 'POTONG50', expectedTotal: 0 })).body.order).toMatchObject({ discount: 36_000, total: 0 });
  expect((await send({ expectedTotal: 36_000 })).code).toBe('PRICE_CHANGED');
  expect((await listed()).find((p) => p.code === 'HEMAT10')).toMatchObject({ used: 1, given: 3_600 });
});

test('kode yang salah, belum mulai, sudah berakhir, dimatikan, atau di bawah minimum ditolak', async () => {
  await make({ code: 'NANTI', startsOn: shift(1) });
  await make({ code: 'LEWAT', startsOn: shift(-5), endsOn: shift(-1) });
  await make({ code: 'MIN50', minSpend: 50_000 });
  const off = await make({ code: 'MATI1' });
  const { id: _, code: __, ...fields } = off;
  await owner.put(`/settings/promos/${off.id}`, { ...fields, active: false });
  const codeFor = async (promoCode: string) => (await send({ promoCode })).code;
  expect(await codeFor('TIDAKADA')).toBe('PROMO_NOT_FOUND');
  for (const code of ['NANTI', 'LEWAT', 'MATI1']) expect([code, await codeFor(code)]).toEqual([code, 'PROMO_NOT_ACTIVE']);
  expect(await codeFor('MIN50')).toBe('PROMO_MIN_SPEND');
  // Pesanan yang dibuat offline kemarin memakai aturan kemarin.
  const late = await send({ promoCode: 'LEWAT', meta: metaOf(s.adminA, 24 * 60) });
  expect(late.body.order).toMatchObject({ discount: 3_600 });
});

test('kuota terakhir diperebutkan dua cabang bersamaan: hanya satu yang dapat', async () => {
  await make({ quota: 1 });
  const replies = await Promise.all([send({ customer: person(1) }), send({ customer: person(2) }, adminB, s.branchB), send({ customer: person(3) })]);
  expect(replies.map((r) => r.code ?? 'ok').sort()).toEqual(['PROMO_USED_UP', 'PROMO_USED_UP', 'ok']);
  expect((await listed())[0]).toMatchObject({ used: 1 });
});

test('jatah per orang mengikuti nomor HP, bukan nama yang diketik; kiriman ulang tidak memakan jatah', async () => {
  await make({ perCustomer: 1 });
  const first = draftFor(s, { customer: person(1), promoCode: 'HEMAT10', expectedTotal: 32_400 });
  const url = `/branches/${s.branchA}/orders`;
  const replies = await Promise.all([1, 2, 3].map(() => kasir.post<OrderResultDto>(url, first)));
  expect(new Set(replies.map((r) => r.body.order.id)).size).toBe(1);
  expect((await send({ customer: { ...person(1), name: 'Nama baru', phone: '+62 800 0000 0001' } })).code).toBe('PROMO_LIMIT');
  expect((await send({ customer: person(2) })).status).toBe(201);
});

test('batal mengembalikan jatah, dan pesanan yang diubah tetap memegang promonya', async () => {
  const input = await make({ quota: 1, minSpend: 20_000 });
  let o: OrderDto = (await send()).body.order;
  const edit = async (over: object) => {
    const reply = await kasir.put<OrderResultDto>(`/branches/${s.branchA}/orders/${o.id}`, editOf(o, over));
    if (reply.status === 200) o = reply.body.order;
    return reply.code ?? 'ok';
  };
  // Sudah berakhir pun, yang sudah dijanjikan tetap berlaku.
  const { id, code: _, ...fields } = input;
  await owner.put(`/settings/promos/${id}`, { ...fields, endsOn: shift(-1), active: false });
  expect(await edit({ lines: [{ serviceId: s.kiloan, qtyCenti: 500 }], expectedTotal: 36_000 })).toBe('ok');
  expect(o).toMatchObject({ discount: 4_000, promoCode: 'HEMAT10' });
  expect(await edit({ lines: [{ serviceId: s.kiloan, qtyCenti: 100 }], expectedTotal: 7_200 })).toBe('PROMO_MIN_SPEND');
  expect(await edit({ promoCode: null, expectedTotal: 40_000 })).toBe('ok');
  expect(o).toMatchObject({ discount: 0, promoCode: null });
  expect(await edit({ promoCode: 'HEMAT10', expectedTotal: 36_000 })).toBe('PROMO_NOT_ACTIVE');

  await owner.put(`/settings/promos/${id}`, { ...fields, active: true });
  expect(await edit({ promoCode: 'HEMAT10', expectedTotal: 36_000 })).toBe('ok');
  expect((await send({ customer: person(2) })).code).toBe('PROMO_USED_UP');
  await kasir.post(`/branches/${s.branchA}/orders/${o.id}/cancel`, { eventId: randomUUID(), reason: '' });
  expect((await send({ customer: person(2) })).status).toBe(201);
});

test('hanya Owner yang mengatur promo; kode kembar dan nilai yang sudah dipakai tidak bisa diubah', async () => {
  const input = await make();
  expect((await kasir.get('/settings/promos')).code).toBe('FORBIDDEN');
  expect((await owner.post('/settings/promos', promo())).code).toBe('PROMO_CODE_TAKEN');
  expect((await owner.post('/settings/promos', input)).status).toBe(201);
  expect(await server.db.promo.count()).toBe(1);
  for (const bad of [{ value: 101 }, { value: 0 }, { startsOn: shift(2), endsOn: shift(1) }, { code: 'a b' }, { code: 'X' }]) expect((await owner.post('/settings/promos', promo({ code: 'LAIN1', ...bad }))).code).toBe('VALIDATION');
  await send();
  const { id, code: _, ...fields } = input;
  expect((await owner.put(`/settings/promos/${id}`, { ...fields, value: 20, active: true })).code).toBe('PROMO_LOCKED');
  expect((await owner.put(`/settings/promos/${id}`, { ...fields, title: 'Judul baru', quota: 5, active: true })).status).toBe(200);
  // Perangkat kasir memuat ulang daftar promonya.
  const { shop, promos } = (await kasir.get('/me')).body;
  expect(shop.configRev).toBeGreaterThan(1);
  expect(promos).toMatchObject([{ code: 'HEMAT10', title: 'Judul baru', quota: 5 }]);
});

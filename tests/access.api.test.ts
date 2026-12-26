/** Akun pelanggan dan link lacak: tidak bisa ditebak, sekali pakai, bisa dicabut, dan hanya membuka data sendiri. */
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import type { AccessLinkDto, CustomerDetailDto, MyDto, MyEntryDto, OrderDto, OrderResultDto, TrackDto } from '../shared/api';
import { draftFor, editOf, stageBody } from './fixtures';
import { PIN, seedShop, startServer, type Client, type Seeded, type TestServer } from './harness';

let server: TestServer;
let s: Seeded;
let owner: Client;
let kasir: Client;
let base: string;
const rini = { id: '', name: 'Bu Rini (contoh)', phone: '0812-0000-0001' };
const tari = { id: '', name: 'Bu Tari (contoh)', phone: '0812-0000-0002' };
const HOUR = 3_600_000;
beforeAll(async () => {
  server = await startServer();
});
afterAll(() => server.close());
beforeEach(async () => {
  await server.reset();
  s = await seedShop(server.db);
  owner = await server.signIn(s.owner);
  kasir = await server.signIn(s.adminA);
  base = `/branches/${s.branchA}`;
  for (const person of [rini, tari]) person.id = randomUUID();
});

const order = async (customer: { id: string } = rini, over: object = {}): Promise<OrderDto> => (await kasir.post<OrderResultDto>(`${base}/orders`, draftFor(s, { customer, ...over }))).body.order;
const invite = (customer: { id: string } = rini) => kasir.post<AccessLinkDto>(`${base}/customers/${customer.id}/access-link`, {});
const activate = async (customer: { id: string } = rini, pin = PIN.other): Promise<Client> => {
  const { token } = (await invite(customer)).body;
  const phone = server.client();
  expect((await phone.post('/activation', { token, pin })).code).toBe(undefined);
  return phone;
};
const track = (token: string, ip?: string) => server.client(ip).post<TrackDto>('/public/track', { token });
const shift = (minutes: number) => new Date(Date.now() + minutes * 60_000);

test('link aktivasi: sekali pakai, tidak disimpan apa adanya, dan membuka akun pemilik nomornya saja', async () => {
  const o = await order();
  await order(tari);
  const { body } = await invite();
  expect(body.token).toMatch(/^[\w-]{22}$/);
  expect(Date.parse(body.expiresAt) - Date.now()).toBeGreaterThan(71 * HOUR);
  expect(body.detail.access).toMatchObject({ state: 'none', invitedUntil: body.expiresAt });
  expect(JSON.stringify(await server.db.accessLink.findMany())).not.toContain(body.token);

  const phone = server.client();
  expect((await phone.post('/activation/check', { token: body.token })).body).toEqual({ shopName: 'Laundry Tes', name: rini.name, renewing: false });
  expect((await phone.post('/activation', { token: body.token, pin: '123456' })).code).toBe('WEAK_PIN');
  const [first, second] = await Promise.all([phone.post<MyDto>('/activation', { token: body.token, pin: PIN.other }), server.client().post('/activation', { token: body.token, pin: '864209' })]);
  expect([first.code, second.code].sort()).toEqual(['LINK_INVALID', undefined].sort());
  expect((await phone.post('/activation/check', { token: body.token })).code).toBe('LINK_INVALID');

  await server.db.throttle.deleteMany();
  const pin = first.status === 200 ? PIN.other : '864209';
  for (const written of ['0812 0000 0001', '+62812-0000-0001', '6281200000001']) {
    const mine = await server.client().post<MyDto>('/customer/login', { phone: written, pin });
    expect([written, mine.status]).toEqual([written, 200]);
    expect(mine.body.me).toMatchObject({ name: rini.name });
    expect(mine.body.orders.map((x) => x.id)).toEqual([o.id]);
  }
  expect((await kasir.get<CustomerDetailDto>(`${base}/customers/${rini.id}`)).body.access).toMatchObject({ state: 'active', invitedUntil: null });
});

test('link aktivasi gugur setelah kedaluwarsa, diganti, dicabut, atau nomornya berubah', async () => {
  await order();
  const check = async (token: string) => (await server.client(`203.0.113.${Math.floor(Math.random() * 200)}`).post('/activation/check', { token })).code ?? 'ok';
  const old = (await invite()).body.token;
  const renewed = (await invite()).body.token;
  expect([await check(old), await check(renewed)]).toEqual(['LINK_INVALID', 'ok']);
  await server.db.accessLink.updateMany({ data: { expiresAt: shift(-1) } });
  expect(await check(renewed)).toBe('LINK_INVALID');

  const third = (await invite()).body.token;
  await kasir.post(`${base}/customers/${rini.id}/access/close`, {});
  expect(await check(third)).toBe('LINK_INVALID');

  const fourth = (await invite()).body.token;
  await kasir.put(`${base}/customers/${rini.id}`, { name: rini.name, phone: '0812-0000-0009' });
  expect(await check(fourth)).toBe('LINK_INVALID');
  expect(await check('a'.repeat(22))).toBe('LINK_INVALID');
  expect((await server.client().post('/activation/check', { token: 'pendek' })).code).toBe('VALIDATION');
});

test('menebak link dibatasi per alamat', async () => {
  const guess = (path: string) => server.client('198.51.100.7').post(path, { token: randomUUID().replaceAll('-', '') });
  for (const path of ['/activation/check', '/public/track']) {
    for (let i = 0; i < 30; i++) expect((await guess(path)).code).toBe('LINK_INVALID');
    expect((await guess(path)).code).toBe('TOO_MANY_ATTEMPTS');
  }
  // Membuka link yang benar tidak ikut dihitung.
  const o = await order();
  for (let i = 0; i < 35; i++) expect((await track(o.track!)).status).toBe(200);
});

test('nomor yang bukan HP Indonesia atau sudah dipakai akun lain tidak bisa diundang', async () => {
  const kantor = { id: randomUUID(), name: 'Kantor (contoh)', phone: '021-5550-0001' };
  await order(kantor);
  expect((await invite(kantor)).code).toBe('PHONE_NOT_WHATSAPP');
  await order();
  await activate();
  const twin = { id: randomUUID(), name: 'Kembar (contoh)', phone: '+62 812 0000 0001' };
  await order(twin);
  expect((await invite(twin)).code).toBe('PHONE_HAS_ACCOUNT');
});

test('akun ditutup atau nomornya diganti: semua HP keluar, dan nomornya bisa dipakai pemilik barunya', async () => {
  await order();
  const phone = await activate();
  await kasir.put(`${base}/customers/${rini.id}`, { name: 'Bu Rini S. (contoh)', phone: rini.phone });
  expect((await phone.get<MyDto>('/my')).body.me.name).toBe('Bu Rini S. (contoh)');
  await kasir.put(`${base}/customers/${rini.id}`, { name: rini.name, phone: '0812-0000-0009' });
  expect((await phone.get('/my')).code).toBe('UNAUTHENTICATED');
  expect((await server.client().post('/customer/login', { phone: rini.phone, pin: PIN.other })).code).toBe('LOGIN_FAILED');

  const heir = { id: randomUUID(), name: 'Pemilik baru (contoh)', phone: rini.phone };
  await order(heir);
  const theirs = await activate(heir, '864209');
  expect((await theirs.get<MyDto>('/my')).body.me.name).toBe(heir.name);
  // Akun lama bisa dibuka lagi lewat link baru ke nomor barunya, dengan riwayat yang sama.
  const back = await activate(rini);
  expect((await back.get<MyDto>('/my')).body.orders).toHaveLength(1);
  await kasir.post(`${base}/customers/${rini.id}/access/close`, {});
  expect((await back.get('/my')).code).toBe('UNAUTHENTICATED');
});

test('salah PIN lima kali mengunci akun pelanggan; PIN baru lewat link membukanya dan mengeluarkan HP lama', async () => {
  await order();
  const phone = await activate();
  const login = (pin: string) => server.client().post('/customer/login', { phone: rini.phone, pin });
  for (let i = 0; i < 5; i++) expect((await login('000001')).code).toBe('LOGIN_FAILED');
  expect((await login(PIN.other)).code).toBe('TOO_MANY_ATTEMPTS');
  const link = (await invite()).body;
  expect((await server.client().post('/activation/check', { token: link.token })).body.renewing).toBe(true);
  await server.client().post('/activation', { token: link.token, pin: '864209' });
  expect((await phone.get('/my')).code).toBe('UNAUTHENTICATED');
  expect((await login('864209')).status).toBe(200);
  expect((await login(PIN.other)).code).toBe('LOGIN_FAILED');
});

test('pintu staf dan pintu pelanggan tidak saling membuka', async () => {
  await order();
  const phone = await activate();
  expect(phone.cookie).toMatch(/^tl_customer=/);
  expect((await server.client().post('/auth/login', { username: '+6281200000001', pin: PIN.other })).code).toBe('LOGIN_FAILED');
  expect((await server.client().post('/customer/login', { phone: 'owner', pin: PIN.owner })).code).toBe('LOGIN_FAILED');
  for (const url of ['/me', `${base}/changes`, `${base}/customers`]) expect((await phone.get(url)).code).toBe('UNAUTHENTICATED');
  expect((await phone.post('/my/pin', { currentPin: PIN.other, newPin: '864209' })).status).toBe(204);
  expect((await phone.get('/my')).status).toBe(200);
  expect((await phone.post('/customer/logout')).status).toBe(204);
  expect((await phone.get('/my')).code).toBe('UNAUTHENTICATED');
});

test('pelanggan hanya melihat dan mengubah miliknya sendiri, tanpa nama staf atau catatan dalam', async () => {
  const mine = await order(rini, { note: 'RAHASIA-CATATAN', payment: { id: randomUUID(), method: 'cash', amount: 10_000 } });
  const theirs = await order(tari);
  await kasir.post(`${base}/customers/${rini.id}/topups`, { id: randomUUID(), method: 'cash', amount: 50_000, note: 'RAHASIA-CATATAN' });
  await kasir.post(`${base}/customers/${tari.id}/topups`, { id: randomUUID(), method: 'cash', amount: 90_000 });
  const phone = await activate();

  const my = (await phone.get<MyDto>('/my')).body;
  const wallet = (await phone.get<MyEntryDto[]>('/my/wallet')).body;
  expect(my).toMatchObject({ balance: 50_000, pointHold: 0, me: { name: rini.name } });
  expect(my.orders.map((o) => o.id)).toEqual([mine.id]);
  expect(wallet.map((w) => [w.kind, w.balance])).toEqual([['topup', 50_000]]);
  for (const text of [JSON.stringify(my), JSON.stringify(wallet)]) {
    for (const secret of ['admin.a', 'RAHASIA-CATATAN', tari.name, tari.id, theirs.id, s.branchB]) expect(text).not.toContain(secret);
  }

  const pay = (orderId: string, amount: number, id = randomUUID()) => phone.post<MyDto>(`/my/orders/${orderId}/pay`, { id, amount });
  expect((await pay(theirs.id, 1_000)).code).toBe('NOT_FOUND');
  expect((await pay(mine.id, 26_001)).code).toBe('PAYMENT_TOO_LARGE');
  const id = randomUUID();
  await Promise.all([pay(mine.id, 26_000, id), pay(mine.id, 26_000, id)]);
  expect((await phone.get<MyDto>('/my')).body).toMatchObject({ balance: 24_000, orders: [{ id: mine.id, paid: 36_000 }] });
  // Saldo milik Tari utuh, dan stafnya melihat siapa yang membayar.
  expect(await server.db.customer.findUniqueOrThrow({ where: { id: tari.id } })).toMatchObject({ balance: 90_000 });
  expect((await kasir.get<OrderResultDto>(`${base}/orders/${mine.id}`)).body.order.payments.at(-1)).toMatchObject({ method: 'balance', by: rini.name });

  expect((await phone.post(`/my/orders/${theirs.id}/delivery`, { id: randomUUID(), address: 'Jl. X', day: '2099-01-01', slot: '08-11' })).code).toBe('NOT_FOUND');
});

test('promo yang jatahnya habis tidak ditawarkan lagi, pembatalan membuka kembali jatah', async () => {
  const rule = { code: 'CUCI10', title: 'Contoh', titleEn: '', kind: 'percent', value: 10, maxDiscount: null, minSpend: 0, startsOn: '2025-01-01', endsOn: null, quota: 2, perCustomer: 1, listed: true };
  expect((await owner.post('/settings/promos', { id: randomUUID(), ...rule })).status).toBe(201);
  const o = await order(rini, { promoCode: rule.code, expectedTotal: 32_400 });
  await order(tari);
  const a = await activate();
  const b = await activate(tari);
  const offers = async (client: Client) => (await client.get<MyDto>('/my')).body.promos.map(p => p.code);
  expect(await offers(a)).toEqual([]);
  expect(await offers(b)).toEqual([rule.code]);
  await kasir.post(`${base}/orders/${o.id}/cancel`, { eventId: randomUUID(), reason: '' });
  expect(await offers(a)).toEqual([rule.code]);
  await order(tari, { promoCode: rule.code, expectedTotal: 32_400 });
  await order({ id: randomUUID(), name: 'Contoh', phone: '0800-0000-0009' } as typeof rini, { promoCode: rule.code, expectedTotal: 32_400 });
  expect(await offers(a)).toEqual([]);
});

test('riwayat lama dibuka per halaman', async () => {
  for (let i = 0; i < 12; i++) await server.db.order.update({ where: { id: (await order()).id }, data: { stage: 'picked_up', receivedAt: shift(-60 * (i + 1)) } });
  const phone = await activate();
  const my = (await phone.get<MyDto>('/my')).body;
  expect([my.orders.length, my.moreOrders]).toEqual([10, true]);
  const rest = (await phone.get(`/my/orders?before=${my.orders.at(-1)!.receivedAt}`)).body;
  expect([rest.orders.length, rest.more]).toEqual([2, false]);
});

test('link lacak menampilkan satu pesanan tanpa akun, dan langsung mati saat dicabut atau diganti', async () => {
  const o = await order(rini, { note: 'RAHASIA-CATATAN' });
  expect(o.track).toMatch(/^[\w-]{22}$/);
  await kasir.post(`${base}/orders/${o.id}/stage`, stageBody('received', 'drying'));
  await kasir.post(`${base}/orders/${o.id}/stage`, stageBody('drying', 'washing'));
  const seen = (await track(o.track!)).body;
  expect(seen).toMatchObject({ customerName: rini.name, order: { id: o.id, stage: 'washing', total: 36_000 }, booking: null });
  // Tahap yang dimundurkan tidak tampil sebagai sudah tercapai.
  expect(Object.keys(seen.order!.reached).sort()).toEqual(['received', 'washing']);
  for (const secret of ['admin.a', 'RAHASIA-CATATAN', rini.phone]) expect(JSON.stringify(seen)).not.toContain(secret);

  const set = async (on: boolean, eventId = randomUUID()) => (await kasir.post<OrderResultDto>(`${base}/orders/${o.id}/track`, { eventId, on })).body.order.track;
  expect(await set(false)).toBe(null);
  expect((await track(o.track!)).code).toBe('LINK_INVALID');
  const eventId = randomUUID();
  const fresh = await set(true, eventId);
  expect(await set(true, eventId)).toBe(fresh);
  expect(fresh).not.toBe(o.track);
  expect((await track(o.track!)).code).toBe('LINK_INVALID');
  expect((await track(fresh!)).status).toBe(200);
});

test('link lacak berlaku 30 hari setelah cuciannya diambil atau batal', async () => {
  const o = await order();
  const after = async (data: object) => {
    await server.db.order.update({ where: { id: o.id }, data });
    return (await track(o.track!)).code ?? 'ok';
  };
  const days = (n: number) => shift(-n * 24 * 60);
  expect(await after({ stageAt: days(200) })).toBe('ok');
  expect(await after({ stage: 'picked_up', stageAt: days(29) })).toBe('ok');
  expect(await after({ stageAt: days(31) })).toBe('LINK_INVALID');
  expect(await after({ stage: 'washing', cancelledAt: days(31) })).toBe('LINK_INVALID');
  expect(await after({ cancelledAt: days(1) })).toBe('ok');
});

test('pesanan yang dipindah ke orang lain mendapat link baru', async () => {
  const o = await order();
  const moved = (await kasir.put<OrderResultDto>(`${base}/orders/${o.id}`, editOf(o, { customer: tari }))).body.order;
  expect(moved.track).not.toBe(o.track);
  expect((await track(o.track!)).code).toBe('LINK_INVALID');
  expect((await track(moved.track!)).body.customerName).toBe(tari.name);
});

test('akun pelanggan kehilangan akses saat cabang ditutup, termasuk sesi sebelumnya', async () => {
  await order();
  const phone = await activate();
  await server.db.branch.update({ where: { id: s.branchA }, data: { active: false } });
  expect((await phone.get('/my')).status).toBe(401);
  expect((await phone.post('/customer/login', { phone: rini.phone, pin: PIN.other })).code).toBe('LOGIN_FAILED');
  await server.db.branch.update({ where: { id: s.branchA }, data: { active: true } });
  expect((await phone.get('/my')).status).toBe(401);
});

test('link yang dibiarkan terbuka juga kedaluwarsa, toko bisa menerbitkan penggantinya', async () => {
  const o = await order();
  await server.db.order.update({ where: { id: o.id }, data: { trackIssuedAt: shift(-91 * 24 * 60) } });
  expect((await track(o.track!)).code).toBe('LINK_INVALID');
  const fresh = (await kasir.post<OrderResultDto>(`${base}/orders/${o.id}/track`, { eventId: randomUUID(), on: true })).body.order;
  expect((await track(fresh.track!)).status).toBe(200);
  expect((await track(o.track!)).code).toBe('LINK_INVALID');
});

test('cabang yang ditutup: link lacak dan aktivasinya ikut mati', async () => {
  const o = await order();
  const { token } = (await invite()).body;
  await server.db.branch.update({ where: { id: s.branchA }, data: { active: false } });
  expect((await track(o.track!)).code).toBe('LINK_INVALID');
  expect((await server.client().post('/activation/check', { token })).code).toBe('LINK_INVALID');
  expect((await owner.get('/me')).status).toBe(200);
});

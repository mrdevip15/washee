/** Menyiapkan toko: QRIS, harga yang sudah dicek, petunjuk sekali lihat, dan pagar PIN demo. */
import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { seedDemo } from '../scripts/demo-data';
import type { BootDto } from '../shared/api';
import { DEMO_PIN, DEMO_PINS } from '../shared/demo-pins';
import { dynamicQris } from '../shared/qris';
import { startFakeGowa, type FakeGowa } from './fake-gowa';
import { seedShop, startServer, testEnv, type Client, type Seeded, type TestServer } from './harness';
import { sampleQris } from './sample-qris';

describe('toko biasa', () => {
  let server: TestServer;
  let s: Seeded;
  let owner: Client;
  let admin: Client;
  beforeAll(async () => {
    server = await startServer();
  });
  afterAll(() => server.close());
  beforeEach(async () => {
    s = await seedShop(server.db);
    owner = await server.signIn(s.owner);
    admin = await server.signIn(s.adminA);
  });
  afterEach(() => server.reset());

  test('QRIS hanya bisa dipasang Owner, harus statis, dan perangkat lain ikut tahu', async () => {
    const rev = (await admin.get(`/branches/${s.branchA}/changes`)).body.configRev;
    expect((await admin.put('/settings/qris', { payload: sampleQris() })).code).toBe('FORBIDDEN');
    expect((await server.client().put('/settings/qris', { payload: sampleQris() })).code).toBe('UNAUTHENTICATED');
    for (const payload of ['', 'https://example.com', dynamicQris(sampleQris(), 5_000)]) expect((await owner.put('/settings/qris', { payload })).code).toBe('VALIDATION');
    expect((await owner.get<BootDto>('/me')).body.shop.qrisStatic).toBe('');

    expect((await owner.put<BootDto>('/settings/qris', { payload: sampleQris() })).body.shop.qrisStatic).toBe(sampleQris());
    expect((await owner.put('/settings/qris', { payload: sampleQris('Toko Baru', 'Maros') })).status).toBe(200);
    expect((await admin.get(`/branches/${s.branchA}/changes`)).body.configRev).toBe(rev + 2);
    const log = await server.db.auditLog.findMany({ where: { action: 'shop.qris' }, orderBy: { at: 'asc' } });
    expect(log.map((row) => row.data)).toEqual([
      { before: null, after: { name: 'Laundry Contoh', city: 'Kabupaten Contoh' } },
      { before: { name: 'Laundry Contoh', city: 'Kabupaten Contoh' }, after: { name: 'Toko Baru', city: 'Maros' } },
    ]);
    // Profil toko tidak menyentuhnya lagi.
    const profile = { shopName: 'Nama Lain', address: 'Jl. Baru', phone: '0812 3456 7890', timezone: 'Asia/Makassar', noteLang: 'id' };
    expect((await owner.put<BootDto>(`/settings/branches/${s.branchA}`, profile)).body.shop.qrisStatic).toBe(sampleQris('Toko Baru', 'Maros'));
    expect((await owner.put(`/settings/branches/${s.branchA}`, { ...profile, qrisStatic: sampleQris() })).code).toBe('VALIDATION');
  });

  test('"Cek harga" beres setelah harganya disimpan atau dipastikan Owner, bukan sekadar dibuka', async () => {
    const checked = async () => (await owner.get<BootDto>('/me')).body.shop.pricesChecked;
    expect(await checked()).toBe(false);
    expect((await admin.post('/settings/prices-checked', {})).code).toBe('FORBIDDEN');
    const fields = { name: 'Cuci setrika', nameEn: '', unit: 'kg', priceRegular: 9000, hoursRegular: 48, priceExpress: null, hoursExpress: null };
    expect((await owner.put(`/settings/services/${s.kiloan}`, { ...fields, priceRegular: -1, active: true })).code).toBe('VALIDATION');
    expect(await checked()).toBe(false);
    expect((await owner.put<BootDto>(`/settings/services/${s.kiloan}`, { ...fields, active: true })).body.shop.pricesChecked).toBe(true);

    await server.db.shop.update({ where: { id: 1 }, data: { pricesCheckedAt: null } });
    expect((await owner.post<BootDto>('/settings/services', { id: randomUUID(), ...fields, name: 'Boneka' })).body.shop.pricesChecked).toBe(true);

    await server.db.shop.update({ where: { id: 1 }, data: { pricesCheckedAt: null } });
    expect((await owner.post<BootDto>('/settings/prices-checked', {})).body.shop.pricesChecked).toBe(true);
    const { pricesCheckedAt } = await server.db.shop.findUniqueOrThrow({ where: { id: 1 } });
    await owner.post('/settings/prices-checked', {});
    expect((await server.db.shop.findUniqueOrThrow({ where: { id: 1 } })).pricesCheckedAt).toEqual(pricesCheckedAt);
    expect(await server.db.auditLog.count({ where: { action: 'prices.checked' } })).toBe(1);
  });

  test('petunjuk Pengaturan dicatat per akun', async () => {
    expect((await owner.get<BootDto>('/me')).body.me.guideSeen).toBe(false);
    expect((await owner.post('/me/guide-seen')).status).toBe(204);
    expect((await owner.get<BootDto>('/me')).body.me.guideSeen).toBe(true);
    expect((await admin.get<BootDto>('/me')).body.me.guideSeen).toBe(false);
  });

  test('toko sungguhan tidak pernah dianggap memakai PIN demo', async () => {
    // PIN Owner di tes ini kebetulan sama dengan PIN demo.
    expect((await owner.get<BootDto>('/me')).body.me.demoPin).toBe(false);
  });
});

describe('toko demo', () => {
  let server: TestServer;
  let gowa: FakeGowa;
  let owner: Client;
  beforeAll(async () => {
    gowa = await startFakeGowa();
    server = await startServer({ ...testEnv, gowa: gowa.env });
    await seedDemo(server.db, { ...testEnv, photoDir: server.photoDir });
    owner = server.client();
    expect((await owner.post('/auth/login', { username: 'sari', pin: DEMO_PIN.sari })).status).toBe(200);
  }, 60_000);
  afterAll(async () => {
    await server.close();
    await gowa.close();
  });

  test('selama Owner memakai PIN demo, QRIS dan WhatsApp dikunci server; setelah PIN diganti, terbuka', async () => {
    const { shop, me } = (await owner.get<BootDto>('/me')).body;
    expect(me.demoPin).toBe(true);
    const locked: [string, string, object][] = [
      ['PUT', '/settings/qris', { payload: sampleQris('Penipu', 'Entah') }],
      ['POST', '/settings/whatsapp/code', { phone: '0812 0000 0000' }],
      ['POST', '/settings/whatsapp/qr', {}],
      ['POST', '/settings/whatsapp/reconnect', {}],
      ['POST', '/settings/whatsapp/logout', {}],
      ['POST', '/settings/whatsapp/test', { phone: '0812 0000 0000' }],
    ];
    for (const [method, url, body] of locked) expect(await owner.send(method, url, body), url).toMatchObject({ status: 403, code: 'DEMO_PIN' });
    expect((await owner.get<BootDto>('/me')).body.shop.qrisStatic).toBe(shop.qrisStatic);
    expect(gowa.pairings()).toBe(0);

    // PIN contoh milik akun lain sama terbukanya.
    for (const newPin of DEMO_PINS) expect((await owner.post('/me/pin', { currentPin: DEMO_PIN.sari, newPin })).code, newPin).toBe('WEAK_PIN');
    expect((await owner.post('/me/pin', { currentPin: DEMO_PIN.sari, newPin: '580317' })).status).toBe(204);
    expect((await owner.get<BootDto>('/me')).body.me.demoPin).toBe(false);
    expect((await owner.put<BootDto>('/settings/qris', { payload: sampleQris() })).body.shop.qrisStatic).toBe(sampleQris());
    expect((await owner.post('/settings/whatsapp/code', { phone: '0812 0000 0000' })).body.code).toBe('K7QM-2XPA');
    // PIN lama tidak bisa dipakai masuk lagi.
    expect((await server.client().post('/auth/login', { username: 'sari', pin: DEMO_PIN.sari })).code).toBe('LOGIN_FAILED');
  });

  test('halaman masuk tidak membawa PIN', async () => {
    const status = JSON.stringify((await server.client().get('/status')).body);
    for (const pin of DEMO_PINS) expect(status).not.toContain(pin);
  });
});

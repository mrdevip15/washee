import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { issueSetupCode } from '../server/setup-code';
import type { SetupInput } from '../shared/schemas';
import { startServer, type TestServer } from './harness';

let server: TestServer;
let code: string;
beforeAll(async () => {
  server = await startServer();
});
beforeEach(async () => {
  await server.reset();
  code = (await issueSetupCode(server.db))!;
});
afterAll(() => server.close());

const payload = (over: Partial<SetupInput> = {}): SetupInput => ({
  code,
  lang: 'en',
  profile: { shopName: '  Laundry   Melati ', address: 'Jl. Contoh 1', phone: '0812 3456 7890', timezone: 'Asia/Makassar' },
  services: [{ id: randomUUID(), name: 'Cuci setrika', nameEn: 'Wash & iron', unit: 'kg', priceRegular: 8000, hoursRegular: 48, priceExpress: null, hoursExpress: null }],
  owner: { name: 'Sari', username: 'Sari', pin: '135790' },
  staff: [{ id: randomUUID(), name: 'Dedi', jobTitle: 'Kasir', role: 'ADMIN', username: 'dedi', pin: '246801' }],
  ...over,
});

test('setup dari database kosong: toko, layanan, Owner, staf, dan langsung masuk', async () => {
  const client = server.client();
  expect((await client.get('/status')).body).toEqual({ needsSetup: true, demo: false, shopName: null });
  expect((await client.post('/setup/check-code', { code: code.toLowerCase().replaceAll('-', ' ') })).status).toBe(204);

  const done = await client.post('/setup', payload());
  expect(done.status).toBe(201);
  expect(done.body.shop).toMatchObject({ name: 'Laundry Melati', noteLang: 'en', demo: false });
  expect(done.body.me).toMatchObject({ role: 'OWNER', username: 'sari', tourSeen: false });
  expect(done.body.branches).toHaveLength(1);
  expect(done.body.services).toHaveLength(1);
  expect((await client.get('/me')).status).toBe(200);
  expect((await client.get('/status')).body.needsSetup).toBe(false);

  const staff = server.client();
  const login = await staff.post('/auth/login', { username: 'DEDI ', pin: '246801' });
  expect(login.status).toBe(200);
  expect(login.body.branches).toHaveLength(1);
});

test('setup ditolak tanpa kode yang benar, dan kode hangus setelah dipakai', async () => {
  const client = server.client();
  expect((await client.post('/setup', payload({ code: 'AAAA-BBBB-CCCC' }))).code).toBe('SETUP_CODE_WRONG');
  expect(await server.db.shop.count()).toBe(0);
  expect((await client.post('/setup', payload())).status).toBe(201);
  const second = await server.client().post('/setup', payload({ owner: { name: 'Lain', username: 'lain', pin: '975310' } }));
  expect(second.code).toBe('SETUP_DONE');
  expect((await server.client().post('/setup/check-code', { code })).code).toBe('SETUP_DONE');
  expect(await server.db.account.count({ where: { role: 'OWNER' } })).toBe(1);
  expect(await issueSetupCode(server.db)).toBeNull();
});

test('dua setup bersamaan: hanya satu yang menjadi Owner', async () => {
  const names = ['satu', 'dua', 'tiga', 'empat'];
  const replies = await Promise.all(
    names.map((name, i) => server.client(`203.0.113.${i + 1}`).post('/setup', payload({ owner: { name, username: name, pin: '135790' }, staff: [] }))),
  );
  expect(replies.filter((r) => r.status === 201)).toHaveLength(1);
  expect(replies.filter((r) => r.code === 'SETUP_DONE')).toHaveLength(3);
  expect(await server.db.account.count()).toBe(1);
  expect(await server.db.shop.count()).toBe(1);
});

test('menebak kode setup dibatasi per alamat', async () => {
  const guesser = server.client();
  for (let i = 0; i < 30; i++) expect((await guesser.post('/setup/check-code', { code: `SALAH-${i}` })).code).toBe('SETUP_CODE_WRONG');
  const locked = await guesser.post('/setup/check-code', { code });
  expect(locked.code).toBe('TOO_MANY_ATTEMPTS');
  expect(locked.body.error.retryAfter).toBeGreaterThan(60);
  expect((await server.client('198.51.100.7').post('/setup/check-code', { code })).status).toBe(204);
});

test('PIN lemah, nama pengguna kembar, dan isian aneh ditolak tanpa menyimpan apa pun', async () => {
  const client = server.client();
  expect((await client.post('/setup', payload({ owner: { name: 'S', username: 'sari', pin: '123456' } }))).code).toBe('WEAK_PIN');
  expect((await client.post('/setup', payload({ owner: { name: 'S', username: 'dedi', pin: '135790' } }))).code).toBe('USERNAME_TAKEN');
  expect((await client.post('/setup', { ...payload(), services: [] })).code).toBe('VALIDATION');
  expect((await client.post('/setup', { ...payload(), role: 'OWNER' })).code).toBe('VALIDATION');
  expect(await server.db.account.count()).toBe(0);
  expect((await client.post('/setup', payload())).status).toBe(201);
});

test('sebelum setup, semua rute data tetap tertutup', async () => {
  expect((await server.client().get('/me')).code).toBe('UNAUTHENTICATED');
  expect((await server.client().get('/settings/staff')).code).toBe('UNAUTHENTICATED');
});

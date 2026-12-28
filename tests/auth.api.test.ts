import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import { resetPinOnServer } from '../server/accounts';
import { cookieName, SESSION_LIFE } from '../server/security/session';
import { accountKey } from '../server/security/throttle';
import { DEMO_QRIS_STATIC } from '../scripts/demo-qris';
import { ORIGIN, PIN, seedShop, startServer, testEnv, type Client, type Seeded, type TestServer } from './harness';

let server: TestServer;
let s: Seeded;
beforeAll(async () => {
  server = await startServer();
});
beforeEach(async () => {
  await server.reset();
  s = await seedShop(server.db);
});
afterAll(() => server.close());

const login = (username: string, pin: string, ip?: string) => server.client(ip).post('/auth/login', { username, pin });

test('masuk dengan PIN benar; cookie HttpOnly + SameSite=Strict, dan database hanya menyimpan hash token', async () => {
  const reply = await login('owner', PIN.owner);
  expect(reply.status).toBe(200);
  const cookie = reply.headers.getSetCookie()[0];
  expect(cookie).toMatch(/^tl_session=[\w-]{43};/);
  expect(cookie).toContain('HttpOnly');
  expect(cookie).toContain('SameSite=Strict');
  expect(JSON.stringify(reply.body)).not.toMatch(/scrypt|pinHash/);
  const token = cookie.slice('tl_session='.length, cookie.indexOf(';'));
  const [session] = await server.db.session.findMany();
  expect(session.tokenHash).not.toContain(token);
  expect((await server.db.account.findUniqueOrThrow({ where: { id: s.owner } })).pinHash).toMatch(/^scrypt\$/);
});

test('mode aman memakai cookie __Host- dengan Secure', async () => {
  const secure = await startServer({ ...testEnv, secure: true });
  await seedShop(secure.db);
  const reply = await secure.client().post('/auth/login', { username: 'owner', pin: PIN.owner });
  const cookie = reply.headers.getSetCookie()[0];
  expect(cookieName({ secure: true, listen: [{ host: '127.0.0.1', port: 8080 }] })).toBe('__Host-tl_session');
  expect(cookieName({ secure: false, listen: [{ host: '127.0.0.1', port: 5392 }, { host: '192.168.1.8', port: 5391 }] })).toBe('tl_session_5392');
  expect(cookie).toMatch(/^__Host-tl_session=/);
  expect(cookie).toContain('Secure');
  expect(cookie).toContain('Path=/');
  expect(reply.headers.get('strict-transport-security')).toContain('max-age');
  await secure.close();
});

test('jawaban untuk PIN salah, akun tidak ada, akun nonaktif, dan akun pelanggan persis sama', async () => {
  await server.db.account.update({ where: { id: s.adminB }, data: { active: false } });
  const replies = [
    await login('owner', '000001'),
    await login('tidak.ada', '000001'),
    await login('admin.b', PIN.other),
    await login('pelanggan', PIN.other),
    await login("' OR 1=1 --", '000001'),
  ];
  for (const r of replies) expect([r.status, r.body]).toEqual([401, { error: { code: 'LOGIN_FAILED' } }]);
});

test('lima PIN salah mengunci akun, kunci bertahan setelah restart, dan PIN benar pun ditolak selama dikunci', async () => {
  for (const name of ['owner', 'tidak.ada']) {
    for (let i = 0; i < 5; i++) expect((await login(name, '000001')).code).toBe('LOGIN_FAILED');
    const locked = await login(name, PIN.owner);
    expect([locked.status, locked.code]).toEqual([429, 'TOO_MANY_ATTEMPTS']);
    expect(locked.body.error.retryAfter).toBeGreaterThan(200);
    expect(locked.headers.get('retry-after')).toBe(String(locked.body.error.retryAfter));
  }
  await server.restart();
  expect((await login('owner', PIN.owner, '198.51.100.9')).code).toBe('TOO_MANY_ATTEMPTS');
  expect((await login('admin.a', PIN.admin)).status).toBe(200);

  // Kunci kedua lebih lama daripada yang pertama.
  const key = accountKey('owner');
  await server.db.throttle.update({ where: { key }, data: { lockedUntil: new Date(Date.now() - 1000) } });
  for (let i = 0; i < 5; i++) await login('owner', '000001');
  expect((await login('owner', PIN.owner)).body.error.retryAfter).toBeGreaterThan(500);
  await server.db.throttle.update({ where: { key }, data: { lockedUntil: new Date(Date.now() - 1000) } });
  expect((await login('owner', PIN.owner)).status).toBe(200);
  expect(await server.db.throttle.count({ where: { key } })).toBe(0);
});

test('dua puluh tebakan serentak tidak lolos bersama', async () => {
  const replies = await Promise.all(Array.from({ length: 20 }, () => login('owner', '000001')));
  expect(replies.filter((r) => r.code === 'LOGIN_FAILED')).toHaveLength(5);
  expect(replies.filter((r) => r.code === 'TOO_MANY_ATTEMPTS')).toHaveLength(15);
});

test('satu alamat yang mencoba banyak akun ikut dikunci, dan login benar tidak menghapus hitungannya', async () => {
  for (let i = 0; i < 20; i++) expect((await login(`tebak${i}`, '000001')).code).toBe('LOGIN_FAILED');
  expect((await login('admin.a', PIN.admin)).status).toBe(200);
  for (let i = 20; i < 30; i++) expect((await login(`tebak${i}`, '000001')).code).toBe('LOGIN_FAILED');
  expect((await login('admin.a', PIN.admin)).code).toBe('TOO_MANY_ATTEMPTS');
  expect((await login('admin.a', PIN.admin, '198.51.100.9')).status).toBe(200);
});

test('ganti PIN sendiri mematikan perangkat lain; PIN lama tidak berlaku', async () => {
  const phone = await server.signIn(s.adminA);
  const tablet = await server.signIn(s.adminA);
  expect((await phone.post('/me/pin', { currentPin: '000001', newPin: '864209' })).code).toBe('WRONG_CURRENT_PIN');
  expect((await phone.post('/me/pin', { currentPin: PIN.admin, newPin: '111111' })).code).toBe('WEAK_PIN');
  expect((await phone.post('/me/pin', { currentPin: PIN.admin, newPin: '864209' })).status).toBe(204);
  expect((await tablet.get('/me')).code).toBe('UNAUTHENTICATED');
  expect((await phone.get('/me')).status).toBe(200);
  expect((await login('admin.a', PIN.admin)).code).toBe('LOGIN_FAILED');
  expect((await login('admin.a', '864209')).status).toBe(200);
});

test('Owner mereset PIN atau menonaktifkan staf: sesi lama langsung mati', async () => {
  const owner = await server.signIn(s.owner);
  let staff = await server.signIn(s.adminA);
  for (let i = 0; i < 5; i++) await login('admin.a', '000001');
  expect((await owner.post(`/settings/staff/${s.adminA}/pin`, { pin: '864209' })).status).toBe(204);
  expect((await staff.get('/me')).code).toBe('UNAUTHENTICATED');
  // Reset PIN sekaligus membuka kunci akun yang lupa PIN.
  expect((await login('admin.a', '864209')).status).toBe(200);

  staff = await server.signIn(s.adminA);
  const edit = { name: 'Dedi', jobTitle: 'Kasir', role: 'ADMIN', username: 'admin.a', active: false };
  expect((await owner.put(`/settings/staff/${s.adminA}`, edit)).body.active).toBe(false);
  expect((await staff.get(`/branches/${s.branchA}/changes`)).code).toBe('UNAUTHENTICATED');
  expect((await login('admin.a', '864209')).code).toBe('LOGIN_FAILED');
  expect((await owner.post(`/settings/staff/${s.owner}/pin`, { pin: '864209' })).code).toBe('FORBIDDEN');
  expect((await owner.post(`/settings/staff/${s.customerAccount}/pin`, { pin: '864209' })).code).toBe('NOT_FOUND');
});

test('Owner terakhir tidak bisa dinonaktifkan atau diturunkan, juga saat dua Owner saling menonaktifkan', async () => {
  const owner = await server.signIn(s.owner);
  const asOwner = { name: 'Owner', jobTitle: '', role: 'OWNER', username: 'owner', active: true };
  expect((await owner.put(`/settings/staff/${s.owner}`, { ...asOwner, active: false })).code).toBe('LAST_OWNER');
  expect((await owner.put(`/settings/staff/${s.owner}`, { ...asOwner, role: 'ADMIN' })).code).toBe('LAST_OWNER');

  const second = { ...asOwner, name: 'Kedua', username: 'admin.a' };
  expect((await owner.put(`/settings/staff/${s.adminA}`, second)).status).toBe(200);
  const other = await server.signIn(s.adminA);
  const replies = await Promise.all([
    owner.put(`/settings/staff/${s.adminA}`, { ...second, active: false }),
    other.put(`/settings/staff/${s.owner}`, { ...asOwner, active: false }),
  ]);
  expect(replies.filter((r) => r.status === 200)).toHaveLength(1);
  expect(await server.db.account.count({ where: { role: 'OWNER', active: true } })).toBe(1);
});

const sourceOf = (file: string) => readFileSync(path.join(import.meta.dirname, '../server', file), 'utf8');
/** Semua rute, dibaca dari server/app.ts sendiri, supaya rute baru tidak bisa lolos dari tes ini. */
function routes(): { group: string; method: string; path: string; ownerOnly: boolean }[] {
  const source = sourceOf('app.ts');
  const plain = [...source.matchAll(/\b(api|settings|branch)\.(get|post|put|patch|delete)\('([^']+)'(, ownerOnly)?/g)];
  const actions = [...source.matchAll(/\b(order|customer)Action\('([^']+)'/g)];
  return [
    ...plain.map(([, group, method, route, owner]) => ({ group, method: method.toUpperCase(), path: route, ownerOnly: group === 'settings' || !!owner })),
    ...actions.map(([, thing, name]) => ({ group: 'branch', method: 'POST', path: `/${thing}s/:id/${name}`, ownerOnly: false })),
  ];
}

test('setiap rute menegakkan peran dan cabang di server', async () => {
  const prefix: Record<string, string> = { api: '', settings: '/settings', branch: `/branches/${s.branchA}` };
  const open = ['/status', '/setup/check-code', '/setup', '/auth/login', '/auth/logout'];
  const all = routes().filter((r) => !(r.group === 'api' && open.includes(r.path)));
  // Penjaga pembacanya sendiri: bila cara menulis rute di app.ts berubah, jumlahnya tidak diam-diam menjadi nol.
  expect(all.filter((r) => r.group === 'branch').length).toBeGreaterThanOrEqual(35);
  expect(all.filter((r) => r.ownerOnly).map((r) => r.path)).toContain('/reports');

  const nobody = server.client();
  // Token pelanggan yang diselipkan ke cookie staf.
  const customer = await server.signIn(s.customerAccount, undefined, 'staff');
  const adminA = await server.signIn(s.adminA);
  const adminB = await server.signIn(s.adminB);
  for (const r of all) {
    const url = prefix[r.group] + r.path.replace(/:\w+/g, () => randomUUID());
    const body = r.method === 'GET' ? undefined : {};
    const codeFor = async (who: Client) => [r.method, r.path, (await who.send(r.method, url, body)).code];
    expect(await codeFor(nobody)).toEqual([r.method, r.path, 'UNAUTHENTICATED']);
    expect(await codeFor(customer)).toEqual([r.method, r.path, 'FORBIDDEN']);
    if (r.ownerOnly) expect(await codeFor(adminA)).toEqual([r.method, r.path, 'FORBIDDEN']);
    if (r.group === 'branch') expect(await codeFor(adminB)).toEqual([r.method, r.path, 'NOT_FOUND']);
  }
});

test('setiap rute akun pelanggan menolak yang belum masuk dan yang masuk sebagai staf', async () => {
  const source = sourceOf('customer-app.ts');
  const mine = [
    ...[...source.matchAll(/\bmy\.(get|post)\('([^']+)'/g)].map(([, method, route]) => [method.toUpperCase(), `/my${route}`]),
    ...[...source.matchAll(/\bchange\('([^']+)'/g)].map(([, route]) => ['POST', `/my${route}`]),
  ];
  expect(mine.length).toBeGreaterThanOrEqual(10);
  const nobody = server.client();
  const staff = await server.signIn(s.owner);
  const ownerInside = await server.signIn(s.owner, undefined, 'customer');
  // Akun pelanggan yang belum tersambung ke satu pelanggan pun tidak mendapat data siapa-siapa.
  const loose = await server.signIn(s.customerAccount);
  for (const [method, route] of mine) {
    const url = route.replace(/:\w+/g, () => randomUUID());
    const codeFor = async (who: Client) => (await who.send(method, url, method === 'GET' ? undefined : {})).code;
    expect([route, await codeFor(nobody)]).toEqual([route, 'UNAUTHENTICATED']);
    expect([route, await codeFor(staff)]).toEqual([route, 'UNAUTHENTICATED']);
    expect([route, await codeFor(ownerInside)]).toEqual([route, 'FORBIDDEN']);
    if (route !== '/my/pin') expect([route, await codeFor(loose)]).toEqual([route, 'FORBIDDEN']);
  }
});

test('permintaan dari alamat lain, tanpa Origin, atau bukan JSON ditolak', async () => {
  const owner = await server.signIn(s.owner);
  const url = `/settings/staff/${s.adminA}/pin`;
  for (const origin of ['https://jahat.example', 'null', '', ORIGIN + '.jahat.example']) {
    expect((await owner.send('POST', url, { pin: '864209' }, { origin })).code).toBe('BAD_ORIGIN');
  }
  expect((await owner.send('POST', url, 'pin=864209', { 'content-type': 'application/x-www-form-urlencoded' })).code).toBe('VALIDATION');
  expect((await owner.send('POST', url, '{rusak', { 'content-type': 'application/json' })).code).toBe('VALIDATION');
  expect((await owner.send('POST', url, { pin: 'x'.repeat(70_000) })).code).toBe('PAYLOAD_TOO_LARGE');
  expect((await server.db.account.findUniqueOrThrow({ where: { id: s.adminA } })).updatedAt).toEqual((await server.db.account.findUniqueOrThrow({ where: { id: s.adminA } })).createdAt);
});

test('sesi berakhir karena lama tidak dipakai, kedaluwarsa, atau keluar', async () => {
  const idle = await server.signIn(s.adminA);
  await server.db.session.updateMany({ data: { lastSeenAt: new Date(Date.now() - SESSION_LIFE.staff.idle - 1000) } });
  expect((await idle.get('/me')).code).toBe('UNAUTHENTICATED');
  const old = await server.signIn(s.adminA);
  await server.db.session.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
  expect((await old.get('/me')).code).toBe('UNAUTHENTICATED');
  const leaving = await server.signIn(s.adminA);
  const stolen = leaving.cookie;
  expect((await leaving.post('/auth/logout')).status).toBe(204);
  const thief = server.client();
  thief.cookie = stolen;
  expect((await thief.get('/me')).code).toBe('UNAUTHENTICATED');
});

test('pengaturan toko, layanan, dan staf tersimpan, dan perangkat lain diberi tahu', async () => {
  const owner = await server.signIn(s.owner);
  const admin = await server.signIn(s.adminA);
  const before = (await admin.get(`/branches/${s.branchA}/changes`)).body.configRev;

  const shopBody = { shopName: 'Nama Baru', address: 'Jl. Baru', phone: '0812 3456 7890', timezone: 'Asia/Makassar', noteLang: 'en' };
  const shop = await owner.put(`/settings/branches/${s.branchA}`, shopBody);
  expect(shop.body.shop).toMatchObject({ name: 'Nama Baru', noteLang: 'en', qrisStatic: '' });
  const pasted = await owner.put(`/settings/branches/${s.branchA}`, { ...shopBody, qrisStatic: `\n${DEMO_QRIS_STATIC}\n` });
  expect(pasted.body.shop.qrisStatic).toBe(DEMO_QRIS_STATIC);
  expect((await owner.put(`/settings/branches/${s.branchA}`, { ...shopBody, qrisStatic: '000201010211bukan' })).code).toBe('VALIDATION');
  expect((await owner.put(`/settings/branches/${s.branchA}`, shopBody)).body.shop.qrisStatic).toBe(DEMO_QRIS_STATIC);
  expect(shop.body.branches.find((b: { id: string }) => b.id === s.branchA)).toMatchObject({ address: 'Jl. Baru', timezone: 'Asia/Makassar' });

  const fields = { name: 'Boneka', nameEn: '', unit: 'item', priceRegular: 15000, hoursRegular: 72, priceExpress: null, hoursExpress: null };
  const id = randomUUID();
  expect((await owner.post('/settings/services', { id, ...fields })).status).toBe(201);
  expect((await owner.post('/settings/services', { id, ...fields })).body.services).toHaveLength(4);
  expect((await owner.put(`/settings/services/${id}`, { ...fields, active: true, priceRegular: -1 })).code).toBe('VALIDATION');
  expect((await owner.put(`/settings/services/${id}`, { ...fields, active: true, priceExpress: 20000 })).code).toBe('VALIDATION');
  for (const service of [s.kiloan, s.bedcover, s.carpet]) expect((await owner.put(`/settings/services/${service}`, { ...fields, active: false })).status).toBe(200);
  expect((await owner.put(`/settings/services/${id}`, { ...fields, active: false })).code).toBe('LAST_SERVICE');
  expect((await admin.get(`/branches/${s.branchA}/changes`)).body.configRev).toBeGreaterThan(before);

  const person = { id: randomUUID(), name: 'Baru', jobTitle: 'Kurir', role: 'ADMIN', username: 'baru', pin: '864209' };
  expect((await owner.post('/settings/staff', person)).status).toBe(201);
  expect((await owner.post('/settings/staff', { ...person, id: randomUUID() })).code).toBe('USERNAME_TAKEN');
  expect((await login('baru', '864209')).body.branches).toHaveLength(2);
  const list = (await owner.get('/settings/staff')).body;
  expect(list.map((x: { username: string }) => x.username)).not.toContain('pelanggan');
  expect(JSON.stringify(list)).not.toContain('scrypt');
  expect(await server.db.auditLog.count({ where: { accountId: s.owner } })).toBeGreaterThan(5);
});

test('PIN yang lupa bisa diganti dari server: PIN lama dan sesi lama mati, akun yang terkunci terbuka', async () => {
  const lost = await server.signIn(s.owner);
  for (let i = 0; i < 5; i++) await login('owner', '000001');
  expect((await login('owner', PIN.owner)).code).toBe('TOO_MANY_ATTEMPTS');
  const pin = await resetPinOnServer(server.db, testEnv, 'Owner');
  expect(pin).toMatch(/^\d{6}$/);
  expect((await lost.get('/me')).status).toBe(401);
  expect((await login('owner', pin!)).status).toBe(200);
  expect(await resetPinOnServer(server.db, testEnv, 'tidak.ada')).toBeNull();
  expect(await resetPinOnServer(server.db, testEnv, 'pelanggan')).toBeNull();
});

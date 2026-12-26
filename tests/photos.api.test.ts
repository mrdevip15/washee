import { randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { cleanJpeg } from '../server/jpeg';
import type { OrderDto } from '../shared/api';
import { PHOTO_LIMIT, PHOTO_MAX_BYTES } from '../shared/photo';
import { draftFor, jpegWith, metaOf } from './fixtures';
import { seedShop, startServer, type Client, type Seeded, type TestServer } from './harness';

let server: TestServer;
let s: Seeded;
let adminA: Client;
let adminB: Client;
let base: string;
beforeAll(async () => {
  server = await startServer();
  s = await seedShop(server.db);
  adminA = await server.signIn(s.adminA);
  adminB = await server.signIn(s.adminB);
  base = `/branches/${s.branchA}/orders`;
});
afterAll(() => server.close());

const create = async (): Promise<OrderDto> => (await adminA.post(base, draftFor(s))).body.order;
const query = (by = s.adminA, minutes = 0) => {
  const meta = metaOf(by, minutes);
  return new URLSearchParams({ by: meta.by, at: meta.at, sentAt: meta.sentAt }).toString();
};
const upload = (client: Client, url: string, body: Buffer, type = 'image/jpeg', by = s.adminA) => client.raw('PUT', `${url}?${query(by)}`, body, type);
const files = () => readdirSync(server.photoDir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.jpg') || f.endsWith('.tmp'));

test('lokasi, komentar, dan ekor berkas dibuang; gambarnya utuh', () => {
  const clean = cleanJpeg(jpegWith({ width: 640, height: 480, secret: 'GPS -8.65,115.21', tail: '<script>alert(1)</script>' }))!;
  expect(clean).toMatchObject({ width: 640, height: 480 });
  expect(clean.data.toString('latin1')).not.toMatch(/GPS|Exif|script/);
  expect(clean.data.equals(jpegWith({ width: 640, height: 480 }))).toBe(true);
  expect(cleanJpeg(clean.data)!.data.equals(clean.data)).toBe(true);
});

test('berkas yang bukan JPEG utuh ditolak apa pun nama tipenya', async () => {
  const whole = jpegWith();
  for (const bad of [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), Buffer.from('\x89PNG\r\n\x1a\n'), Buffer.from('GIF89a'), whole.subarray(0, whole.length - 2), whole.subarray(0, 30), Buffer.from([0xff, 0xd8, 0xff, 0xd9]), Buffer.alloc(0)]) {
    expect(cleanJpeg(bad)).toBeNull();
  }
  const order = await create();
  const url = `${base}/${order.id}/photos/${randomUUID()}`;
  expect((await upload(adminA, url, Buffer.from('<html>'))).code).toBe('PHOTO_INVALID');
  expect((await upload(adminA, url, whole, 'image/png')).code).toBe('PHOTO_INVALID');
  expect((await upload(adminA, url, jpegWith({ width: 9000 }))).code).toBe('PHOTO_INVALID');
  expect((await upload(adminA, url, Buffer.alloc(PHOTO_MAX_BYTES + 1))).code).toBe('PAYLOAD_TOO_LARGE');
  expect(files()).toEqual([]);
});

test('unggah, lihat, dan kiriman ulang satu foto saja', async () => {
  const order = await create();
  const photoId = randomUUID();
  const url = `${base}/${order.id}/photos/${photoId}`;
  const image = jpegWith({ secret: 'GPS' });
  const twice = await Promise.all([upload(adminA, url, image), upload(adminA, url, image)]);
  expect(twice.map((r) => r.status)).toEqual([200, 200]);
  expect(twice[0].body.order.photos).toMatchObject([{ id: photoId, by: 'admin.a', width: 8 }]);
  expect(twice[1].body.order.events.filter((e: { kind: string }) => e.kind === 'photo_added')).toHaveLength(1);
  expect((await upload(adminA, url, jpegWith({ width: 9 }))).code).toBe('ID_CONFLICT');

  const seen = await adminA.download(url);
  expect(seen.status).toBe(200);
  expect(seen.headers.get('content-type')).toBe('image/jpeg');
  expect(seen.headers.get('cache-control')).toBe('no-store');
  expect(seen.headers.get('x-content-type-options')).toBe('nosniff');
  expect(seen.data.equals(jpegWith())).toBe(true);
  expect(files()).toEqual([path.join(s.branchA, `${photoId}.jpg`)]);
  expect(readFileSync(path.join(server.photoDir, files()[0])).includes('GPS')).toBe(false);
});

test('foto hanya untuk yang sudah masuk dan punya cabangnya', async () => {
  const order = await create();
  const photoId = randomUUID();
  const url = `${base}/${order.id}/photos/${photoId}`;
  await upload(adminA, url, jpegWith());
  expect((await server.client().get(url)).code).toBe('UNAUTHENTICATED');
  expect((await upload(server.client(), `${base}/${order.id}/photos/${randomUUID()}`, jpegWith())).code).toBe('UNAUTHENTICATED');
  const inB = url.replace(s.branchA, s.branchB);
  for (const reply of [await adminB.get(url), await adminB.get(inB), await upload(adminB, inB, jpegWith(), 'image/jpeg', s.adminB), await adminB.post(`${inB}/remove`, { eventId: randomUUID() })]) expect(reply.code).toBe('NOT_FOUND');
  // Foto pesanan lain tidak bisa dibuka lewat pesanan ini.
  expect((await adminA.get(`${base}/${(await create()).id}/photos/${photoId}`)).code).toBe('NOT_FOUND');
  expect((await adminA.get(`${base}/${order.id}/photos/..%2f..%2f.env`)).code).toBe('VALIDATION');
  const noOrigin = await adminA.raw('PUT', `${url}?${query()}`, jpegWith(), 'image/jpeg', { origin: 'https://jahat.example' });
  expect(noOrigin.code).toBe('BAD_ORIGIN');
});

test('jumlah foto dibatasi, dan foto yang dihapus benar-benar hilang tetapi tercatat', async () => {
  const order = await create();
  const ids = Array.from({ length: PHOTO_LIMIT }, () => randomUUID());
  const url = (id: string) => `${base}/${order.id}/photos/${id}`;
  for (const id of ids) expect((await upload(adminA, url(id), jpegWith())).status).toBe(200);
  expect((await upload(adminA, url(randomUUID()), jpegWith())).code).toBe('PHOTO_LIMIT');
  const removal = { eventId: randomUUID() };
  const after = (await adminA.post(`${url(ids[0])}/remove`, removal)).body.order as OrderDto;
  expect(after.photos).toHaveLength(PHOTO_LIMIT - 1);
  expect(after.events.at(-1)).toMatchObject({ kind: 'photo_removed', by: 'admin.a' });
  expect((await adminA.post(`${url(ids[0])}/remove`, removal)).status).toBe(200);
  expect((await adminA.get(url(ids[0]))).code).toBe('NOT_FOUND');
  expect(existsSync(path.join(server.photoDir, s.branchA, `${ids[0]}.jpg`))).toBe(false);
});

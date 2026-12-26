import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, test } from 'vitest';
import type { CustomerDetailDto, CustomerPageDto, OrderDto } from '../shared/api';
import { draftFor } from './fixtures';
import { seedShop, startServer, type Client, type Seeded, type TestServer } from './harness';

let server: TestServer;
let s: Seeded;
let adminA: Client;
let adminB: Client;
let base: string;
const people: Record<string, { id: string; name: string; phone: string }> = {
  melati: { id: randomUUID(), name: 'Bu Melati (contoh)', phone: '0800-0000-0001' },
  bima: { id: randomUUID(), name: 'Pak 100%_Bima (contoh)', phone: '+62 812 0000 0002' },
  kembar: { id: randomUUID(), name: 'Bima Dua (contoh)', phone: '081200000002' },
};
let first: OrderDto;
beforeAll(async () => {
  server = await startServer();
  s = await seedShop(server.db);
  adminA = await server.signIn(s.adminA);
  adminB = await server.signIn(s.adminB);
  base = `/branches/${s.branchA}`;
  const add = async (who: string, paid: boolean) =>
    (await adminA.post(`${base}/orders`, draftFor(s, { customer: people[who], payment: paid ? { id: randomUUID(), method: 'cash', amount: null } : null }))).body.order as OrderDto;
  first = await add('melati', false);
  await add('melati', true);
  await add('bima', false);
  await add('kembar', true);
  await adminA.post(`${base}/orders/${first.id}/stage`, { eventId: randomUUID(), from: 'received', to: 'picked_up' });
});
afterAll(() => server.close());

const search = async (q: string) => (await adminA.get<CustomerPageDto>(`${base}/customers?q=${encodeURIComponent(q)}`)).body.customers;

test('daftar memuat jumlah pesanan, yang masih berjalan, dan utangnya', async () => {
  const all = await search('');
  expect(all).toHaveLength(3);
  expect(all.find((c) => c.id === people.melati.id)).toMatchObject({ orders: 2, active: 1, owed: 36_000 });
});

test('cari nama atau nomor, dalam bentuk penulisan apa pun', async () => {
  expect((await search('melati')).map((c) => c.id)).toEqual([people.melati.id]);
  for (const q of ['0812 0000 0002', '+62 812-0000-0002', '62812', '81200000002']) expect((await search(q)).map((c) => c.id).sort(), q).toEqual([people.bima.id, people.kembar.id].sort());
  // Tanda % dan _ dibaca apa adanya, bukan pola.
  expect((await search('100%_b')).map((c) => c.id)).toEqual([people.bima.id]);
  expect(await search('%')).toHaveLength(1);
  expect(await search("' OR 1=1 --")).toEqual([]);
});

test('halaman pelanggan memuat seluruh riwayat dan nomor kembar', async () => {
  const detail = (await adminA.get<CustomerDetailDto>(`${base}/customers/${people.melati.id}`)).body;
  expect(detail.orders).toHaveLength(2);
  expect(detail.orders.map((o) => o.id)).toContain(first.id);
  expect(detail.sameNumber).toEqual([]);
  expect((await adminA.get<CustomerDetailDto>(`${base}/customers/${people.bima.id}`)).body.sameNumber.map((c) => c.id)).toEqual([people.kembar.id]);
});

test('perbaikan nama dan nomor tercatat dan sampai ke perangkat lain', async () => {
  const { rev } = (await adminA.get(`${base}/changes`)).body;
  const url = `${base}/customers/${people.melati.id}`;
  expect((await adminA.put(url, { name: 'Bu Melati', phone: 'abc' })).code).toBe('VALIDATION');
  expect((await adminA.put<CustomerDetailDto>(url, { name: ' Bu  Melati (contoh) ', phone: '0800-0000-0009' })).body.customer).toMatchObject({ name: 'Bu Melati (contoh)', phone: '0800-0000-0009' });
  expect((await adminA.get(`${base}/changes?since=${rev}`)).body.customers).toMatchObject([{ id: people.melati.id, phone: '0800-0000-0009' }]);
  expect(await server.db.auditLog.findFirst({ where: { action: 'customer.updated' } })).toMatchObject({ accountId: s.adminA, data: { before: { phone: '0800-0000-0001' }, after: { phone: '0800-0000-0009' } } });
});

test('pelanggan cabang lain tidak terlihat dan tidak bisa diubah', async () => {
  const inB = `/branches/${s.branchB}/customers`;
  expect((await adminB.get<CustomerPageDto>(inB)).body.customers).toEqual([]);
  for (const reply of [await adminB.get(`${base}/customers`), await adminB.get(`${inB}/${people.melati.id}`), await adminB.put(`${inB}/${people.melati.id}`, { name: 'x', phone: '0800-0000-0001' })]) {
    expect(reply.code).toBe('NOT_FOUND');
  }
});

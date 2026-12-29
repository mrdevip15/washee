import { afterAll, beforeAll, expect, test } from 'vitest';
import { requireDatabase } from '../scripts/databases';
import { seedDemo } from '../scripts/demo-data';
import type { BootDto, ChangesDto, ExpenseDto, ReportDto, StatusDto } from '../shared/api';
import { DEMO_ACCOUNTS } from '../shared/demo';
import { DEMO_PIN } from '../shared/demo-pins';
import { STAGES } from '../shared/domain';
import { dueOf, owedBackOf } from '../shared/money';
import { contactKind, isLate } from '../shared/nota';
import { isWeakPin } from '../shared/pin';
import { startServer, testEnv, type TestServer } from './harness';

let server: TestServer;
beforeAll(async () => {
  server = await startServer();
  await seedDemo(server.db, { ...testEnv, photoDir: server.photoDir });
});
afterAll(() => server.close());

test('demo ditandai jelas, semua akunnya bisa masuk, dan tidak ada nomor HP orang sungguhan', async () => {
  expect((await server.client().get<StatusDto>('/status')).body).toMatchObject({ needsSetup: false, demo: true });
  for (const { username, role } of DEMO_ACCOUNTS) {
    const pin = DEMO_PIN[username];
    expect(isWeakPin(pin)).toBe(false);
    const reply = await server.client().post<BootDto>('/auth/login', { username, pin });
    expect(reply.body.me.role).toBe(role);
  }
  const customers = await server.db.customer.findMany();
  expect(customers.length).toBeGreaterThan(5);
  expect(customers.every((c) => /^0800-0000-00\d\d$/.test(c.phone) && c.name.endsWith('(contoh)'))).toBe(true);
});

test('demo memperlihatkan semua tahap, yang terlambat, dan yang belum lunas', async () => {
  const client = server.client();
  const boot = (await client.post<BootDto>('/auth/login', { username: 'dedi', pin: DEMO_PIN.dedi })).body;
  const { orders, now, unpaid } = (await client.get<ChangesDto>(`/branches/${boot.branches[0].id}/changes`)).body;
  expect(new Set(orders.map((o) => o.stage))).toEqual(new Set(STAGES));
  expect(orders.some((o) => isLate(o, new Date(now)))).toBe(true);
  expect(unpaid).toBe(orders.reduce((sum, o) => sum + dueOf(o), 0));
  expect(unpaid).toBeGreaterThan(0);
  expect(new Set(orders.map((o) => o.tagNo)).size).toBe(orders.length);
});

test('demo memperlihatkan fitur uang, foto, pesan WhatsApp, dan pesanan yang lahir saat offline', async () => {
  const owner = server.client();
  const boot = (await owner.post<BootDto>('/auth/login', { username: 'sari', pin: DEMO_PIN.sari })).body;
  const branch = `/branches/${boot.branches[0].id}`;
  const { orders } = (await owner.get<ChangesDto>(`${branch}/changes`)).body;
  expect(orders.some((o) => owedBackOf(o) > 0) && orders.some((o) => o.refunded > 0)).toBe(true);
  const waiting = orders.filter((o) => o.stage === 'ready' && !o.cancelledAt);
  expect(new Set(waiting.map(contactKind))).toEqual(new Set(['ready', 'reminder']));
  expect(orders.some((o) => o.events.some((e) => e.recordedAt))).toBe(true);
  const [withPhoto] = orders.filter((o) => o.photos.length);
  expect((await owner.download(`${branch}/orders/${withPhoto.id}/photos/${withPhoto.photos[0].id}`)).headers.get('content-type')).toBe('image/jpeg');
  const today = new Date();
  const day = (ago: number) => new Date(today.getTime() - ago * 86_400_000).toISOString().slice(0, 10);
  const { totals } = (await owner.get<ReportDto>(`${branch}/reports?from=${day(45)}&to=${day(-1)}`)).body;
  expect(Math.min(totals.paidIn, totals.refunded, totals.spent)).toBeGreaterThan(0);
  const expenses = (await owner.get<ExpenseDto[]>(`${branch}/expenses?from=${day(45)}&to=${day(-1)}`)).body;
  expect(expenses.some((e) => e.voidedAt) && expenses.some((e) => e.events.some((x) => x.kind === 'edited'))).toBe(true);
});

test('skrip yang mengosongkan data menolak database lain', () => {
  const url = (name: string) => `postgresql://u:p@127.0.0.1:5432/${name}`;
  expect(requireDatabase(url('laundry_app_demo'), 'laundry_app_demo')).toBe(url('laundry_app_demo'));
  for (const other of [undefined, url('postgres'), url('laundry_app_dev'), url('laundry_app_demo2'), url('laundry_app')]) {
    expect(() => requireDatabase(other, 'laundry_app_demo')).toThrow('laundry_app_demo');
  }
});

import { afterAll, beforeAll, expect, test } from 'vitest';
import { requireDatabase } from '../scripts/databases';
import { seedDemo } from '../scripts/demo-data';
import type { BootDto, ChangesDto, StatusDto } from '../shared/api';
import { DEMO_ACCOUNTS } from '../shared/demo';
import { STAGES } from '../shared/domain';
import { isLate } from '../shared/nota';
import { isWeakPin } from '../shared/pin';
import { startServer, testEnv, type TestServer } from './harness';

let server: TestServer;
beforeAll(async () => {
  server = await startServer();
  await seedDemo(server.db, testEnv);
});
afterAll(() => server.close());

test('demo ditandai jelas, semua akunnya bisa masuk, dan tidak ada nomor HP orang sungguhan', async () => {
  expect((await server.client().get<StatusDto>('/status')).body).toMatchObject({ needsSetup: false, demo: true });
  for (const { username, pin, role } of DEMO_ACCOUNTS) {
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
  const boot = (await client.post<BootDto>('/auth/login', { username: DEMO_ACCOUNTS[1].username, pin: DEMO_ACCOUNTS[1].pin })).body;
  const { orders, now, unpaid } = (await client.get<ChangesDto>(`/branches/${boot.branches[0].id}/changes`)).body;
  expect(new Set(orders.map((o) => o.stage))).toEqual(new Set(STAGES));
  expect(orders.some((o) => isLate(o, new Date(now)))).toBe(true);
  expect(unpaid).toBe(orders.reduce((sum, o) => sum + o.total - o.paid, 0));
  expect(unpaid).toBeGreaterThan(0);
  expect(new Set(orders.map((o) => o.tagNo)).size).toBe(orders.length);
});

test('skrip yang mengosongkan data menolak database lain', () => {
  const url = (name: string) => `postgresql://u:p@127.0.0.1:5432/${name}`;
  expect(requireDatabase(url('laundry_app_demo'), 'laundry_app_demo')).toBe(url('laundry_app_demo'));
  for (const other of [undefined, url('postgres'), url('laundry_app_dev'), url('laundry_app_demo2'), url('laundry_app')]) {
    expect(() => requireDatabase(other, 'laundry_app_demo')).toThrow('laundry_app_demo');
  }
});

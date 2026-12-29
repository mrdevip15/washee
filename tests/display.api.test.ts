/** Pilihan tampilan toko: stiker lunas, nomor tag, dan rincian tahap. Hanya Owner, dan satu pilihan tidak menimpa yang lain. */
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest';
import type { BootDto, OrderResultDto, TrackDto } from '../shared/api';
import { PAID_STICKERS } from '../shared/domain';
import { draftFor } from './fixtures';
import { seedShop, startServer, type Client, type Seeded, type TestServer } from './harness';

let server: TestServer;
let s: Seeded;
let owner: Client;
let kasir: Client;
beforeAll(async () => {
  server = await startServer();
});
afterAll(() => server.close());
beforeEach(async () => {
  await server.reset();
  s = await seedShop(server.db);
  owner = await server.signIn(s.owner);
  kasir = await server.signIn(s.adminA);
});

const put = (body: unknown, client = owner) => client.put('/settings/display', body);
const rules = async (client = kasir) => {
  const { detailStages, tagNumbers, paidSticker } = (await client.get<BootDto>('/me')).body.rules;
  return { detailStages, tagNumbers, paidSticker };
};
const START = { detailStages: false, tagNumbers: true, paidSticker: 'sleep' };

test('bawaannya nomor tag menyala dan stiker "Tidur di baju"; tiap pilihan disimpan sendiri dan sampai ke semua staf', async () => {
  expect(await rules()).toEqual(START);
  const before = await server.db.shop.findUniqueOrThrow({ where: { id: 1 } });
  expect((await put({ paidSticker: 'stamp' })).status).toBeLessThan(300);
  expect(await rules()).toEqual({ ...START, paidSticker: 'stamp' });
  await put({ tagNumbers: false });
  expect(await rules()).toEqual({ ...START, paidSticker: 'stamp', tagNumbers: false });
  // Layar lama hanya mengirim rincian tahap.
  await put({ detailStages: true });
  expect(await rules()).toEqual({ detailStages: true, paidSticker: 'stamp', tagNumbers: false });
  for (const paidSticker of PAID_STICKERS) {
    await put({ paidSticker });
    expect((await rules()).paidSticker).toBe(paidSticker);
  }
  const after = await server.db.shop.findUniqueOrThrow({ where: { id: 1 } });
  // HP lain tahu ada yang berubah dari angka ini.
  expect(after.configRev).toBe(before.configRev + 3 + PAID_STICKERS.length);
  expect(after).toEqual({ ...before, detailStages: true, tagNumbers: false, paidSticker: PAID_STICKERS.at(-1), configRev: after.configRev, updatedAt: after.updatedAt });
  expect(await server.db.auditLog.findFirst({ where: { action: 'display.updated' }, orderBy: { at: 'asc' } })).toMatchObject({ accountId: s.owner, data: { paidSticker: 'stamp' } });
});

test('selain Owner ditolak, begitu juga isian kosong, stiker tak dikenal, dan kolom lain', async () => {
  expect((await put({ tagNumbers: false }, kasir)).code).toBe('FORBIDDEN');
  expect((await put({ tagNumbers: false }, server.client())).status).toBe(401);
  for (const body of [{}, { paidSticker: 'warna' }, { paidSticker: null }, { tagNumbers: 'ya' }, { tagNumbers: false, tripFee: 1 }]) expect([body, (await put(body)).code]).toEqual([body, 'VALIDATION']);
  expect(await rules()).toEqual(START);
});

test('halaman lacak pelanggan ikut memakai pilihan toko, dan nomor tag tetap dicatat selama dimatikan', async () => {
  const order = async () => (await kasir.post<OrderResultDto>(`/branches/${s.branchA}/orders`, draftFor(s))).body.order;
  const first = await order();
  const seen = async () => (await server.client().post<TrackDto>('/public/track', { token: first.track })).body.shop;
  expect(await seen()).toMatchObject({ tagNumbers: true, paidSticker: 'sleep' });
  await put({ tagNumbers: false, paidSticker: 'text' });
  expect(await seen()).toMatchObject({ tagNumbers: false, paidSticker: 'text' });
  const second = await order();
  expect(second.tagNo).toBe(first.tagNo! + 1);
});

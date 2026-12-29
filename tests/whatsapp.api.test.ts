/** WhatsApp toko lewat GoWA tiruan: menyambung, memutus, dan nota dengan gambar QRIS. */
import jsQR from 'jsqr';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import type { BootDto, NotaSendDto, OrderDto, WaPairDto, WaStatusDto } from '../shared/api';
import { EMPTY_CONTENTS } from '../shared/domain';
import { dynamicQris } from '../shared/qris';
import { GOWA_LOGIN, startFakeGowa, type FakeGowa, type GowaVersion } from './fake-gowa';
import { seedShop, startServer, testEnv, type Client, type Seeded, type TestServer } from './harness';
import { sampleQris } from './sample-qris';

const { PNG } = createRequire(import.meta.url)('pngjs') as { PNG: { sync: { read: (data: Buffer) => { data: Buffer; width: number; height: number } } } };
const readQr = (png: Buffer) => {
  const { data, width, height } = PNG.sync.read(png);
  return jsQR(new Uint8ClampedArray(data), width, height, { inversionAttempts: 'dontInvert' })?.data;
};

const SHOP = '0812 0000 0000';
let gowa: FakeGowa;
let server: TestServer;
let s: Seeded;
let owner: Client;
let admin: Client;

async function open(version: GowaVersion) {
  gowa = await startFakeGowa(version);
  server = await startServer({ ...testEnv, gowa: gowa.env });
  s = await seedShop(server.db);
  owner = await server.signIn(s.owner);
  admin = await server.signIn(s.adminA);
}
async function shut() {
  await server.close();
  await gowa.close();
}
const status = async (who = owner) => (await who.get<WaStatusDto>('/whatsapp')).body;

describe.each([8, 9, 10] as const)('GoWA v%i', (version) => {
  beforeAll(() => open(version));
  afterAll(shut);

  test('kode dari nomor toko menyambungkan, pesan uji sampai, lalu bisa diputus dan disambung lagi', async () => {
    expect(await status()).toEqual({ state: 'none', phone: null });
    const pair = await owner.post<WaPairDto>('/settings/whatsapp/code', { phone: SHOP });
    expect(pair.body).toEqual({ state: 'none', phone: null, code: 'K7QM-2XPA' });
    expect(await status()).toEqual({ state: 'none', phone: null });

    gowa.link();
    expect(await status()).toEqual({ state: 'connected', phone: '6281200000000' });
    expect(await status(admin)).toEqual({ state: 'connected', phone: null });
    // Sudah tersambung: tidak ada kode kedua yang memutus yang pertama.
    expect((await owner.post<WaPairDto>('/settings/whatsapp/code', { phone: SHOP })).body).toEqual({ state: 'connected', phone: null });
    expect(gowa.pairings()).toBe(1);

    expect((await owner.post('/settings/whatsapp/test', { phone: '0812 1111 2222' })).status).toBe(204);
    expect(gowa.sent).toHaveLength(1);
    expect(gowa.sent[0]).toMatchObject({ phone: '6281211112222@s.whatsapp.net', image: null });
    expect(gowa.sent[0].text).toContain('Laundry Tes');

    expect((await owner.post<WaStatusDto>('/settings/whatsapp/logout', {})).body).toEqual({ state: 'none', phone: null });
    expect(await status()).toEqual({ state: 'none', phone: null });
    expect((await owner.post<WaPairDto>('/settings/whatsapp/code', { phone: SHOP })).body.code).toBe('K7QM-2XPA');
  });

  test('QR untuk HP lain diambil server, jadi alamat dan kata sandi gateway tidak ikut ke browser', async () => {
    const reply = await owner.post<WaPairDto>('/settings/whatsapp/qr', {});
    expect(reply.body.image).toMatch(/^data:image\/png;base64,/);
    expect(reply.body.seconds).toBe(55);
    expect(readQr(Buffer.from(reply.body.image!.split(',')[1], 'base64'))).toBe('gowa-tiruan-bukan-qr-whatsapp');
    const seen = JSON.stringify([reply.body, await status(), (await owner.get('/me')).body, (await admin.get('/me')).body]);
    for (const secret of [GOWA_LOGIN.password, gowa.env.url, 'gowa.internal', 'x-device-id']) expect(seen).not.toContain(secret);
  });

  test('terputus: sesi lama dicoba dulu, lalu logout melepas nomor', async () => {
    await owner.post('/settings/whatsapp/code', { phone: SHOP });
    gowa.link();
    gowa.drop();
    expect(await status()).toEqual({ state: 'lost', phone: '6281200000000' });
    expect((await owner.post<WaStatusDto>('/settings/whatsapp/reconnect', {})).body.state).toBe('connected');

    expect((await owner.post<WaStatusDto>('/settings/whatsapp/logout', {})).body.state).toBe('none');
    expect(gowa.slots.get('washee')?.jid ?? '').toBe('');
  });
});

describe('aturan', () => {
  beforeAll(() => open(9));
  afterAll(shut);
  afterEach(() => gowa.down(false));

  test('hanya Owner yang menyambungkan; kasir hanya melihat tersambung atau tidak', async () => {
    for (const path of ['code', 'qr', 'reconnect', 'logout', 'test']) {
      expect((await admin.post(`/settings/whatsapp/${path}`, path === 'code' || path === 'test' ? { phone: SHOP } : {})).code, path).toBe('FORBIDDEN');
    }
    expect((await server.client().get('/whatsapp')).code).toBe('UNAUTHENTICATED');
    expect((await (await server.signIn(s.customerAccount)).get('/whatsapp')).code).toBe('UNAUTHENTICATED');
    expect(gowa.calls.filter((c) => !c.startsWith('GET /devices'))).toEqual([]);
  });

  test('nomor yang bukan HP Indonesia ditolak sebelum gateway ditanya', async () => {
    const before = gowa.calls.length;
    for (const phone of ['021 555 0000', '+1 555 000 1111', '123']) expect((await owner.post('/settings/whatsapp/code', { phone })).code).toBe('VALIDATION');
    expect(gowa.calls).toHaveLength(before);
  });

  test('sesi terputus hanya dilepas lewat logout, bukan saat meminta kode atau QR', async () => {
    await owner.post('/settings/whatsapp/code', { phone: SHOP });
    gowa.link();
    gowa.revoke();
    expect((await owner.post<WaStatusDto>('/settings/whatsapp/reconnect', {})).body.state).toBe('lost');
    expect((await owner.post('/settings/whatsapp/code', { phone: SHOP })).code).toBe('WHATSAPP_PAIR');
    expect((await owner.post('/settings/whatsapp/qr', {})).code).toBe('WHATSAPP_PAIR');
    expect(gowa.calls.some((c) => c.endsWith('/logout') || c.startsWith('DELETE'))).toBe(false);
    expect((await owner.post('/settings/whatsapp/logout', {})).status).toBe(200);
    expect((await owner.post<WaPairDto>('/settings/whatsapp/code', { phone: SHOP })).body.code).toBe('K7QM-2XPA');
    expect(gowa.slots.get('washee')).toMatchObject({ jid: '' });
  }, 30_000);

  test('gateway mati adalah keadaan yang bisa ditampilkan, dan menyambung mengatakan tidak bisa', async () => {
    gowa.down(true);
    expect(await status()).toEqual({ state: 'down', phone: null });
    expect((await owner.post('/settings/whatsapp/qr', {})).code).toBe('WHATSAPP_OFFLINE');
  });

  test('permintaan kode dibatasi', async () => {
    const codes = [];
    for (let i = 0; i < 10; i++) codes.push((await owner.post('/settings/whatsapp/code', { phone: SHOP })).code);
    expect(codes.at(-1)).toBe('TOO_MANY_ATTEMPTS');
  });
});

describe('nota', () => {
  const QRIS = sampleQris();
  beforeAll(() => open(9));
  afterAll(shut);
  beforeEach(async () => {
    await server.db.shop.update({ where: { id: 1 }, data: { qrisStatic: QRIS } });
    await owner.post('/settings/whatsapp/reconnect', {});
    if ((await status()).state !== 'connected') {
      await owner.post('/settings/whatsapp/code', { phone: SHOP });
      gowa.link();
    }
    gowa.sent.length = 0;
  });

  const url = () => `/branches/${s.branchA}/orders`;
  const create = async (paid: number | null = 0): Promise<OrderDto> => {
    const body = {
      id: randomUUID(),
      customer: { id: randomUUID(), name: 'Bu Rina', phone: `0812 3${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}` },
      lines: [{ serviceId: s.kiloan, qtyCenti: 400 }],
      speed: 'regular',
      contents: EMPTY_CONTENTS,
      note: '',
      expectedTotal: 32_000,
      payment: paid === 0 ? null : { id: randomUUID(), method: 'cash', amount: paid },
    };
    const reply = await admin.post(url(), body);
    expect(reply.status, JSON.stringify(reply.body)).toBe(201);
    return reply.body.order;
  };
  const nota = (order: OrderDto, more: object = {}) => admin.post<NotaSendDto>(`${url()}/${order.id}/nota`, { eventId: randomUUID(), lang: 'id', qris: true, ...more });

  test('belum lunas: satu pesan berisi gambar QR senilai sisanya dan teks nota di bawahnya', async () => {
    const order = await create(12_000);
    expect((await nota(order)).body.status).toBe('sent');
    expect(gowa.sent).toHaveLength(1);
    const [message] = gowa.sent;
    expect(message.type).toBe('image/png');
    expect(readQr(message.image!)).toBe(dynamicQris(QRIS, 20_000));
    expect(message.phone).toMatch(/^628123\d{7}@s\.whatsapp\.net$/);
    expect(message.text).toContain('Bu Rina');
    expect(message.text).toContain('Sisa: *Rp20.000*');
    expect(message.text).toContain('Scan QR di atas untuk bayar.');
    expect(message.text).not.toContain('tautan lacak');
  });

  test('perangkat lama yang tidak meminta QRIS tetap mengirim gambar untuk sisa tagihan', async () => {
    expect((await nota(await create(), { qris: false })).body.status).toBe('sent');
    expect(readQr(gowa.sent[0].image!)).toBe(dynamicQris(QRIS, 32_000));
  });

  test('lunas atau tanpa QRIS: teks saja', async () => {
    expect((await nota(await create(null))).body.status).toBe('sent');
    await server.db.shop.update({ where: { id: 1 }, data: { qrisStatic: '' } });
    expect((await nota(await create())).body.status).toBe('sent');
    expect(gowa.sent.map((m) => m.image)).toEqual([null, null]);
    expect(gowa.sent.map((m) => m.text).join()).not.toContain('Scan QR');
  });

  test('dua ketukan dan ulangan hanya mengirim satu pesan; kirim lagi memang mengirim lagi', async () => {
    const order = await create();
    const eventId = randomUUID();
    const both = await Promise.all([nota(order, { eventId }), nota(order), nota(order, { eventId })]);
    expect(both.map((r) => r.body.status).sort()).toEqual(['already', 'already', 'sent']);
    expect(gowa.sent).toHaveLength(1);
    expect((await nota(order, { again: true })).body.status).toBe('sent');
    expect(gowa.sent).toHaveLength(2);
    // Setelah sebagian dibayar, nilai QR-nya lain, jadi ini nota yang berbeda.
    await admin.post(`${url()}/${order.id}/payments`, { id: randomUUID(), customerId: order.customerId, method: 'cash', amount: 10_000 });
    expect((await nota(order)).body.status).toBe('sent');
    expect(readQr(gowa.sent[2].image!)).toBe(dynamicQris(QRIS, 22_000));
  });

  test('putus: tidak tercatat terkirim, dan bisa dikirim setelah tersambung lagi', async () => {
    const order = await create();
    gowa.drop();
    expect((await nota(order)).code).toBe('WHATSAPP_OFFLINE');
    expect((await admin.get(`${url()}/${order.id}`)).body.order.events.some((e: { kind: string }) => e.kind === 'contacted')).toBe(false);
    await owner.post('/settings/whatsapp/reconnect', {});
    expect((await nota(order)).body.status).toBe('sent');
  });

  test('nomor yang tidak punya WhatsApp dikatakan begitu, bukan dianggap putus', async () => {
    const order = await create();
    const { phone } = await server.db.customer.findUniqueOrThrow({ where: { id: order.customerId } });
    gowa.unknown.add(`62${phone.replace(/\D/g, '').slice(1)}`);
    expect((await nota(order)).code).toBe('WHATSAPP_NO_ACCOUNT');
  });
});

test('tanpa gateway tidak ada bagian WhatsApp sama sekali', async () => {
  const plain = await startServer();
  try {
    const seeded = await seedShop(plain.db);
    const boss = await plain.signIn(seeded.owner);
    expect((await boss.get<BootDto>('/me')).body.shop.waGateway).toBe(false);
    expect((await boss.get('/whatsapp')).code).toBe('NOT_FOUND');
    expect((await boss.post('/settings/whatsapp/code', { phone: SHOP })).code).toBe('NOT_FOUND');
  } finally {
    await plain.close();
  }
});

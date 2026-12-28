import { describe, expect, test } from 'vitest';
import { EnvError, readEnv } from '../server/env';
import { notaDigest, notaSendDecision } from '../server/wa';
import { hashPin, PIN_COST, verifyPin } from '../server/security/pin';
import { ipKey } from '../server/security/throttle';
import { phoneKey, waLink, waNumber } from '../shared/phone';
import { isWeakPin } from '../shared/pin';
import { dueFrom, lineAmount, parseQty, priceLines, sameWork, type PricedService } from '../shared/pricing';
import { mapsUrl } from '../shared/place';
import { customerSchema, loginSchema, placeSchema, usernameSchema } from '../shared/schemas';
import { assertTestDatabase } from './harness';

const service = (over: Partial<PricedService> = {}): PricedService => ({
  id: 'kiloan',
  name: 'Cuci setrika',
  nameEn: 'Wash & iron',
  unit: 'kg',
  priceRegular: 8000,
  hoursRegular: 48,
  priceExpress: 13000,
  hoursExpress: 8,
  active: true,
  ...over,
});

describe('uang dan jumlah', () => {
  test('pembulatan ke rupiah terdekat tanpa galat pecahan', () => {
    expect(lineAmount(450, 8000)).toBe(36_000);
    expect(lineAmount(115, 333)).toBe(383); // 382,95
    expect(lineAmount(150, 333)).toBe(500); // 499,5 naik
    expect(lineAmount(110, 8000)).toBe(8800); // 1.1 * 8000 meleset bila memakai pecahan
    expect(lineAmount(999_999, 100_000_000)).toBe(999_999_000_000);
  });

  test('jumlah boleh memakai koma atau titik', () => {
    expect(['4,5', '4.5', '4', ' 0,25 ', '12,', '1,05'].map(parseQty)).toEqual([450, 450, 400, 25, 1200, 105]);
    expect(['', 'abc', '1,234', '-1', '1.000,5', '12345'].map(parseQty)).toEqual([null, null, null, null, null, null]);
  });

  test('tenggat mengikuti layanan paling lama', () => {
    const at = new Date('2026-12-25T10:00:00Z');
    expect(dueFrom(at, [{ hours: 8 }, { hours: 72 }]).toISOString()).toBe('2026-12-28T10:00:00.000Z');
  });

  test('harga lama dipertahankan saat edit; ganti kecepatan memakai harga sekarang', () => {
    const before = priceLines([{ serviceId: 'kiloan', qtyCenti: 100 }], 'regular', [service()]);
    if (!before.ok) throw new Error();
    const now = [service({ priceRegular: 9000, priceExpress: 15_000, active: false })];
    const order = { speed: 'regular' as const, lines: before.lines };
    expect(priceLines([{ serviceId: 'kiloan', qtyCenti: 200 }], 'regular', now, order)).toMatchObject({ ok: true, total: 16_000 });
    expect(priceLines([{ serviceId: 'kiloan', qtyCenti: 200 }], 'express', now, order)).toMatchObject({ ok: true, total: 30_000 });
    expect(priceLines([{ serviceId: 'kiloan', qtyCenti: 200 }], 'regular', now)).toEqual({ ok: false, error: 'SERVICE_INACTIVE' });
    expect(sameWork(order, { speed: 'regular', lines: [...before.lines].reverse() })).toBe(true);
    expect(sameWork(order, { speed: 'express', lines: before.lines })).toBe(false);
  });

  test('layanan tak dikenal, tanpa express, pecahan per potong, dan total raksasa ditolak', () => {
    const list = [service(), service({ id: 'sepatu', unit: 'item', priceExpress: null, hoursExpress: null }), service({ id: 'mahal', priceRegular: 100_000_000 })];
    const error = (serviceId: string, qtyCenti: number, speed: 'regular' | 'express' = 'regular') => priceLines([{ serviceId, qtyCenti }], speed, list);
    expect(error('tidak-ada', 100)).toEqual({ ok: false, error: 'SERVICE_NOT_FOUND' });
    expect(error('sepatu', 100, 'express')).toEqual({ ok: false, error: 'EXPRESS_NOT_AVAILABLE' });
    expect(error('sepatu', 150)).toEqual({ ok: false, error: 'WHOLE_ITEMS_ONLY' });
    expect(error('mahal', 999_999)).toEqual({ ok: false, error: 'TOTAL_TOO_LARGE' });
  });
});

describe('nomor HP', () => {
  test('dinormalkan ke 62 atau ditolak', () => {
    for (const ok of ['0812 3456 7890', '+62 812-3456-7890', '62812 3456 7890', '812.3456.7890', '+62 (0)812 3456 7890']) expect(waNumber(ok)).toBe('6281234567890');
    for (const bad of ['08123', '021-5551234', '+65 8123 4567', '0812abc4567', '', '+6281234567890123']) expect(waNumber(bad)).toBeNull();
    expect(phoneKey('+62 812-3456-7890')).toBe(phoneKey('081234567890'));
  });
  test('teks nota utuh setelah melewati tautan', () => {
    const text = 'a & b # c + d % é 😀\nm² ?=';
    const url = new URL(waLink('6281234567890', text));
    expect([url.origin + url.pathname, url.searchParams.get('text')]).toEqual(['https://wa.me/6281234567890', text]);
  });
});

describe('PIN', () => {
  test('pola yang mudah ditebak dikenali', () => {
    for (const weak of ['000000', '111111', '123456', '654321', '890123', '121212', '123123', '111222']) expect([weak, isWeakPin(weak)]).toEqual([weak, true]);
    for (const fine of ['135790', '246801', '864209', '190587']) expect([fine, isWeakPin(fine)]).toEqual([fine, false]);
  });
  test('hash produksi memakai scrypt N=2^16, garam acak, dan butuh pepper yang sama', async () => {
    const config = { pinPepper: 'a'.repeat(32), pinCost: PIN_COST };
    const [one, two] = await Promise.all([hashPin('135790', config), hashPin('135790', config)]);
    expect(one).toMatch(/^scrypt\$16\$8\$2\$/);
    expect(one).not.toBe(two);
    expect(await verifyPin('135790', one, config)).toBe(true);
    expect(await verifyPin('135791', one, config)).toBe(false);
    expect(await verifyPin('135790', one, { ...config, pinPepper: 'b'.repeat(32) })).toBe(false);
    expect(await verifyPin('135790', null, config)).toBe(false);
  });
});

describe('batas per alamat', () => {
  test('IPv4 utuh, IPv6 per /64', () => {
    expect(ipKey('::ffff:203.0.113.5')).toBe('ip:203.0.113.5');
    expect(ipKey('2001:db8:1:2:aaaa::1')).toBe(ipKey('2001:0db8:0001:0002:bbbb:cccc:dddd:eeee'));
    expect(ipKey('2001:db8:1:2::1')).not.toBe(ipKey('2001:db8:1:3::1'));
    expect(ipKey('::1')).toBe('ip:0:0:0:0/64');
    expect(ipKey(undefined)).toBe('ip:unknown');
  });
});

describe('setelan server', () => {
  const base = { DATABASE_URL: 'postgresql://u:rahasia@localhost/x', PIN_PEPPER: 'p'.repeat(32), APP_ORIGINS: 'https://laundry.example.com' };
  test('bawaannya produksi dengan cookie aman', () => {
    expect(readEnv(base)).toMatchObject({ mode: 'production', secure: true, trustProxy: 0, pinCost: 16, gowa: null });
  });
  test('GoWA kosong, lengkap, atau ditolak', () => {
    const local = { ...base, APP_MODE: 'local' as const, APP_ORIGINS: 'http://127.0.0.1:5390', ALLOW_INSECURE_HTTP: 'true' };
    expect(readEnv({ ...local, GOWA_URL: 'http://127.0.0.1:3010/', GOWA_USER: 'washee', GOWA_PASSWORD: 'gowa-test-secret' }).gowa).toEqual({
      url: 'http://127.0.0.1:3010',
      user: 'washee',
      password: 'gowa-test-secret',
    });
    expect(() => readEnv({ ...base, GOWA_URL: 'http://127.0.0.1:3010', GOWA_PASSWORD: 'gowa-test-secret' })).toThrow(EnvError);
    expect(() => readEnv({ ...base, GOWA_URL: 'http://washee:gowa-test-secret@127.0.0.1:3010', GOWA_USER: 'washee', GOWA_PASSWORD: 'gowa-test-secret' })).toThrow(EnvError);
    try {
      readEnv({ ...base, GOWA_URL: 'https://wa.example.com', GOWA_USER: 'washee', GOWA_PASSWORD: 'gowa-test-secret' });
      expect.unreachable();
    } catch (error) {
      expect(String(error)).toMatch(/komputer ini/);
      expect(String(error)).not.toMatch(/gowa-test-secret/);
    }
  });
  test('nota yang sama tidak dikirim dua kali', () => {
    const digest = notaDigest('6281234567890', 'Halo');
    expect(digest).toHaveLength(16);
    expect(notaSendDecision(false, digest, digest, false)).toBe('already');
    expect(notaSendDecision(false, digest, digest, true)).toBe('send');
    expect(notaSendDecision(true, null, digest, true)).toBe('already');
    expect(notaSendDecision(false, null, digest, false)).toBe('send');
    expect(notaDigest('6281234567890', 'Halo')).not.toBe(notaDigest('6281234567890', 'Halo lagi'));
  });
  test('produksi menolak setelan lokal yang tertinggal', () => {
    expect(() => readEnv({ ...base, ALLOW_INSECURE_HTTP: 'true' })).toThrow(EnvError);
    expect(() => readEnv({ ...base, APP_ORIGINS: 'http://laundry.example.com' })).toThrow(EnvError);
    expect(() => readEnv({ ...base, APP_MODE: 'local', APP_ORIGINS: 'http://127.0.0.1:5390' })).toThrow(EnvError);
    expect(readEnv({ ...base, APP_MODE: 'local', APP_ORIGINS: 'http://127.0.0.1:5390', ALLOW_INSECURE_HTTP: 'true' }).secure).toBe(false);
  });
  test('pesan galat tidak membocorkan isi setelan', () => {
    try {
      readEnv({ ...base, PIN_PEPPER: 'pendek-rahasia', DATABASE_URL: 'mysql://u:rahasia@x' });
      expect.unreachable();
    } catch (error) {
      expect(String(error)).toMatch(/PIN_PEPPER/);
      expect(String(error)).not.toMatch(/rahasia/);
    }
  });
  test('tes menolak database selain database tes', () => {
    for (const name of ['laundry_app_dev', 'postgres', 'brits', 'laundry_app_testx-prod', 'x_laundry_app_test']) expect(() => assertTestDatabase(`postgresql://u:p@localhost/${name}`)).toThrow();
    expect(() => assertTestDatabase('postgresql://u:p@localhost/laundry_app_test')).not.toThrow();
  });
});

describe('validasi input', () => {
  const id = '0B9F1C52-6A53-4D0E-9A5B-0A6B4E7E1D11';
  test('spasi dirapikan, karakter kendali dan pembalik arah ditolak', () => {
    expect(customerSchema.parse({ id, name: '  Bu   Melati ', phone: ' 0812 3456 7890 ' })).toEqual({ id: id.toLowerCase(), name: 'Bu Melati', phone: '0812 3456 7890' });
    for (const name of ['', '   ', 'a\u0000b', 'a\u202eb', 'x'.repeat(61)]) expect(customerSchema.safeParse({ id, name, phone: '081234567890' }).success).toBe(false);
    for (const phone of ['1234567', '<script>', '0812345678901234']) expect(customerSchema.safeParse({ id, name: 'A', phone }).success).toBe(false);
  });
  test('nama pengguna disamakan ke huruf kecil', () => {
    expect(usernameSchema.parse(' Sari.02 ')).toBe('sari.02');
    for (const bad of ['ab', 'sari owner', '.sari', 'x'.repeat(33)]) expect(usernameSchema.safeParse(bad).success).toBe(false);
    expect(loginSchema.safeParse({ username: 'a', pin: '1', role: 'OWNER' }).success).toBe(false);
  });
});

describe('titik rumah', () => {
  test('arah ke titik, atau cari tulisan alamat, dan koordinat dibulatkan', () => {
    expect(mapsUrl('Jl. A', null)).toBe('https://www.google.com/maps/search/?api=1&query=Jl.%20A');
    expect(mapsUrl('Jl. A', { lat: -5.147665, lng: 119.432732 })).toBe('https://www.google.com/maps/dir/?api=1&destination=-5.147665,119.432732');
    expect(placeSchema.parse({ lat: -5.14766549, lng: 119.4327316 })).toEqual({ lat: -5.147665, lng: 119.432732 });
    expect(placeSchema.parse({ lat: null, lng: null })).toEqual({ lat: null, lng: null });
    expect(placeSchema.safeParse({ lat: 1, lng: null }).success).toBe(false);
    expect(placeSchema.safeParse({ lat: 91, lng: 0 }).success).toBe(false);
  });
});

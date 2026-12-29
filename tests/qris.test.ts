import { describe, expect, test } from 'vitest';
import { DEMO_QRIS_STATIC } from '../scripts/demo-qris';
import { dynamicQris, isStaticQris, qrisCrc16, qrisMerchant, qrisProblem, readQris } from '../shared/qris';
import { qrisUpdateSchema, shopUpdateSchema } from '../shared/schemas';
import { sampleQris } from './sample-qris';

const profile = { shopName: 'Laundry Tes', address: 'Jl. Baru', phone: '0812 3456 7890', timezone: 'Asia/Makassar' as const, noteLang: 'id' as const };

describe('qris dinamis', () => {
  test('checksum cetakan dan vektor CRC cocok', () => {
    expect(qrisCrc16('123456789')).toBe('29B1');
    expect(DEMO_QRIS_STATIC.slice(-4)).toBe('C63C');
    expect(isStaticQris(DEMO_QRIS_STATIC)).toBe(true);
    expect(qrisMerchant(DEMO_QRIS_STATIC)).toEqual({ name: 'AqilaLaundry', city: 'Kabupaten Maros' });
  });

  test('nominal pesanan masuk ke QR, nama merchant tidak berubah', () => {
    const payload = dynamicQris(DEMO_QRIS_STATIC, 165_000);
    const fields = readQris(payload);
    expect(fields?.['01']).toBe('12');
    expect(fields?.['54']).toBe('165000');
    expect(fields?.['59']).toBe('AqilaLaundry ');
    expect(fields?.['58']).toBe('ID');
    expect(dynamicQris(DEMO_QRIS_STATIC, 50).includes('540250')).toBe(true);
  });

  test('nominal kosong, kode rusak, dan kode yang sudah berisi nominal ditolak', () => {
    expect(dynamicQris(DEMO_QRIS_STATIC, 0)).toBe('');
    expect(dynamicQris(DEMO_QRIS_STATIC, -1)).toBe('');
    expect(dynamicQris('000201bukan', 1000)).toBe('');
    expect(dynamicQris('', 1000)).toBe('');
    expect(isStaticQris(dynamicQris(DEMO_QRIS_STATIC, 1000))).toBe(false);
  });

  test('hanya QRIS statis yang utuh yang bisa dipasang, dan alasannya dibedakan', () => {
    expect(qrisProblem(DEMO_QRIS_STATIC)).toBeNull();
    expect(qrisProblem(sampleQris())).toBeNull();
    expect(qrisProblem(sampleQris('   '))).toBe('other');
    expect(qrisProblem(sampleQris('Toko\nLain'))).toBe('other');
    expect(qrisProblem(dynamicQris(sampleQris(), 32_000))).toBe('dynamic');
    // QR lain yang biasa ada di toko: tautan, WiFi, dan QRIS yang satu hurufnya salah baca.
    for (const other of ['', 'https://wa.me/6281200000000', 'WIFI:S:Toko;T:WPA;P:rahasia;;', sampleQris().replace('Contoh', 'Contuh')]) expect(qrisProblem(other), other).toBe('other');
    expect(qrisUpdateSchema.parse({ payload: sampleQris() }).payload).toBe(sampleQris());
    for (const payload of ['', '000201010211bukan', dynamicQris(sampleQris(), 1000)]) expect(() => qrisUpdateSchema.parse({ payload })).toThrow();
  });

  test('profil toko tidak lagi menerima kode QRIS', () => {
    expect(shopUpdateSchema.parse(profile)).toEqual(profile);
    expect(() => shopUpdateSchema.parse({ ...profile, qrisStatic: DEMO_QRIS_STATIC })).toThrow();
  });
});

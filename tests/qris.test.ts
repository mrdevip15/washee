import { describe, expect, test } from 'vitest';
import { DEMO_QRIS_STATIC } from '../scripts/demo-qris';
import { dynamicQris, isStaticQris, qrisCrc16, qrisMerchant, readQris } from '../shared/qris';
import { shopUpdateSchema } from '../shared/schemas';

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

  test('pengaturan menerima tempelan dan tidak menghapus kode bila field-nya tidak dikirim', () => {
    expect(shopUpdateSchema.parse(profile).qrisStatic).toBeUndefined();
    expect(shopUpdateSchema.parse({ ...profile, qrisStatic: `\n${DEMO_QRIS_STATIC}\n` }).qrisStatic).toBe(DEMO_QRIS_STATIC);
    expect(shopUpdateSchema.parse({ ...profile, qrisStatic: '   ' }).qrisStatic).toBe('');
    expect(() => shopUpdateSchema.parse({ ...profile, qrisStatic: '000201010211bukan' })).toThrow();
  });
});

/** Tulisan di kartu pesanan dan di nota, dengan dan tanpa nomor tag. */
import { describe, expect, test } from 'vitest';
import type { BranchDto } from '../shared/api';
import { cardTime, howLong } from '../shared/card';
import { DICTIONARIES, formatters } from '../shared/i18n';
import { buildNota, notaText, readyText, type NotaOrder } from '../shared/nota';
import { trackText } from '../shared/messages';
import { NO_CONTENTS } from './fixtures';

const t = DICTIONARIES.id;
const f = formatters('id', 'Asia/Makassar');
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
/** Selasa, 29 Desember 2026, 10.00 WITA. */
const NOW = new Date('2026-12-29T02:00:00Z');
const at = (ms: number) => new Date(NOW.getTime() + ms).toISOString();
const base = { stage: 'received' as const, stageAt: at(-3 * DAY), dueAt: at(0), cancelledAt: null };
const card = (over: Partial<Parameters<typeof cardTime>[0]>) => cardTime({ ...base, ...over }, t, f, NOW, 'Asia/Makassar');

describe('lama terlambat', () => {
  test('dibulatkan ke bawah: menit, jam, lalu hari', () => {
    const cases: [number, string][] = [[0, '1 menit'], [59 * MIN, '59 menit'], [HOUR, '1 jam'], [24 * HOUR - 1, '23 jam'], [DAY, '1 hari'], [2 * DAY + 23 * HOUR, '2 hari']];
    for (const [ms, text] of cases) expect(howLong(ms, t)).toBe(text);
  });
});

describe('isi kiri kartu tanpa nomor tag', () => {
  test('terlambat: berapa lama', () => {
    expect(card({ dueAt: at(-2 * DAY) })).toEqual({ tone: 'late', line: 'Terlambat 2 hari', head: 'TERLAMBAT', num: '2 hari' });
    expect(card({ dueAt: at(-5 * HOUR), stage: 'ironing' })).toMatchObject({ tone: 'late', num: '5 jam' });
  });
  test('hari ini: jamnya, dan sisa waktunya bila tinggal tiga jam', () => {
    expect(card({ dueAt: at(2 * HOUR) })).toEqual({ tone: 'today', line: 'Jam 12.00 · 2 jam lagi', head: 'HARI INI', num: '12.00' });
    expect(card({ dueAt: at(7 * HOUR) })).toMatchObject({ tone: 'today', line: 'Jam 17.00', num: '17.00' });
  });
  test('hari lain: nama harinya, atau tanggal bila lebih dari enam hari', () => {
    expect(card({ dueAt: at(2 * DAY) })).toMatchObject({ tone: 'plain', head: 'SELESAI', num: 'Kam' });
    expect(card({ dueAt: at(9 * DAY) }).num).toMatch(/^7 Jan/);
    // Lewat tengah malam di toko sudah hari lain, walau di UTC masih tanggal yang sama.
    expect(card({ dueAt: '2026-12-29T17:00:00Z' })).toMatchObject({ tone: 'plain', num: 'Rab' });
  });
  test('siap: berapa lama menunggu, dan tidak pernah disebut terlambat', () => {
    expect(card({ stage: 'ready', dueAt: at(-2 * DAY), stageAt: at(-2 * DAY) })).toEqual({ tone: 'ready', line: 'siap 2 hari lalu', head: 'SIAP', num: '2 hari' });
    expect(card({ stage: 'ready', stageAt: at(-HOUR) })).toMatchObject({ tone: 'ready', line: 'siap hari ini', num: 'hari ini' });
  });
  test('diambil dan batal tidak lagi mendesak', () => {
    expect(card({ stage: 'picked_up', dueAt: at(-2 * DAY), stageAt: at(-DAY) })).toMatchObject({ tone: 'done', head: 'DIAMBIL', num: 'Sen' });
    expect(card({ cancelledAt: at(-DAY), dueAt: at(-2 * DAY) })).toMatchObject({ tone: 'done', head: 'BATAL', num: 'Sen' });
  });
});

describe('nota dan pesan tanpa nomor tag', () => {
  const branch: BranchDto = { id: 'b', name: 'Laundry Contoh', address: 'Jl. Contoh No. 1', phone: '0800-0000-0000', timezone: 'Asia/Makassar' };
  const order: NotaOrder = {
    ...base, dueAt: at(2 * DAY), id: '0f0f0f0f-0000-4000-8000-000000000000', tagNo: 141, speed: 'regular', contents: NO_CONTENTS, subtotal: 32_000, covered: 0, discount: 0, fee: 0, total: 32_000,
    promoCode: null, paid: 0, refunded: 0, receivedAt: at(-3 * DAY),
    lines: [{ serviceId: 's', name: 'Cuci setrika', nameEn: 'Wash & iron', unit: 'kg', qtyCenti: 400, price: 8_000, hours: 48, amount: 32_000 }],
  };
  const input = { order, customer: { name: 'Bu Rina' }, branch, shopName: 'Laundry Contoh', demo: false, lang: 'id' as const, now: NOW };

  test('nota: yang hilang hanya baris nomor tagnya', () => {
    const on = notaText(buildNota(input), 'id').split('\n');
    const off = notaText(buildNota({ ...input, tags: false }), 'id').split('\n');
    expect(on).toContain('No. tag: *0141*');
    expect(off).toEqual(on.filter((line) => line !== 'No. tag: *0141*'));
    expect(off.join('\n')).toContain('Bu Rina');
  });
  test('pesanan yang belum terkirim: kode sementaranya juga tidak ditulis', () => {
    const unsent = { ...input, order: { ...order, tagNo: null } };
    expect(buildNota(unsent).tagPending).toBe(t.nota.tagPending);
    expect(buildNota({ ...unsent, tags: false })).toMatchObject({ tag: null, tagPending: null });
  });
  test('kabar siap dan link lacak', () => {
    const ready = { ...input, order: { ...order, events: [], stage: 'ready' as const, stageAt: at(-DAY) } };
    expect(readyText(ready, 'ready')).toContain('0141');
    expect(readyText({ ...ready, tags: false }, 'ready')).not.toContain('0141');
    const shop = { shopName: 'Laundry Contoh', demo: false, lang: 'id' as const, branch };
    const url = 'https://contoh.invalid/t/abc';
    expect(trackText(shop, 'Bu Rina', '0141', url)).toContain('0141');
    const plain = trackText(shop, 'Bu Rina', null, url);
    expect(plain).not.toMatch(/tag|null/i);
    expect(plain).toContain(url);
  });
});

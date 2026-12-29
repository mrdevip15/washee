import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseSync } from 'vite';
import { describe, expect, it } from 'vitest';
import type { CustomerDto, OrderDto } from '../shared/api';
import { EMPTY_CONTENTS, LANGS, STAGES, TIMEZONES, type Lang, type Stage } from '../shared/domain';
import { ERROR_CODES } from '../shared/errors';
import { dayKey, DICTIONARIES, formatters } from '../shared/i18n';
import { buildNota, notaText } from '../shared/nota';

type Leaf = string | ((...args: never[]) => string);
const leaves = (node: object, prefix = ''): [string, Leaf][] =>
  Object.entries(node).flatMap(([key, value]) => (typeof value === 'object' ? leaves(value, `${prefix}${key}.`) : [[prefix + key, value] as [string, Leaf]]));

describe('kamus', () => {
  const id = new Map(leaves(DICTIONARIES.id));
  const en = new Map(leaves(DICTIONARIES.en));

  it('kedua bahasa punya kunci yang sama', () => {
    expect([...en.keys()].sort()).toEqual([...id.keys()].sort());
  });

  it('setiap kunci berjenis sama, berparameter sama, dan tidak kosong', () => {
    for (const [key, a] of id) {
      const b = en.get(key)!;
      expect(typeof b, key).toBe(typeof a);
      if (typeof a === 'function' && typeof b === 'function') {
        expect(b.length, key).toBe(a.length);
        // Penanda yang juga berlaku sebagai angka; setiap parameter harus muncul di kedua bahasa.
        const args = Array.from({ length: a.length }, (_, i) => 71 + i) as never[];
        for (const text of [a(...args), b(...args)]) for (const arg of args) expect(text, key).toContain(String(arg));
      } else {
        expect(String(a).trim(), key).not.toBe('');
        expect(String(b).trim(), key).not.toBe('');
      }
    }
  });

  it('setiap kode galat server punya kalimat', () => {
    for (const lang of LANGS) for (const code of ERROR_CODES) expect(DICTIONARIES[lang].errors[code], `${lang} ${code}`).toBeTruthy();
  });

  it('bentuk tunggal bahasa Inggris benar', () => {
    const t = DICTIONARIES.en;
    expect([t.hours(1), t.hours(2), t.pieces(1), t.retryIn(1)]).toEqual(['1 hour', '2 hours', '1 piece', 'Try again in 1 minute.']);
  });
});

describe('format', () => {
  const at = '2026-12-25T17:30:00.000Z';
  it('uang dan angka', () => {
    expect(formatters('id', 'Asia/Jakarta').money(34000)).toBe('Rp34.000');
    expect(formatters('en', 'Asia/Jakarta').money(34000)).toBe('Rp34,000');
    expect(formatters('id', 'Asia/Jakarta').qty(450)).toBe('4,5');
    expect(formatters('en', 'Asia/Jakarta').qty(450)).toBe('4.5');
  });

  it('tanggal mengikuti zona waktu cabang, bukan zona waktu perangkat', () => {
    expect(TIMEZONES.map((z) => dayKey(new Date(at), z))).toEqual(['2026-12-26', '2026-12-26', '2026-12-26']);
    expect(dayKey(new Date('2026-12-25T15:30:00Z'), 'Asia/Jakarta')).toBe('2026-12-25');
    expect(dayKey(new Date('2026-12-25T15:30:00Z'), 'Asia/Jayapura')).toBe('2026-12-26');
    expect(formatters('id', 'Asia/Jakarta').dateTime(at)).toBe('Sab, 26 Des 2026 00.30');
    expect(formatters('en', 'Asia/Makassar').dateTime(at)).toBe('Sat, 26 Dec 2026 01:30');
  });

  it('hari ini, besok, kemarin', () => {
    const now = new Date('2026-12-26T03:00:00Z');
    const f = formatters('id', 'Asia/Jakarta');
    expect(f.when(at, now)).toBe('Hari ini 00.30');
    expect(f.when('2026-12-27T02:00:00Z', now)).toBe('Besok 09.00');
    expect(f.when('2026-12-25T02:00:00Z', now)).toBe('Kemarin 09.00');
    expect(formatters('en', 'Asia/Jakarta').when('2026-12-29T02:00:00Z', now)).toBe('Tue 29 Dec 09:00');
  });
});

describe('nota', () => {
  const now = new Date('2026-12-26T03:00:00Z');
  const customer: CustomerDto = { id: 'c', name: 'Pelanggan Uji', phone: '0800-0000-0001', address: '', pin: null, balance: 0, points: 0, pointHold: 0, packages: [], lastOrderAt: null };
  const order = (stage: Stage, dueAt: string): OrderDto => ({
    id: 'o',
    tagNo: 7,
    customerId: 'c',
    speed: 'regular',
    stage,
    lines: [{ serviceId: 's', name: 'Cuci setrika', nameEn: 'Wash & iron', unit: 'kg', qtyCenti: 450, price: 8000, hours: 48, amount: 36000 }],
    contents: { ...EMPTY_CONTENTS, tops: 2, others: 1, othersNote: 'scarf' },
    subtotal: 36000,
    covered: 0,
    discount: 0,
    fee: 0,
    total: 36000,
    promoCode: null,
    cover: [],
    paid: 0,
    refunded: 0,
    paidByBalance: 0,
    track: null,
    note: '',
    payMethod: null,
    qrisWhen: null,
    receivedAt: '2026-12-24T03:00:00Z',
    dueAt,
    stageAt: '2026-12-24T03:00:00Z',
    cancelledAt: null,
    cancelReason: '',
    payments: [],
    photos: [],
    events: [],
    version: 1,
    editRev: 1,
  });
  const text = (lang: Lang, stage: Stage, dueAt: string, demo = false) =>
    notaText(
      buildNota({ order: order(stage, dueAt), customer, branch: { id: 'b', name: 'Toko', address: 'Jl. Contoh', phone: '', timezone: 'Asia/Jakarta' }, shopName: 'Toko', demo, lang, now }),
      lang,
    );
  const late = '2026-12-26T01:00:00Z';
  const future = '2026-12-27T01:00:00Z';

  it('pesanan terlambat tidak menulis perkiraan selesai yang sudah lewat', () => {
    for (const stage of ['received', 'washing', 'drying', 'ironing'] as const) {
      expect(text('id', stage, late)).toContain('cucian Anda masih dikerjakan, kami kabari saat siap.');
      expect(text('id', stage, late)).not.toContain('Perkiraan selesai');
      expect(text('en', stage, late)).toContain('your laundry is still in progress, and we’ll let you know when it’s ready.');
      expect(text('en', stage, late)).not.toContain('Estimated ready');
    }
  });

  it('pesanan tepat waktu menulis perkiraan; yang sudah siap atau diambil tidak', () => {
    expect(text('id', 'washing', future)).toContain('Perkiraan selesai: Min, 27 Des 2026 08.00');
    expect(text('en', 'washing', future)).toContain('Estimated ready: Sun, 27 Dec 2026 08:00');
    for (const stage of ['ready', 'picked_up'] as const) {
      for (const due of [late, future]) expect(text('id', stage, due)).not.toContain('Perkiraan selesai');
    }
    expect(text('id', 'ready', late)).toContain('cucian Anda sudah siap diambil.');
  });

  it('nota Inggris tidak memuat kata Indonesia dari kamus', () => {
    for (const stage of STAGES) {
      const nota = text('en', stage, future);
      expect(nota).toContain('Wash & iron: 4.5 kg × Rp8,000 = Rp36,000');
      expect(nota).toContain('Other (scarf): 1');
      expect(nota).not.toMatch(/Halo|Diterima|Layanan|Isi cucian|Sisa|Terima kasih|Cuci/);
    }
  });

  it('kalimat QRIS hanya tertulis bila diminta, dan nota Inggris tetap Inggris', () => {
    const base = {
      order: order('washing', future),
      customer,
      branch: { id: 'b', name: 'Toko', address: 'Jl. Contoh', phone: '', timezone: 'Asia/Jakarta' as const },
      shopName: 'Toko',
      demo: false,
      lang: 'en' as const,
      now,
      track: 'https://example.test/t/abc',
    };
    expect(text('en', 'washing', future)).not.toContain('QRIS');
    const on = notaText(buildNota({ ...base, qris: 'link' }), 'en');
    expect(on).toContain('QRIS on this receipt');
    expect(on).toContain('Pay with QRIS');
    const phone = notaText(buildNota({ ...base, qris: 'phone' }), 'en');
    expect(phone).toContain(`${base.track}/bayar`);
    expect(phone).toContain('Pay with QRIS');
    expect(phone).not.toContain('QRIS on this receipt');
    expect(notaText(buildNota({ ...base, track: null, qris: 'phone' }), 'en')).not.toContain('QRIS');
    expect(on).not.toMatch(/Halo|Diterima|Layanan|Isi cucian|Sisa|Terima kasih|Cuci/);
    expect(notaText(buildNota({ ...base, qris: 'link', track: null }), 'en')).not.toContain('tracking link');
    expect(notaText(buildNota({ ...base, qris: 'link', order: { ...order('washing', future), paid: 36000 } }), 'en')).not.toContain('QRIS');
  });

  it('nota demo ditandai di kedua bahasa', () => {
    expect(text('id', 'received', future, true)).toContain('_Nota contoh, bukan transaksi asli_');
    expect(text('en', 'received', future, true)).toContain('_Sample receipt, not a real sale_');
    expect(text('id', 'received', future)).not.toContain('contoh, bukan');
  });
});

describe('tidak ada teks yang ditulis langsung di layar', () => {
  /** Simbol mata uang sama di kedua bahasa. */
  const ALLOWED = new Set(['Rp']);
  const TEXT_PROPS = /^(label|title|placeholder|alt|helperText|confirmLabel|hint|aria-label|aria-roledescription|aria-valuetext)$/;
  const hasWords = (s: unknown): s is string => typeof s === 'string' && /\p{L}{2,}/u.test(s) && !ALLOWED.has(s.trim());

  interface Node {
    type: string;
    [key: string]: unknown;
  }
  const isNode = (x: unknown): x is Node => typeof x === 'object' && x !== null && 'type' in x;

  /** Teks yang bisa muncul dari satu ekspresi: literal, template, dan kedua cabang kondisi. */
  function literals(node: unknown): string[] {
    if (!isNode(node)) return [];
    switch (node.type) {
      case 'Literal':
        return hasWords(node.value) ? [node.value] : [];
      case 'TemplateLiteral':
        return (node.quasis as { value: { raw: string } }[]).map((q) => q.value.raw).filter(hasWords);
      case 'ConditionalExpression':
        return [...literals(node.consequent), ...literals(node.alternate)];
      case 'LogicalExpression':
        return [...literals(node.left), ...literals(node.right)];
      case 'JSXExpressionContainer':
        return literals(node.expression);
      default:
        return [];
    }
  }

  function scan(source: string, name: string): string[] {
    const found: string[] = [];
    const visit = (node: unknown): void => {
      if (Array.isArray(node)) return node.forEach(visit);
      if (!isNode(node)) return;
      if (node.type === 'JSXText' && hasWords(node.value)) found.push(node.value.trim());
      if (node.type === 'JSXElement' || node.type === 'JSXFragment') for (const child of node.children as Node[]) if (child.type === 'JSXExpressionContainer') found.push(...literals(child));
      if (node.type === 'JSXAttribute' && TEXT_PROPS.test(String((node.name as { name: unknown }).name))) found.push(...literals(node.value));
      if (node.type === 'Property' && TEXT_PROPS.test(String((node.key as { name?: string; value?: string }).name ?? (node.key as { value?: string }).value))) found.push(...literals(node.value));
      if (node.type === 'CallExpression' && (node.callee as { name?: string }).name === 'notify') for (const arg of node.arguments as Node[]) if (!/^(success|info|warning|error)$/.test(String(arg.value))) found.push(...literals(arg));
      for (const [key, value] of Object.entries(node)) if (key !== 'parent') visit(value);
    };
    const { program, errors } = parseSync(name, source);
    expect(errors, name).toEqual([]);
    visit(program);
    return found;
  }

  it('pemindainya memang menangkap teks', () => {
    expect(scan('const a = <b title="Judul">Halo {x ? "satu" : `dua ${y}`}</b>; notify("Tersimpan", "info"); f({ label: "Nama" })', 'x.tsx').sort()).toEqual(['Halo', 'Judul', 'Nama', 'Tersimpan', 'dua ', 'satu'].sort());
  });

  const root = path.resolve('web/src');
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.tsx'));
  it.each(files)('%s', (file) => {
    expect(scan(readFileSync(path.join(root, file), 'utf8'), file)).toEqual([]);
  });
});

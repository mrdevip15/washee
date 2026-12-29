/**
 * Data contoh fiktif untuk mode demo. Nomornya memakai pola 0800-0000-xxxx yang bukan nomor HP siapa pun:
 * tombol Kirim Nota tetap bisa dicoba, tetapi tidak ada orang yang bisa menerima pesannya.
 * Pesanannya dibuat lewat fungsi server yang sama dengan aplikasi, hanya jamnya dimundurkan.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { DEMO_ACCOUNTS } from '../shared/demo';
import { DEMO_PIN } from '../shared/demo-pins';
import { EMPTY_CONTENTS, PAY_METHODS, STAGES, type Contents, type ExpenseCategory, type PayMethod, type Speed, type Stage, type SupplyUnit } from '../shared/domain';
import { priceLines, sumAmounts } from '../shared/pricing';
import { SERVICE_PRESETS } from '../shared/presets';
import type { Db } from '../server/db';
import { createExpense, updateExpense, voidExpense } from '../server/expenses';
import { createSupply, moveSupply } from '../server/supplies';
import { addPayment, addRefund, cancelOrder, changeStage, createOrder, recordContact } from '../server/orders';
import { addPhoto } from '../server/photos';
import { recordPrice } from '../server/prices';
import { hashPin, type PinConfig } from '../server/security/pin';
import { DEMO_QRIS_STATIC } from './demo-qris';
import { DEMO_RULES, seedOffers, seedOnline } from './demo-online';

interface Seed {
  who: number;
  speed: Speed;
  stage: Stage;
  /** Jam dari sekarang sampai tenggat; negatif = sudah lewat. */
  dueIn: number;
  items: [name: string, qty: number][];
  paid: number | 'full';
  method?: PayMethod;
  /** Jam yang lalu saat tahap terakhirnya tercapai. */
  since?: number;
  /** Jam yang lalu saat chat WhatsApp dibuka. */
  contacted?: number;
  /** Diterima saat sambungan putus; baru masuk server dua jam kemudian. */
  offline?: true;
  photo?: true;
  /** Dibatalkan sejam setelah diterima; `returned` = uangnya sudah dikembalikan. */
  cancelled?: { reason: string; returned: boolean };
  note?: string;
  contents?: Partial<Contents>;
}

const PEOPLE = ['Bu Melati', 'Pak Bima', 'Kak Nara', 'Bu Kenanga', 'Mas Raka', 'Mbak Tiara', 'Pak Surya', 'Kak Damar'];

const SEEDS: Seed[] = [
  { who: 5, speed: 'regular', stage: 'picked_up', dueIn: -28, items: [['Cuci setrika', 3.5]], paid: 'full' },
  { who: 1, speed: 'regular', stage: 'ready', dueIn: -76, items: [['Bed cover', 2]], paid: 0, since: 74 },
  { who: 0, speed: 'regular', stage: 'ironing', dueIn: -5, items: [['Cuci setrika', 4.5]], paid: 0, note: 'Pisahkan baju putih', contents: { tops: 12, bottoms: 5, underwear: 8, others: 4, othersNote: 'kaos kaki 3, scarf 1' } },
  { who: 2, speed: 'regular', stage: 'ready', dueIn: -26, items: [['Cuci setrika', 3], ['Bed cover', 1]], paid: 20_000, since: 25, contacted: 24, contents: { tops: 9, bottoms: 4, underwear: 6, others: 2, othersNote: 'kaos kaki' } },
  { who: 4, speed: 'regular', stage: 'ironing', dueIn: 2, items: [['Cuci sepatu', 1], ['Cuci setrika', 2]], paid: 0, contents: { tops: 7, bottoms: 3, others: 1, othersNote: 'jaket' } },
  { who: 5, speed: 'regular', stage: 'washing', dueIn: 26, items: [['Karpet', 6]], paid: 45_000, method: 'transfer', note: 'Ada noda kopi di sudut', photo: true },
  { who: 6, speed: 'regular', stage: 'received', dueIn: 43, items: [['Cuci setrika', 6]], paid: 0, offline: true },
  { who: 1, speed: 'express', stage: 'washing', dueIn: 22, items: [['Jas / blazer', 2]], paid: 'full', method: 'qris' },
  { who: 3, speed: 'express', stage: 'drying', dueIn: 1, items: [['Cuci lipat', 5]], paid: 'full', contents: { tops: 15, bottoms: 6, underwear: 10 } },
  { who: 7, speed: 'express', stage: 'received', dueIn: 5, items: [['Cuci lipat', 2.5]], paid: 'full', contents: { tops: 8, bottoms: 3, underwear: 5 } },
  { who: 3, speed: 'regular', stage: 'ready', dueIn: 4, items: [['Cuci lipat', 4]], paid: 'full', since: 3 },
  { who: 5, speed: 'regular', stage: 'ready', dueIn: 3, items: [['Cuci setrika', 2.5]], paid: 0, since: 6 },
  { who: 3, speed: 'regular', stage: 'received', dueIn: 24, items: [['Selimut', 2]], paid: 'full', cancelled: { reason: 'Tidak jadi dicuci', returned: true } },
  { who: 7, speed: 'regular', stage: 'received', dueIn: 40, items: [['Cuci setrika', 3]], paid: 10_000, method: 'transfer', cancelled: { reason: 'Pindah hari', returned: false } },
];

/** Pesanan lama yang sudah selesai dan lunas, supaya laporan dan riwayat pelanggan ada isinya: [hari lalu, pelanggan, layanan, jumlah]. */
const PAST: [daysAgo: number, who: number, service: string, qty: number][] = [
  [41, 0, 'Cuci setrika', 5], [39, 2, 'Bed cover', 1], [36, 4, 'Cuci lipat', 6], [33, 1, 'Cuci setrika', 4], [31, 6, 'Karpet', 8], [29, 0, 'Cuci setrika', 4.5],
  [26, 3, 'Gaun / kebaya', 2], [24, 5, 'Cuci setrika', 7], [22, 2, 'Cuci lipat', 3.5], [20, 7, 'Cuci sepatu', 2], [18, 0, 'Cuci setrika', 6], [17, 1, 'Selimut', 3],
  [15, 4, 'Cuci setrika', 3], [13, 6, 'Bed cover', 2], [12, 0, 'Cuci lipat', 5], [10, 3, 'Cuci setrika', 8], [9, 5, 'Jas / blazer', 1], [8, 2, 'Cuci setrika', 4],
  [7, 7, 'Gorden', 10], [6, 0, 'Cuci setrika', 5.5], [5, 4, 'Cuci lipat', 4], [4, 1, 'Cuci setrika', 6.5],
];

/** [hari lalu, jenis, jumlah, cara bayar, keterangan, dicatat Owner?] */
const EXPENSES: [number, ExpenseCategory, number, PayMethod, string, boolean][] = [
  [38, 'supplies', 85_000, 'cash', 'Deterjen dan pewangi', false],
  [30, 'rent', 400_000, 'transfer', 'Sewa kios', true],
  [21, 'utilities', 120_000, 'transfer', 'Token listrik', true],
  [16, 'supplies', 60_000, 'cash', 'Plastik dan hanger', false],
  [11, 'maintenance', 75_000, 'cash', 'Servis mesin cuci', false],
  [6, 'supplies', 45_000, 'cash', 'Pewangi 5 liter', false],
  [2, 'transport', 25_000, 'cash', 'Bensin antar jemput', false],
  [0, 'supplies', 18_000, 'cash', 'Plastik kemasan', false],
];

/** Berkas foto milik data demo yang lama; dipanggil sebelum tabelnya dikosongkan. */
export async function removeDemoPhotos(db: Db, photoDir: string): Promise<void> {
  const photos = await db.photo.findMany({ select: { id: true, order: { select: { branchId: true } } } });
  for (const { id, order } of photos) await rm(path.join(photoDir, order.branchId, `${id}.jpg`), { force: true });
}

export async function seedDemo(db: Db, config: PinConfig & { photoDir?: string }, now = new Date()): Promise<void> {
  const branchId = randomUUID();
  await db.shop.create({ data: { id: 1, name: 'Laundry Contoh', demo: true, qrisStatic: DEMO_QRIS_STATIC, ...DEMO_RULES } });
  await db.branch.create({ data: { id: branchId, name: 'Laundry Contoh', address: 'Jl. Contoh No. 1', phone: '0800-0000-0000', timezone: 'Asia/Makassar', lastTagNo: 127 } });

  const accounts: string[] = [];
  for (const [i, person] of DEMO_ACCOUNTS.entries()) {
    const id = randomUUID();
    accounts.push(id);
    await db.account.create({
      data: { id, ...person, pinHash: await hashPin(DEMO_PIN[person.username], config), createdAt: new Date(now.getTime() - 60_000 + i), branches: { create: { branchId } } },
    });
  }
  const [owner, cashier, courier] = accounts;

  await db.service.createMany({ data: SERVICE_PRESETS.map(({ common: _, ...s }, position) => ({ id: randomUUID(), ...s, position })) });
  const services = await db.service.findMany();
  await db.$transaction(async (tx) => {
    for (const service of services) await recordPrice(tx, service.id);
  });
  const people = PEOPLE.map((name, i) => ({ id: randomUUID(), name: `${name} (contoh)`, phone: `0800-0000-00${String(i + 1).padStart(2, '0')}` }));

  const at = (ms: number, accountId: string, recordedAt = ms) => ({ db, branchId, accountId, now: new Date(ms), recordedAt: new Date(recordedAt) });
  const HOUR = 3_600_000;
  const demo = { db, now, owner, cashier, courier, people, at, serviceId: (name: string) => services.find((s) => s.name === name)!.id };
  await seedOffers(demo);

  for (const [i, [daysAgo, who, service, qty]] of PAST.entries()) {
    const lines = [{ serviceId: services.find((s) => s.name === service)!.id, qtyCenti: Math.round(qty * 100) }];
    const priced = priceLines(lines, 'regular', services);
    if (!priced.ok) throw new Error(`Data demo salah: ${priced.error}`);
    const received = now.getTime() - daysAgo * 24 * HOUR + (i % 5) * HOUR;
    const id = randomUUID();
    const payment = { id: randomUUID(), method: PAY_METHODS[i % 3], amount: priced.total };
    await createOrder(at(received, cashier), { id, customer: people[who], speed: 'regular', lines, contents: EMPTY_CONTENTS, note: '', expectedTotal: priced.total, payment });
    await changeStage(at(received + 44 * HOUR, courier), id, { eventId: randomUUID(), from: 'received', to: 'ready' });
    await changeStage(at(received + 52 * HOUR, cashier), id, { eventId: randomUUID(), from: 'ready', to: 'picked_up' });
  }

  const recorded: string[] = [];
  for (const [daysAgo, category, amount, method, note, byOwner] of EXPENSES) {
    const id = randomUUID();
    recorded.push(id);
    await createExpense(at(now.getTime() - daysAgo * 24 * HOUR - 10 * 60_000, byOwner ? owner : cashier), { id, category, method, amount, note, day: null });
  }
  // Satu yang dikoreksi dan satu yang dibatalkan, supaya jejaknya terlihat.
  const viewer = { id: owner, role: 'OWNER' };
  await updateExpense(at(now.getTime() - 5 * 24 * HOUR, owner), viewer, recorded[5], { eventId: randomUUID(), baseVersion: 1, category: 'supplies', method: 'cash', amount: 54_000, note: 'Pewangi 5 liter', day: null });
  const twice = randomUUID();
  await createExpense(at(now.getTime() - 2 * 24 * HOUR, cashier), { id: twice, category: 'transport', method: 'cash', amount: 25_000, note: 'Bensin antar jemput', day: null });
  await voidExpense(at(now.getTime() - 2 * 24 * HOUR + 5 * 60_000, cashier), { id: cashier, role: 'ADMIN' }, twice, { eventId: randomUUID(), reason: 'Tercatat dua kali' });

  // Sisa barang, terpisah dari uang di atas. Satu di bawah batas, satu pas di batas, satu sudah habis.
  const stockAt = (daysAgo: number) => at(now.getTime() - daysAgo * 24 * HOUR, cashier);
  const supplies: [string, SupplyUnit, number, number, number, string, number][] = [
    ['Sabun cair', 'liter', 500, 2000, 350, 'Untuk mesin cuci', 12_000],
    ['Pewangi', 'bottle', 300, 200, 0, '', 25_000],
    ['Tabung gas pengering', 'cylinder', 100, 100, 0, 'Untuk pengering', 22_000],
    ['Plastik kemasan', 'pack', 1000, 4000, 0, '', 15_000],
    ['Deterjen bubuk', 'kg', 200, 500, 500, '', 18_000],
  ];
  for (const [name, unit, lowAt, incoming, used, note, unitCost] of supplies) {
    const id = randomUUID();
    await createSupply(stockAt(6), { id, name, unit, lowAt, note, unitCost });
    if (incoming) await moveSupply(stockAt(6), id, { id: randomUUID(), kind: 'in', qty: incoming, note: '', unitCost });
    if (used) await moveSupply(stockAt(1), id, { id: randomUUID(), kind: 'out', qty: used, note: '' });
  }

  const planned = SEEDS.map((seed) => {
    const lines = seed.items.map(([name, qty]) => ({ serviceId: services.find((s) => s.name === name)!.id, qtyCenti: Math.round(qty * 100) }));
    const priced = priceLines(lines, seed.speed, services);
    if (!priced.ok) throw new Error(`Data demo salah: ${priced.error}`);
    const longest = Math.max(...priced.lines.map((l) => l.hours));
    // Tenggat dihitung server dari jam terima, jadi jam terimanya yang dimundurkan.
    const received = new Date(Math.min(now.getTime() - 20 * 60_000, now.getTime() + (seed.dueIn - longest) * 3_600_000));
    return { seed, lines, received, total: sumAmounts(priced.lines) };
  }).sort((a, b) => a.received.getTime() - b.received.getTime());

  for (const { seed, lines, received, total } of planned) {
    const id = randomUUID();
    await createOrder(at(received.getTime(), cashier, received.getTime() + (seed.offline ? 2 * HOUR : 0)), {
      id,
      customer: people[seed.who],
      speed: seed.speed,
      lines,
      contents: { ...EMPTY_CONTENTS, ...seed.contents },
      note: seed.note ?? '',
      expectedTotal: total,
      payment: null,
    });
    const paid = seed.paid === 'full' ? total : seed.paid;
    if (paid) await addPayment(at(received.getTime() + 60_000, cashier), id, { id: randomUUID(), method: seed.method ?? 'cash', amount: paid });
    if (seed.photo && config.photoDir) await addPhoto(at(received.getTime() + 90_000, cashier), config.photoDir, id, randomUUID(), readFileSync(path.join(import.meta.dirname, 'demo-foto.jpg')));
    if (seed.cancelled) {
      await cancelOrder(at(received.getTime() + HOUR, cashier), id, { eventId: randomUUID(), reason: seed.cancelled.reason });
      if (seed.cancelled.returned) await addRefund(at(received.getTime() + HOUR + 60_000, cashier), id, { id: randomUUID(), method: seed.method ?? 'cash', amount: paid, reason: seed.cancelled.reason });
    }

    const target = STAGES.indexOf(seed.stage);
    const reached = now.getTime() - (seed.since ?? 5 / 60) * HOUR;
    const step = (reached - received.getTime()) / Math.max(1, target);
    for (let i = 0; i < target; i++) {
      await changeStage(at(received.getTime() + step * (i + 1), courier), id, { eventId: randomUUID(), from: STAGES[i], to: STAGES[i + 1] });
    }
    if (seed.contacted) await recordContact(at(now.getTime() - seed.contacted * HOUR, cashier), id, { eventId: randomUUID(), about: 'ready' });
  }
  await seedOnline(demo, config);
}

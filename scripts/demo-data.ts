/**
 * Data contoh fiktif untuk mode demo. Nomornya memakai pola 0800-0000-xxxx yang bukan nomor HP siapa pun:
 * tombol Kirim Nota tetap bisa dicoba, tetapi tidak ada orang yang bisa menerima pesannya.
 * Pesanannya dibuat lewat fungsi server yang sama dengan aplikasi, hanya jamnya dimundurkan.
 */
import { randomUUID } from 'node:crypto';
import { DEMO_ACCOUNTS } from '../shared/demo';
import { EMPTY_CONTENTS, STAGES, type Contents, type Speed, type Stage } from '../shared/domain';
import { priceLines, sumAmounts } from '../shared/pricing';
import { SERVICE_PRESETS } from '../shared/presets';
import type { Db } from '../server/db';
import { addPayment, changeStage, createOrder } from '../server/orders';
import { recordPrice } from '../server/prices';
import { hashPin, type PinConfig } from '../server/security/pin';

interface Seed {
  who: number;
  speed: Speed;
  stage: Stage;
  /** Jam dari sekarang sampai tenggat; negatif = sudah lewat. */
  dueIn: number;
  items: [name: string, qty: number][];
  paid: number | 'full';
  note?: string;
  contents?: Partial<Contents>;
}

const PEOPLE = ['Bu Melati', 'Pak Bima', 'Kak Nara', 'Bu Kenanga', 'Mas Raka', 'Mbak Tiara', 'Pak Surya', 'Kak Damar'];

const SEEDS: Seed[] = [
  { who: 5, speed: 'regular', stage: 'picked_up', dueIn: -28, items: [['Cuci setrika', 3.5]], paid: 'full' },
  { who: 1, speed: 'regular', stage: 'ready', dueIn: -20, items: [['Bed cover', 2]], paid: 0 },
  { who: 0, speed: 'regular', stage: 'ironing', dueIn: -5, items: [['Cuci setrika', 4.5]], paid: 0, note: 'Pisahkan baju putih', contents: { tops: 12, bottoms: 5, underwear: 8, others: 4, othersNote: 'kaos kaki 3, scarf 1' } },
  { who: 2, speed: 'regular', stage: 'ready', dueIn: -2, items: [['Cuci setrika', 3], ['Bed cover', 1]], paid: 20_000, contents: { tops: 9, bottoms: 4, underwear: 6, others: 2, othersNote: 'kaos kaki' } },
  { who: 4, speed: 'regular', stage: 'ironing', dueIn: 2, items: [['Cuci sepatu', 1], ['Cuci setrika', 2]], paid: 0, contents: { tops: 7, bottoms: 3, others: 1, othersNote: 'jaket' } },
  { who: 5, speed: 'regular', stage: 'washing', dueIn: 26, items: [['Karpet', 6]], paid: 45_000, note: 'Ada noda kopi di sudut' },
  { who: 6, speed: 'regular', stage: 'received', dueIn: 45, items: [['Cuci setrika', 6]], paid: 0 },
  { who: 1, speed: 'express', stage: 'washing', dueIn: 22, items: [['Jas / blazer', 2]], paid: 'full' },
  { who: 3, speed: 'express', stage: 'drying', dueIn: 1, items: [['Cuci lipat', 5]], paid: 'full', contents: { tops: 15, bottoms: 6, underwear: 10 } },
  { who: 7, speed: 'express', stage: 'received', dueIn: 5, items: [['Cuci lipat', 2.5]], paid: 'full', contents: { tops: 8, bottoms: 3, underwear: 5 } },
];

export async function seedDemo(db: Db, config: PinConfig, now = new Date()): Promise<void> {
  const branchId = randomUUID();
  await db.shop.create({ data: { id: 1, name: 'Laundry Contoh', demo: true } });
  await db.branch.create({ data: { id: branchId, name: 'Laundry Contoh', address: 'Jl. Contoh No. 1', phone: '0800-0000-0000', timezone: 'Asia/Makassar', lastTagNo: 127 } });

  const accounts: string[] = [];
  for (const [i, { pin, ...person }] of DEMO_ACCOUNTS.entries()) {
    const id = randomUUID();
    accounts.push(id);
    await db.account.create({
      data: { id, ...person, pinHash: await hashPin(pin, config), createdAt: new Date(now.getTime() - 60_000 + i), branches: { create: { branchId } } },
    });
  }
  const [, cashier, courier] = accounts;

  await db.service.createMany({ data: SERVICE_PRESETS.map(({ common: _, ...s }, position) => ({ id: randomUUID(), ...s, position })) });
  const services = await db.service.findMany();
  await db.$transaction(async (tx) => {
    for (const service of services) await recordPrice(tx, service.id);
  });
  const people = PEOPLE.map((name, i) => ({ id: randomUUID(), name: `${name} (contoh)`, phone: `0800-0000-00${String(i + 1).padStart(2, '0')}` }));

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
    const at = (ms: number, accountId: string) => ({ db, branchId, accountId, now: new Date(ms) });
    await createOrder(at(received.getTime(), cashier), {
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
    if (paid) await addPayment(at(received.getTime() + 60_000, cashier), id, { id: randomUUID(), method: 'cash', amount: paid });

    const target = STAGES.indexOf(seed.stage);
    const step = (now.getTime() - 5 * 60_000 - received.getTime()) / Math.max(1, target);
    for (let i = 0; i < target; i++) {
      await changeStage(at(received.getTime() + step * (i + 1), courier), id, { eventId: randomUUID(), from: STAGES[i], to: STAGES[i + 1] });
    }
  }
}

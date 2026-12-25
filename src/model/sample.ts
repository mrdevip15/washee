/** SEMUA isi berkas ini data contoh fiktif. Nomor HP memakai pola palsu 0800-0000-xxxx. */
import type { Customer, Order, OrderLine, Service, Speed, Staff, Stage } from './types';
import { STAGES } from './types';
import { stageLabel } from './format';

export const BRANCH = { id: 'cab-contoh', name: 'Cabang Contoh', address: 'Jl. Contoh No. 1' };

export const STAFF: (Staff & { pin: string })[] = [
  { id: 'stf-1', name: 'Sari', role: 'owner', jobTitle: 'Owner', branchIds: [BRANCH.id], pin: '1111' },
  { id: 'stf-2', name: 'Dedi', role: 'admin', jobTitle: 'Admin · kasir', branchIds: [BRANCH.id], pin: '2222' },
  { id: 'stf-3', name: 'Yoga', role: 'admin', jobTitle: 'Admin · kurir', branchIds: [BRANCH.id], pin: '3333' },
];

export const SERVICES: Service[] = [
  { id: 'svc-kiloan', name: 'Cuci setrika', unit: 'kg', price: { reguler: 8000, express: 13000 }, hours: { reguler: 48, express: 8 } },
  { id: 'svc-lipat', name: 'Cuci lipat', unit: 'kg', price: { reguler: 6000, express: 10000 }, hours: { reguler: 48, express: 6 } },
  { id: 'svc-jas', name: 'Jas / blazer', unit: 'item', price: { reguler: 25000, express: 40000 }, hours: { reguler: 72, express: 24 } },
  { id: 'svc-bedcover', name: 'Bed cover', unit: 'item', price: { reguler: 30000, express: 45000 }, hours: { reguler: 72, express: 24 } },
  { id: 'svc-sepatu', name: 'Cuci sepatu', unit: 'item', price: { reguler: 35000, express: 50000 }, hours: { reguler: 72, express: 24 } },
  { id: 'svc-karpet', name: 'Karpet', unit: 'm2', price: { reguler: 15000, express: 25000 }, hours: { reguler: 96, express: 48 } },
];

const stamp = () => ({ branchId: BRANCH.id, syncStatus: 'lokal' as const });

export function sampleData(now = new Date()): { customers: Customer[]; orders: Order[] } {
  const at = (hours: number) => new Date(now.getTime() + hours * 3_600_000).toISOString();

  // Tenggat "hari ini" tidak boleh lompat ke besok saat preview dibuka malam hari.
  const endOfDay = new Date(now);
  endOfDay.setHours(23, 45, 0, 0);
  const dueTime = (hours: number) =>
    hours > 0 && hours <= 12 && now < endOfDay ? new Date(Math.min(Date.parse(at(hours)), endOfDay.getTime())).toISOString() : at(hours);

  const customers: Customer[] = [
    'Bu Melati',
    'Pak Bima',
    'Kak Nara',
    'Bu Kenanga',
    'Mas Raka',
    'Mbak Tiara',
    'Pak Surya',
    'Kak Damar',
  ].map((name, i) => ({
    ...stamp(),
    id: `cus-${i + 1}`,
    name: `${name} (contoh)`,
    phone: `0800-0000-00${String(i + 1).padStart(2, '0')}`,
    createdAt: at(-900),
    updatedAt: at(-900),
  }));

  const line = (serviceId: string, qty: number, speed: Speed): OrderLine => {
    const s = SERVICES.find((x) => x.id === serviceId)!;
    return { serviceId, name: s.name, unit: s.unit, qty, price: s.price[speed] };
  };

  type Seed = [tag: number, cus: number, speed: Speed, stage: Stage, dueIn: number, items: [string, number][], paid: number | 'lunas', note?: string, contents?: [baju: number, celana: number, dalam: number, lain: number, otherNote?: string]];
  const seeds: Seed[] = [
    [131, 1, 'reguler', 'setrika', -5, [['svc-kiloan', 4.5]], 0, 'Pisahkan baju putih', [12, 5, 8, 4, 'kaos kaki 3, scarf 1']],
    [132, 2, 'express', 'cuci', -1.5, [['svc-jas', 2]], 'lunas'],
    [133, 3, 'reguler', 'siap', -2, [['svc-kiloan', 3], ['svc-bedcover', 1]], 20000, '', [9, 4, 6, 2, 'kaos kaki']],
    [134, 4, 'express', 'kering', 2, [['svc-lipat', 5]], 'lunas', '', [15, 6, 10, 0]],
    [135, 5, 'reguler', 'setrika', 4, [['svc-sepatu', 1], ['svc-kiloan', 2]], 0, '', [7, 3, 0, 1, 'jaket']],
    [136, 6, 'reguler', 'cuci', 26, [['svc-karpet', 6]], 45000, 'Ada noda kopi di sudut'],
    [137, 7, 'reguler', 'diterima', 45, [['svc-kiloan', 6]], 0],
    [138, 8, 'express', 'diterima', 7, [['svc-lipat', 2.5]], 'lunas', '', [8, 3, 5, 0]],
    [129, 2, 'reguler', 'siap', -20, [['svc-bedcover', 2]], 0],
    [128, 6, 'reguler', 'diambil', -28, [['svc-kiloan', 3.5]], 'lunas'],
  ];

  const orders = seeds.map(([tag, cus, speed, stage, dueIn, items, paid, note, contents]): Order => {
    const [baju = 0, celana = 0, dalam = 0, lain = 0, otherNote = ''] = contents ?? [];
    const lines = items.map(([id, qty]) => line(id, qty, speed));
    const total = lines.reduce((s, l) => s + Math.round(l.qty * l.price), 0);
    const amount = paid === 'lunas' ? total : paid;
    const createdAt = at(dueIn - (speed === 'express' ? 8 : 48));
    const createdSafe = new Date(createdAt) > now ? at(-1) : createdAt;
    return {
      ...stamp(),
      id: `ord-${tag}`,
      tagNo: tag,
      customerId: `cus-${cus}`,
      speed,
      lines,
      contents: { counts: { baju, celana, dalam, lain }, otherNote },
      stage,
      dueAt: dueTime(dueIn),
      note: note ?? '',
      createdAt: createdSafe,
      updatedAt: createdSafe,
      payments: amount ? [{ id: `pay-${tag}`, method: 'tunai', amount, at: createdSafe, byStaffId: 'stf-2' }] : [],
      history: [
        { id: `log-${tag}-1`, at: createdSafe, byStaffId: 'stf-2', text: 'Pesanan diterima' },
        ...(STAGES.indexOf(stage) > 0
          ? [{ id: `log-${tag}-2`, at: at(-0.5), byStaffId: 'stf-3', text: `Tahap diubah ke ${stageLabel[stage]}` }]
          : []),
      ],
    };
  });

  return { customers, orders };
}

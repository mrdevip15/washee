import { GARMENTS, type Contents, type Garment, type Order, type Rupiah, type Stage, type Unit } from './types';

const money = new Intl.NumberFormat('id-ID');
export const rp = (value: Rupiah) => `Rp${money.format(value)}`;
export const num = (value: number) => money.format(value);

export const unitLabel: Record<Unit, string> = { kg: 'kg', item: 'pcs', m2: 'm²' };

export const stageLabel: Record<Stage, string> = {
  diterima: 'Diterima',
  cuci: 'Cuci',
  kering: 'Kering',
  setrika: 'Setrika',
  siap: 'Siap',
  diambil: 'Diambil',
};

export const garmentLabel: Record<Garment, string> = {
  baju: 'Baju',
  celana: 'Celana',
  dalam: 'Pakaian dalam',
  lain: 'Lain-lain',
};

export const contentsTotal = (c: Contents) => GARMENTS.reduce((s, g) => s + c.counts[g], 0);

/** Kategori yang terisi saja; catatan ikut di label "Lain-lain". */
export const contentsLines = (c: Contents) =>
  GARMENTS.filter((g) => c.counts[g] > 0).map((g) => ({
    label: g === 'lain' && c.otherNote ? `${garmentLabel.lain} (${c.otherNote})` : garmentLabel[g],
    qty: c.counts[g],
  }));

/** Kalimat jejak perubahan, atau null bila isinya sama. */
export function contentsChange(before: Contents, after: Contents): string | null {
  const parts = GARMENTS.filter((g) => before.counts[g] !== after.counts[g]).map(
    (g) => `${garmentLabel[g]} ${before.counts[g]} → ${after.counts[g]}`,
  );
  if (before.otherNote !== after.otherNote) parts.push(`catatan lain-lain "${before.otherNote || '-'}" → "${after.otherNote || '-'}"`);
  return parts.length ? `Isi cucian diubah: ${parts.join(', ')}` : null;
}

/** Warna tag per tahap: keluarga kuning, pink, hijau. Nama tahap selalu ikut ditulis. */
export const stageColor: Record<Stage, string> = {
  diterima: '#ffd75e',
  cuci: '#ffa3c4',
  kering: '#ffbd9b',
  setrika: '#ece36a',
  siap: '#8fdc9b',
  diambil: '#d9d3c7',
};

export const orderTotal = (o: Pick<Order, 'lines'>) => o.lines.reduce((s, l) => s + Math.round(l.qty * l.price), 0);
export const orderPaid = (o: Pick<Order, 'payments'>) => o.payments.reduce((s, p) => s + p.amount, 0);
export const orderDue = (o: Pick<Order, 'lines' | 'payments'>) => Math.max(0, orderTotal(o) - orderPaid(o));

export const tagNumber = (n: number) => String(n).padStart(4, '0');

export const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

export function when(iso: string, now = new Date()) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, now)) return `Hari ini ${time}`;
  if (sameDay(d, tomorrow)) return `Besok ${time}`;
  if (sameDay(d, yesterday)) return `Kemarin ${time}`;
  return `${d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short' })} ${time}`;
}

/** Tanggal lengkap untuk nota: tetap benar walau dibaca besok (tidak memakai "Hari ini"). */
export function dateTime(iso: string) {
  const d = new Date(iso);
  const date = d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  return `${date} ${d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`;
}

export const isOpen = (o: Order) => !o.cancelledAt && o.stage !== 'diambil';
export const isLate = (o: Order, now = new Date()) => isOpen(o) && o.stage !== 'siap' && new Date(o.dueAt) < now;

export const summary = (o: Order) => o.lines.map((l) => `${num(l.qty)} ${unitLabel[l.unit]} ${l.name}`).join(' · ');

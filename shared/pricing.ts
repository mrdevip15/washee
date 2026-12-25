/**
 * Hitungan uang dan tenggat. Server adalah penentunya; web memakai fungsi yang sama hanya untuk pratinjau.
 * Semua angka integer: rupiah penuh, jumlah dalam perseratus (450 = 4,5 kg), lama dalam jam.
 */
import type { Speed, Unit } from './domain';

export interface PricedService {
  id: string;
  name: string;
  nameEn: string;
  unit: Unit;
  priceRegular: number;
  hoursRegular: number;
  priceExpress: number | null;
  hoursExpress: number | null;
  active: boolean;
}

export interface PricedLine {
  serviceId: string;
  name: string;
  nameEn: string;
  unit: Unit;
  qtyCenti: number;
  price: number;
  hours: number;
  amount: number;
}

export interface LineInput {
  serviceId: string;
  qtyCenti: number;
}

export type PricingError = 'SERVICE_NOT_FOUND' | 'SERVICE_INACTIVE' | 'EXPRESS_NOT_AVAILABLE' | 'WHOLE_ITEMS_ONLY' | 'TOTAL_TOO_LARGE';

export const MAX_TOTAL = 1_000_000_000;

/** Dibulatkan ke rupiah terdekat; setengah naik. */
export const lineAmount = (qtyCenti: number, price: number) => Math.round((qtyCenti * price) / 100);

export const sumAmounts = (lines: { amount: number }[]) => lines.reduce((sum, l) => sum + l.amount, 0);

/**
 * Memberi harga pada baris pesanan.
 * Saat mengubah pesanan, layanan yang sudah ada dengan kecepatan yang sama tetap memakai harga lamanya.
 */
export function priceLines(
  input: LineInput[],
  speed: Speed,
  services: PricedService[],
  before?: { speed: Speed; lines: PricedLine[] },
): { ok: true; lines: PricedLine[]; total: number } | { ok: false; error: PricingError } {
  const lines: PricedLine[] = [];
  for (const { serviceId, qtyCenti } of input) {
    const kept = before?.speed === speed ? before.lines.find((l) => l.serviceId === serviceId) : undefined;
    let base: Omit<PricedLine, 'qtyCenti' | 'amount'>;
    if (kept) {
      base = { serviceId, name: kept.name, nameEn: kept.nameEn, unit: kept.unit, price: kept.price, hours: kept.hours };
    } else {
      const service = services.find((s) => s.id === serviceId);
      if (!service) return { ok: false, error: 'SERVICE_NOT_FOUND' };
      // Layanan yang sudah diarsipkan masih boleh dipakai oleh pesanan yang memang memuatnya.
      if (!service.active && !before?.lines.some((l) => l.serviceId === serviceId)) return { ok: false, error: 'SERVICE_INACTIVE' };
      const price = speed === 'express' ? service.priceExpress : service.priceRegular;
      const hours = speed === 'express' ? service.hoursExpress : service.hoursRegular;
      if (price === null || hours === null) return { ok: false, error: 'EXPRESS_NOT_AVAILABLE' };
      base = { serviceId, name: service.name, nameEn: service.nameEn, unit: service.unit, price, hours };
    }
    if (base.unit === 'item' && qtyCenti % 100 !== 0) return { ok: false, error: 'WHOLE_ITEMS_ONLY' };
    lines.push({ ...base, qtyCenti, amount: lineAmount(qtyCenti, base.price) });
  }
  const total = sumAmounts(lines);
  if (total > MAX_TOTAL) return { ok: false, error: 'TOTAL_TOO_LARGE' };
  return { ok: true, lines, total };
}

/** Tenggat mengikuti layanan yang paling lama. */
export const dueFrom = (receivedAt: Date, lines: { hours: number }[]) =>
  new Date(receivedAt.getTime() + Math.max(0, ...lines.map((l) => l.hours)) * 3_600_000);

const workKey = (speed: Speed, lines: PricedLine[]) =>
  [speed, ...lines.map((l) => `${l.serviceId}:${l.qtyCenti}:${l.price}`).sort()].join('|');

/** Layanan, jumlah, harga, dan kecepatannya persis sama. */
export const sameWork = (a: { speed: Speed; lines: PricedLine[] }, b: { speed: Speed; lines: PricedLine[] }) =>
  workKey(a.speed, a.lines) === workKey(b.speed, b.lines);

/** "4,5" atau "4.5" menjadi 450. Null bila bukan angka wajar (maksimal 2 angka di belakang koma). */
export function parseQty(text: string): number | null {
  const match = /^(\d{1,4})(?:[.,](\d{0,2}))?$/.exec(text.trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

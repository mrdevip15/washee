/**
 * Dari jumlah baris pesanan ke yang harus dibayar: dikurangi kg yang dibayar paket, lalu potongan promo, lalu ditambah
 * ongkos. Server penentunya; web memakai fungsi yang sama untuk pratinjau.
 */
import { isChargedTrip, type BookingStatus, type PromoKind, type Speed, type TripKind, type TripStatus } from './domain';
import { lineAmount, sumAmounts, type PricedLine } from './pricing';

/** Sekian kg dari satu layanan dibayar dengan paket. */
export interface Cover {
  serviceId: string;
  qtyCenti: number;
}

export interface PromoRule {
  code: string;
  kind: PromoKind;
  value: number;
  maxDiscount: number | null;
  minSpend: number;
  startsOn: string;
  endsOn: string | null;
  active: boolean;
}

export interface OwnedPackage {
  id: string;
  serviceId: string;
  leftCenti: number;
  expiresAt: string | null;
}

export interface Charge {
  subtotal: number;
  covered: number;
  discount: number;
  fee: number;
  total: number;
}

/** Nilai kg yang dibayar paket, memakai harga baris yang sama. */
export const coverAmount = (line: PricedLine, qtyCenti: number) => (qtyCenti === line.qtyCenti ? line.amount : lineAmount(qtyCenti, line.price));

export const discountOf = (base: number, promo: Pick<PromoRule, 'kind' | 'value' | 'maxDiscount'>) =>
  Math.min(base, promo.kind === 'amount' ? promo.value : Math.min(Math.floor((base * promo.value) / 100), promo.maxDiscount ?? Infinity));

export function chargeOf(lines: PricedLine[], { cover = [], promo = null, fee = 0 }: { cover?: Cover[]; promo?: Pick<PromoRule, 'kind' | 'value' | 'maxDiscount'> | null; fee?: number }): Charge {
  const subtotal = sumAmounts(lines);
  const covered = lines.reduce((sum, l) => sum + coverAmount(l, cover.find((c) => c.serviceId === l.serviceId)?.qtyCenti ?? 0), 0);
  const discount = promo ? discountOf(subtotal - covered, promo) : 0;
  return { subtotal, covered, discount, fee, total: subtotal - covered - discount + fee };
}

/** Paket hanya untuk layanan kiloan dengan kecepatan reguler. */
export const canCover = (line: Pick<PricedLine, 'unit'>, speed: Speed) => line.unit === 'kg' && speed === 'regular';

export const isUsable = (p: Pick<OwnedPackage, 'leftCenti' | 'expiresAt'>, at: Date) => p.leftCenti > 0 && (!p.expiresAt || new Date(p.expiresAt) > at);

/** Sebanyak mungkin kg yang bisa dibayar paket. `used`: kg yang sudah dipakai pesanan ini sendiri. */
export function bestCover(lines: PricedLine[], speed: Speed, packages: OwnedPackage[], at: Date, used: Cover[] = []): Cover[] {
  return lines.flatMap((line) => {
    if (!canCover(line, speed)) return [];
    const left = packages.filter((p) => p.serviceId === line.serviceId && isUsable(p, at)).reduce((sum, p) => sum + p.leftCenti, 0);
    const qtyCenti = Math.min(line.qtyCenti, left + (used.find((c) => c.serviceId === line.serviceId)?.qtyCenti ?? 0));
    return qtyCenti > 0 ? [{ serviceId: line.serviceId, qtyCenti }] : [];
  });
}

export type PromoProblem = 'PROMO_NOT_ACTIVE' | 'PROMO_MIN_SPEND';

/** `day`: hari menurut zona waktu cabang. Batas pemakaian hanya bisa diperiksa server. */
export function promoProblem(promo: PromoRule, day: string, base: number): PromoProblem | null {
  if (!promo.active || day < promo.startsOn || (promo.endsOn !== null && day > promo.endsOn)) return 'PROMO_NOT_ACTIVE';
  return base < promo.minSpend ? 'PROMO_MIN_SPEND' : null;
}

/**
 * Ongkos yang ikut ditagih saat permintaan dari rumah menjadi pesanan. Jemputan yang gagal tidak dihitung: cuciannya
 * jelas sampai dengan cara lain.
 */
export function bookingFee(booking: { status: BookingStatus; delivery: boolean; tripFee: number }, trips: { kind: TripKind; status: TripStatus; fee: number }[]): number {
  const planned = trips.filter((t) => isChargedTrip(t.status) && !(t.kind === 'pickup' && t.status === 'failed')).reduce((sum, t) => sum + t.fee, 0);
  return planned + (booking.status === 'new' && booking.delivery ? booking.tripFee : 0);
}

export const promoCode = (text: string) => text.trim().toUpperCase();
export const PROMO_CODE_PATTERN = /^[A-Z0-9]{3,24}$/;

/** Poin untuk uang yang benar-benar dibayar pada pesanan yang sudah diambil. */
export const pointsFor = (paid: number, every: number) => Math.floor(Math.max(0, paid) / every);

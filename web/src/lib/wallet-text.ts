import type { PromoDto, WalletEntryDto } from '../../../shared/api';
import type { Dictionary, Formatters } from '../../../shared/i18n';

/** Perubahan satu baris buku saldo, misalnya "+Rp50.000" atau "-3 kg". */
export function changeText(e: Pick<WalletEntryDto, 'balance' | 'points' | 'pointHold' | 'qtyCenti'>, t: Dictionary, f: Formatters): string {
  const sign = (n: number) => (n > 0 ? '+' : '-');
  return [
    ...(e.balance ? [`${sign(e.balance)}${f.money(Math.abs(e.balance))}`] : []),
    ...(e.points ? [`${sign(e.points)}${t.wallet.points(f.int(Math.abs(e.points)))}`] : []),
    ...(e.pointHold ? [t.wallet.holdChange(`${sign(e.pointHold)}${f.int(Math.abs(e.pointHold))}`)] : []),
    ...(e.qtyCenti ? [`${sign(e.qtyCenti)}${f.qty(Math.abs(e.qtyCenti))} kg`] : []),
  ].join(' · ');
}

/** "10%, paling banyak Rp15.000 · minimal Rp30.000" */
export const promoValueText = (p: Pick<PromoDto, 'kind' | 'value' | 'maxDiscount' | 'minSpend'>, t: Dictionary, f: Formatters) =>
  [
    p.kind === 'amount' ? t.promo.off(f.money(p.value)) : p.maxDiscount ? t.promo.percentUpTo(p.value, f.money(p.maxDiscount)) : t.promo.off(`${p.value}%`),
    ...(p.minSpend ? [t.promo.minimum(f.money(p.minSpend))] : []),
  ].join(' · ');

import type { OrderDto } from '../../../shared/api';
import type { Formatters } from '../../../shared/i18n';
import { chargeRows } from '../../../shared/nota';
import { useT } from '../state/language';

/** Subtotal, potongan paket dan promo, serta ongkos, di atas baris total. */
export function ChargeRows({ of, f }: { of: Pick<OrderDto, 'subtotal' | 'covered' | 'discount' | 'fee' | 'promoCode'>; f: Formatters }) {
  const t = useT();
  return chargeRows(of, t, f).map((r) => (
    <div className="receipt-row" key={r.label}>
      <span>{r.label}</span>
      <span>{r.value}</span>
    </div>
  ));
}

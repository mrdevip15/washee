import type { OrderDto } from '../../../shared/api';
import type { Formatters, Dictionary } from '../../../shared/i18n';
import { localName } from '../../../shared/i18n';
import type { Lang } from '../../../shared/domain';
import { dueOf, owedBackOf } from '../../../shared/money';
import { chargeRows, type NotaOrder } from '../../../shared/nota';
import { green, red } from './theme';

/** Layanan, potongan, dan uangnya sebagai baris rincian; dipakai layar staf dan layar pelanggan. */
export function orderFacts(order: NotaOrder & Partial<Pick<OrderDto, 'paidByBalance'>>, t: Dictionary, f: Formatters, lang: Lang) {
  const due = dueOf(order);
  const back = owedBackOf(order);
  const charge = chargeRows(order, t, f);
  const got = order.paid + order.refunded;
  return [
    ...order.lines.map((l) => ({
      label: (
        <>
          {f.qty(l.qtyCenti)} {t.units[l.unit]} {localName(l, lang)}
          <small style={{ display: 'block' }}>{t.service.per(f.money(l.price), t.units[l.unit])}</small>
        </>
      ),
      value: f.money(l.amount),
    })),
    ...charge,
    ...(order.lines.length > 1 || charge.length > 0 ? [{ label: t.order.total, value: f.money(order.total), strong: true }] : []),
    ...(got > 0 && (due > 0 || back > 0 || order.refunded > 0) ? [{ label: t.order.paid, value: f.money(got) }] : []),
    ...(order.paidByBalance ? [{ label: t.order.fromBalance, value: f.money(order.paidByBalance) }] : []),
    ...(order.refunded > 0 ? [{ label: t.order.refunded, value: f.money(order.refunded) }] : []),
    ...(back > 0 ? [{ label: t.order.owedBack, value: f.money(back), color: red }] : []),
    ...(due > 0 ? [{ label: t.order.remaining, value: f.money(due), color: red }] : []),
    ...(due === 0 && back === 0 && !order.cancelledAt ? [{ label: t.order.status, value: t.order.fullyPaid, color: green }] : []),
  ];
}

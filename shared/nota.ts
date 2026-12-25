/** Isi nota: satu sumber untuk pratinjau di layar dan teks WhatsApp, supaya keduanya selalu sama. */
import type { BranchDto, CustomerDto, OrderDto } from './api';
import { countPieces, GARMENTS, type Contents, type Lang } from './domain';
import { DICTIONARIES, formatters, localName, tagNumber } from './i18n';

export const isLate = (o: Pick<OrderDto, 'stage' | 'dueAt' | 'cancelledAt'>, now: Date) =>
  !o.cancelledAt && o.stage !== 'ready' && o.stage !== 'picked_up' && new Date(o.dueAt) < now;

/** Kategori yang terisi saja; catatan ikut di label "Lain-lain". */
export const contentsRows = (c: Contents, lang: Lang) =>
  GARMENTS.filter((g) => c[g] > 0).map((g) => ({
    garment: g,
    label: g === 'others' && c.othersNote ? `${DICTIONARIES[lang].garments.others} (${c.othersNote})` : DICTIONARIES[lang].garments[g],
    qty: c[g],
  }));

export interface NotaRow {
  label: string;
  value: string;
}

export interface Nota {
  shopName: string;
  address: string;
  demoMark: string | null;
  tag: string;
  greeting: string;
  dates: NotaRow[];
  servicesTitle: string;
  services: { label: string; detail: string; amount: string }[];
  contents: { title: string; total: string; rows: { label: string; qty: number }[] } | null;
  total: NotaRow;
  paid: NotaRow;
  balance: NotaRow;
  thanks: string;
}

interface NotaInput {
  order: OrderDto;
  customer: CustomerDto;
  branch: BranchDto;
  shopName: string;
  demo: boolean;
  lang: Lang;
  now: Date;
}

export function buildNota({ order, customer, branch, shopName, demo, lang, now }: NotaInput): Nota {
  const t = DICTIONARIES[lang];
  const f = formatters(lang, branch.timezone);
  const due = order.total - order.paid;
  const pieces = countPieces(order.contents);
  const late = isLate(order, now);
  // Perkiraan selesai hanya ditulis selama masih berguna: belum siap dan belum lewat.
  const showEstimate = !late && order.stage !== 'ready' && order.stage !== 'picked_up';

  return {
    shopName,
    address: branch.address,
    demoMark: demo ? t.nota.demoMark : null,
    tag: tagNumber(order.tagNo),
    greeting: t.nota.greeting(customer.name, late ? t.nota.late : t.nota.status[order.stage]),
    dates: [
      { label: t.nota.received, value: f.dateTime(order.receivedAt) },
      ...(showEstimate ? [{ label: t.nota.estimate, value: f.dateTime(order.dueAt) }] : []),
    ],
    servicesTitle: t.nota.services(t.speeds[order.speed]),
    services: order.lines.map((l) => ({
      label: localName(l, lang),
      detail: `${f.qty(l.qtyCenti)} ${t.units[l.unit]} × ${f.money(l.price)}`,
      amount: f.money(l.amount),
    })),
    contents: pieces ? { title: t.nota.contents, total: t.pieces(pieces), rows: contentsRows(order.contents, lang) } : null,
    total: { label: t.nota.total, value: f.money(order.total) },
    paid: { label: t.nota.paid, value: f.money(order.paid) },
    balance: due > 0 ? { label: t.nota.remaining, value: f.money(due) } : { label: t.nota.status_, value: t.nota.fullyPaid },
    thanks: t.nota.thanks(shopName),
  };
}

export function notaText(nota: Nota, lang: Lang): string {
  const row = (r: NotaRow) => `${r.label}: ${r.value}`;
  return [
    `*${nota.shopName}*`,
    nota.address,
    ...(nota.demoMark ? [`_${nota.demoMark}_`] : []),
    '',
    nota.greeting,
    '',
    `${DICTIONARIES[lang].nota.tagNo}: *${nota.tag}*`,
    ...nota.dates.map(row),
    '',
    `*${nota.servicesTitle}*`,
    ...nota.services.map((s) => `- ${s.label}: ${s.detail} = ${s.amount}`),
    '',
    ...(nota.contents ? [`*${nota.contents.title}: ${nota.contents.total}*`, ...nota.contents.rows.map((r) => `- ${r.label}: ${r.qty}`), ''] : []),
    `${nota.total.label}: *${nota.total.value}*`,
    row(nota.paid),
    `${nota.balance.label}: *${nota.balance.value}*`,
    '',
    nota.thanks,
  ].join('\n');
}

/** Isi nota: satu sumber untuk pratinjau di layar dan teks WhatsApp, supaya keduanya selalu sama. */
import type { BranchDto, CustomerDto, OrderDto } from './api';
import { countPieces, GARMENTS, type ContactKind, type Contents, type Lang } from './domain';
import { DICTIONARIES, formatters, localName, type Dictionary, type Formatters } from './i18n';
import { dueOf, owedBackOf } from './money';
import { tagText } from './temp-code';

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

/** Dari jumlah layanan ke totalnya. Kosong bila tidak ada paket, promo, atau ongkos yang mengubahnya. */
export function chargeRows(o: Pick<OrderDto, 'subtotal' | 'covered' | 'discount' | 'fee'> & { promoCode: string | null }, t: Dictionary, f: Formatters): NotaRow[] {
  if (!o.covered && !o.discount && !o.fee) return [];
  return [
    { label: t.charge.subtotal, value: f.money(o.subtotal) },
    ...(o.covered ? [{ label: t.charge.covered, value: f.money(-o.covered) }] : []),
    ...(o.discount ? [{ label: t.charge.discount(o.promoCode ?? ''), value: f.money(-o.discount) }] : []),
    ...(o.fee ? [{ label: t.charge.fee, value: f.money(o.fee) }] : []),
  ];
}

export interface Nota {
  shopName: string;
  address: string;
  demoMark: string | null;
  /** Null = toko tidak memakai nomor tag. */
  tag: string | null;
  /** Pesanan belum sampai ke server: yang tertulis baru kode sementara, dan itu harus jelas bagi pembacanya. */
  tagPending: string | null;
  customer: string;
  greeting: string;
  dates: NotaRow[];
  servicesTitle: string;
  services: { label: string; detail: string; amount: string }[];
  contents: { title: string; total: string; rows: { label: string; qty: number }[] } | null;
  charge: NotaRow[];
  total: NotaRow;
  paid: NotaRow[];
  balance: NotaRow;
  /** Alamat halaman lacak, bila sudah bisa dibuka pelanggan. */
  track: string | null;
  /** Kalimat bayar QRIS. Kosong bila staf tidak memilihnya atau tagihan sudah lunas. */
  qrisLine: string | null;
  thanks: string;
}

/** Bagian pesanan yang tertulis di nota; halaman pelanggan juga hanya punya ini. */
export type NotaOrder = Pick<OrderDto, 'id' | 'tagNo' | 'speed' | 'stage' | 'lines' | 'contents' | 'subtotal' | 'covered' | 'discount' | 'fee' | 'total' | 'promoCode' | 'paid' | 'refunded' | 'receivedAt' | 'dueAt' | 'stageAt' | 'cancelledAt'>;

interface NotaInput {
  order: NotaOrder;
  customer: Pick<CustomerDto, 'name'>;
  branch: BranchDto;
  shopName: string;
  demo: boolean;
  lang: Lang;
  now: Date;
  track?: string | null;
  /** Tulis cara bayar QRIS: gambarnya menempel di atas teks, atau dibuka lewat tautan. Diabaikan bila tidak ada sisa tagihan. */
  qris?: 'image' | 'link' | 'phone';
  /** Toko memakai nomor tag. Tidak diisi = ya. */
  tags?: boolean;
}

export function buildNota({ order, customer, branch, shopName, demo, lang, now, track = null, qris, tags = true }: NotaInput): Nota {
  const t = DICTIONARIES[lang];
  const f = formatters(lang, branch.timezone);
  const due = dueOf(order);
  const back = owedBackOf(order);
  const pieces = countPieces(order.contents);
  const late = isLate(order, now);
  // Perkiraan selesai hanya ditulis selama masih berguna: belum siap dan belum lewat.
  const showEstimate = !order.cancelledAt && !late && order.stage !== 'ready' && order.stage !== 'picked_up';

  // wa.me hanya membawa teks. Tautan bayar memakai kunci lacak yang sama, tanpa menaruh isi QRIS di URL.
  const paymentLink = qris === 'phone' && !!due && !!track;
  const qrisLine = () => {
    if (!qris || !due) return null;
    if (qris === 'image') return t.nota.qrisInPicture;
    if (qris === 'phone') return paymentLink ? t.nota.qrisOnLink : null;
    return `${t.nota.qrisOnNota}${track ? ` ${t.nota.qrisOnLink}` : ''}`;
  };
  return {
    shopName,
    address: branch.address,
    demoMark: demo ? t.nota.demoMark : null,
    tag: tags ? tagText(order) : null,
    tagPending: tags && order.tagNo === null ? t.nota.tagPending : null,
    customer: customer.name,
    greeting: t.nota.greeting(customer.name, order.cancelledAt ? t.nota.cancelled : late ? t.nota.late : t.nota.status[order.stage]),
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
    charge: chargeRows(order, t, f),
    total: { label: t.nota.total, value: f.money(order.total) },
    paid: [
      { label: t.nota.paid, value: f.money(order.paid + order.refunded) },
      ...(order.refunded ? [{ label: t.nota.refunded, value: f.money(order.refunded) }] : []),
    ],
    balance: due ? { label: t.nota.remaining, value: f.money(due) } : back ? { label: t.nota.owedBack, value: f.money(back) } : { label: t.nota.status_, value: order.cancelledAt ? t.tag.cancelled : t.nota.fullyPaid },
    track: paymentLink ? `${track}/bayar` : track,
    qrisLine: qrisLine(),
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
    ...(nota.tag === null ? [] : [nota.tagPending ? `${DICTIONARIES[lang].nota.tagNo}: ${nota.tagPending} *${nota.tag}*` : `${DICTIONARIES[lang].nota.tagNo}: *${nota.tag}*`]),
    ...nota.dates.map(row),
    '',
    `*${nota.servicesTitle}*`,
    ...nota.services.map((s) => `- ${s.label}: ${s.detail} = ${s.amount}`),
    '',
    ...(nota.contents ? [`*${nota.contents.title}: ${nota.contents.total}*`, ...nota.contents.rows.map((r) => `- ${r.label}: ${r.qty}`), ''] : []),
    ...nota.charge.map(row),
    `${nota.total.label}: *${nota.total.value}*`,
    ...nota.paid.map(row),
    `${nota.balance.label}: *${nota.balance.value}*`,
    ...(nota.track || nota.qrisLine ? [''] : []),
    ...(nota.track ? [`${DICTIONARIES[lang].nota.track}: ${nota.track}`] : []),
    ...(nota.qrisLine ? [nota.qrisLine] : []),
    '',
    nota.thanks,
  ].join('\n');
}

/** Terakhir kali pelanggan dihubungi sejak cuciannya siap. */
export const lastContact = (order: Pick<OrderDto, 'events' | 'stageAt'>) =>
  order.events.findLast((e) => e.kind === 'contacted' && e.at >= order.stageAt);

/** Pertama kali mengabari siap; sesudahnya mengingatkan. */
export const contactKind = (order: Pick<OrderDto, 'events' | 'stageAt'>): Extract<ContactKind, 'ready' | 'reminder'> => (lastContact(order) ? 'reminder' : 'ready');

/** Pesan pendek untuk cucian yang siap atau belum diambil. */
export function readyText({ order, customer, branch, shopName, demo, lang, track = null, tags = true }: Omit<NotaInput, 'now'>, about: 'ready' | 'reminder'): string {
  const t = DICTIONARIES[lang].message;
  const f = formatters(lang, branch.timezone);
  const due = dueOf(order);
  return [
    ...(demo ? [`_${DICTIONARIES[lang].nota.demoMark}_`, ''] : []),
    about === 'ready' ? t.ready(customer.name, `*${shopName}*`) : t.reminder(customer.name, `*${shopName}*`, f.date(order.stageAt)),
    '',
    ...(!tags ? [] : [order.tagNo === null ? `${DICTIONARIES[lang].nota.tagNo}: ${DICTIONARIES[lang].nota.tagPending} *${tagText(order)}*` : `${DICTIONARIES[lang].nota.tagNo}: *${tagText(order)}*`]),
    due ? `${DICTIONARIES[lang].nota.remaining}: *${f.money(due)}*` : `${DICTIONARIES[lang].nota.status_}: *${DICTIONARIES[lang].nota.fullyPaid}*`,
    `${t.address}: ${branch.address}`,
    ...(track ? [`${DICTIONARIES[lang].nota.track}: ${track}`] : []),
    '',
    t.thanks,
  ].join('\n');
}

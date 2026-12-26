/** Yang terlihat di layar = salinan server + perubahan di perangkat ini yang belum terkirim. */
import type { CustomerDto, OrderDto, OrderEventDto, PhotoDto } from '../../../shared/api';
import { diffContents } from '../../../shared/changes';
import { countPieces } from '../../../shared/domain';
import { dueOf } from '../../../shared/money';
import type { Op, OpOf } from './ops';

/** `local`: masih di perangkat ini. */
export type EventView = OrderEventDto & { local?: true };
export type PhotoView = PhotoDto & { local?: true };
export interface OrderView extends OrderDto {
  events: EventView[];
  photos: PhotoView[];
  /** Perubahan yang belum terkirim. */
  waiting: number;
  /** Perubahan yang ditolak server dan menunggu keputusan. */
  check: number;
}

const asView = (o: OrderDto): OrderView => ({ ...o, waiting: 0, check: 0 });
const byTime = (a: { at: string }, b: { at: string }) => a.at.localeCompare(b.at);

function created(op: OpOf<'create'>): OrderView {
  const { body, view } = op;
  return {
    id: op.orderId,
    tagNo: null,
    customerId: view.customer.id,
    speed: body.speed,
    stage: 'received',
    lines: view.lines,
    contents: body.contents,
    total: body.expectedTotal,
    paid: 0,
    refunded: 0,
    note: body.note,
    receivedAt: op.shownAt,
    dueAt: view.dueAt,
    stageAt: op.shownAt,
    cancelledAt: null,
    cancelReason: '',
    payments: [],
    photos: [],
    events: [],
    version: 0,
    editRev: 1,
    waiting: 0,
    check: 0,
  };
}

/** Menerapkan satu perubahan pada salinan pesanan. */
function apply(o: OrderView, op: Op): OrderView {
  const trace = { id: op.id, at: op.shownAt, by: op.byName, local: true as const };
  const log = (event: { kind: OrderEventDto['kind']; data: object }) => ({ events: [...o.events, { ...trace, ...event } as EventView].sort(byTime) });
  const paying = (id: string, method: OpOf<'pay'>['body']['method'], amount: number) => ({
    paid: o.paid + amount,
    payments: [...o.payments, { id, method, amount, at: op.shownAt, by: op.byName }],
  });
  switch (op.kind) {
    case 'create': {
      const { payment, contents, expectedTotal } = op.body;
      const received = { ...o, ...log({ kind: 'created', data: { pieces: countPieces(contents) } }) };
      const amount = payment ? (payment.amount ?? expectedTotal) : 0;
      if (!payment || !amount) return received;
      const paid = { ...trace, id: payment.id, kind: 'paid', data: { method: payment.method, amount } } as EventView;
      return { ...received, ...paying(payment.id, payment.method, amount), events: [...received.events, paid] };
    }
    case 'update': {
      const { contents, note, speed, expectedTotal } = op.body;
      const { customer, lines, dueAt } = op.view;
      const contentsDiff = diffContents(o.contents, contents);
      const onlyContents = contentsDiff && o.total === expectedTotal && o.note === note && o.customerId === customer.id && o.speed === speed;
      return {
        ...o,
        customerId: customer.id,
        contents,
        note,
        speed,
        lines,
        dueAt,
        total: expectedTotal,
        editRev: o.editRev + 1,
        ...log(onlyContents ? { kind: 'contents_edited', data: contentsDiff } : { kind: 'details_edited', data: { total: [o.total, expectedTotal] } }),
      };
    }
    case 'stage':
      // Sudah dipindah orang lain: tunggu jawaban server daripada memundurkan tampilannya.
      if (o.stage !== op.body.from) return o;
      return { ...o, stage: op.body.to, stageAt: op.shownAt, ...log({ kind: 'stage_changed', data: op.body }) };
    case 'pay':
      return { ...o, ...paying(op.id, op.body.method, op.body.amount), ...log({ kind: 'paid', data: { method: op.body.method, amount: op.body.amount } }) };
    case 'refund':
      return { ...o, paid: o.paid - op.body.amount, refunded: o.refunded + op.body.amount, ...log({ kind: 'refunded', data: op.body }) };
    case 'drop':
      return { ...o, ...log({ kind: 'money_dropped', data: op.body }) };
    case 'cancel':
      return o.cancelledAt ? o : { ...o, cancelledAt: op.shownAt, cancelReason: op.body.reason, ...log({ kind: 'cancelled', data: op.body }) };
    case 'contact':
      return { ...o, ...log({ kind: 'contacted', data: op.body }) };
    case 'photo':
      return { ...o, photos: [...o.photos, { id: op.id, at: op.shownAt, by: op.byName, ...op.body, local: true }], ...log({ kind: 'photo_added', data: { photoId: op.id } }) };
    case 'expense':
      return o;
  }
}

export interface Projection {
  orders: Map<string, OrderView>;
  customers: Map<string, CustomerDto>;
  /** Perubahan total piutang akibat antrean. */
  unpaidDelta: number;
}

/** `ops` harus urut menurut `seq` dan milik cabang yang sama. */
export function project(orders: OrderDto[], customers: CustomerDto[], ops: Op[]): Projection {
  const view = new Map(orders.map((o) => [o.id, asView(o)]));
  const people = new Map(customers.map((c) => [c.id, c]));
  const owedBefore = new Map<string, number>();
  for (const op of ops) {
    if (op.kind === 'expense') continue;
    if (op.kind === 'create' || op.kind === 'update') {
      const { customer } = op.view;
      if (!people.has(customer.id)) people.set(customer.id, { ...customer, lastOrderAt: op.shownAt });
    }
    let order = view.get(op.orderId);
    if (!owedBefore.has(op.orderId)) owedBefore.set(op.orderId, order ? dueOf(order) : 0);
    // Pesanan baru tetap tampil walau perlu dicek: cuciannya memang sudah ada di toko.
    const fresh = !order && op.kind === 'create';
    if (fresh) order = created(op);
    if (!order) continue;
    // Jawaban servernya hilang, tetapi hasilnya sudah ikut termuat: jangan dihitung dua kali.
    const known = order.events.some((e) => e.id === op.id);
    if (!known && (fresh || op.state === 'waiting')) order = apply(order, op);
    view.set(op.orderId, { ...order, [op.state]: order[op.state] + 1 });
  }
  let unpaidDelta = 0;
  for (const [id, before] of owedBefore) {
    const order = view.get(id);
    if (order) unpaidDelta += dueOf(order) - before;
  }
  return { orders: view, customers: people, unpaidDelta };
}

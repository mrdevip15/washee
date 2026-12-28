/** Yang terlihat di layar = salinan server + perubahan di perangkat ini yang belum terkirim. */
import type { BookingDto, CustomerDto, OrderDto, OrderEventDto, PhotoDto, TripDto, TripEventDto } from '../../../shared/api';
import { diffContents } from '../../../shared/changes';
import { countPieces } from '../../../shared/domain';
import { dueOf } from '../../../shared/money';
import { isOrderOp, type Op, type OpOf, type OrderOp } from './ops';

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

export interface TripView extends TripDto {
  events: (TripEventDto & { local?: true })[];
  waiting: number;
  check: number;
}
/** Salinan data cabang di perangkat. */
export interface Copies {
  orders: OrderDto[];
  customers: CustomerDto[];
  bookings: BookingDto[];
  trips: TripDto[];
}

const asView = <T extends OrderDto | TripDto>(row: T) => ({ ...row, waiting: 0, check: 0 });
const byTime = (a: { at: string }, b: { at: string }) => a.at.localeCompare(b.at);

function created(op: OpOf<'create'>): OrderView {
  const { body, view } = op;
  const { subtotal, covered, discount, fee } = view.charge ?? { subtotal: body.expectedTotal, covered: 0, discount: 0, fee: 0 };
  return {
    id: op.orderId,
    tagNo: null,
    customerId: view.customer.id,
    speed: body.speed,
    stage: 'received',
    lines: view.lines,
    contents: body.contents,
    subtotal,
    covered,
    discount,
    fee,
    total: body.expectedTotal + fee,
    promoCode: body.promoCode ?? null,
    cover: body.cover ?? [],
    paid: 0,
    refunded: 0,
    paidByBalance: 0,
    track: null,
    note: body.note,
    payMethod: body.intent?.method ?? null,
    qrisWhen: body.intent?.method === 'qris' ? (body.intent.when ?? null) : null,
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
function apply(o: OrderView, op: OrderOp): OrderView {
  const trace = { id: op.id, at: op.shownAt, by: op.byName, local: true as const };
  const log = (event: { kind: OrderEventDto['kind']; data: object }) => ({ events: [...o.events, { ...trace, ...event } as EventView].sort(byTime) });
  const paying = (id: string, method: OpOf<'pay'>['body']['method'], amount: number) => ({
    paid: o.paid + amount,
    paidByBalance: o.paidByBalance + (method === 'balance' ? amount : 0),
    payments: [...o.payments, { id, method, amount, at: op.shownAt, by: op.byName }],
  });
  switch (op.kind) {
    case 'create': {
      const { payment, contents } = op.body;
      const received = { ...o, ...log({ kind: 'created', data: { pieces: countPieces(contents) } }) };
      const amount = payment ? (payment.amount ?? o.total) : 0;
      if (!payment || !amount) return received;
      const paid = { ...trace, id: payment.id, kind: 'paid', data: { method: payment.method, amount } } as EventView;
      return { ...received, ...paying(payment.id, payment.method, amount), events: [...received.events, paid] };
    }
    case 'update': {
      const { contents, note, speed, expectedTotal } = op.body;
      const { customer, lines, dueAt, charge } = op.view;
      const total = expectedTotal + o.fee;
      const contentsDiff = diffContents(o.contents, contents);
      const onlyContents = contentsDiff && o.total === total && o.note === note && o.customerId === customer.id && o.speed === speed;
      return {
        ...o,
        customerId: customer.id,
        track: customer.id === o.customerId ? o.track : null,
        contents,
        note,
        speed,
        lines,
        dueAt,
        ...(charge ? { subtotal: charge.subtotal, covered: charge.covered, discount: charge.discount } : { subtotal: expectedTotal + o.covered + o.discount }),
        total,
        promoCode: op.body.promoCode === undefined ? o.promoCode : op.body.promoCode,
        cover: op.body.cover ?? o.cover,
        editRev: o.editRev + 1,
        ...log(onlyContents ? { kind: 'contents_edited', data: contentsDiff } : { kind: 'details_edited', data: { total: [o.total, total] } }),
      };
    }
    case 'stage':
      // Sudah dipindah orang lain: tunggu jawaban server daripada memundurkan tampilannya.
      if (o.stage !== op.body.from) return o;
      return { ...o, stage: op.body.to, stageAt: op.shownAt, ...log({ kind: 'stage_changed', data: op.body }) };
    case 'pay':
      return { ...o, ...paying(op.id, op.body.method, op.body.amount), ...log({ kind: 'paid', data: { method: op.body.method, amount: op.body.amount } }) };
    case 'refund':
      return {
        ...o,
        paid: o.paid - op.body.amount,
        refunded: o.refunded + op.body.amount,
        paidByBalance: Math.min(Math.max(0, o.paid - op.body.amount), Math.max(0, o.paidByBalance - (op.body.method === 'balance' ? op.body.amount : 0))),
        ...log({ kind: 'refunded', data: op.body }),
      };
    case 'drop':
      return { ...o, ...log({ kind: 'money_dropped', data: op.body }) };
    case 'cancel':
      if (o.cancelledAt) return o;
      // Bagian dari saldo dan kg paket kembali sendiri, sama seperti di server.
      return { ...o, cancelledAt: op.shownAt, cancelReason: op.body.reason, cover: [], paid: o.paid - o.paidByBalance, refunded: o.refunded + o.paidByBalance, paidByBalance: 0, ...log({ kind: 'cancelled', data: op.body }) };
    case 'contact':
      return { ...o, ...log({ kind: 'contacted', data: op.body }) };
    case 'photo':
      return { ...o, photos: [...o.photos, { id: op.id, at: op.shownAt, by: op.byName, ...op.body, local: true }], ...log({ kind: 'photo_added', data: { photoId: op.id } }) };
  }
}

export interface Projection {
  orders: Map<string, OrderView>;
  customers: Map<string, CustomerDto>;
  bookings: Map<string, BookingDto>;
  trips: Map<string, TripView>;
  /** Perubahan total piutang akibat antrean. */
  unpaidDelta: number;
}

/** `ops` harus urut menurut `seq` dan milik cabang yang sama. */
export function project({ orders, customers, bookings, trips }: Copies, ops: Op[]): Projection {
  const view = new Map<string, OrderView>(orders.map((o) => [o.id, asView(o)]));
  const people = new Map(customers.map((c) => [c.id, c]));
  const rides = new Map<string, TripView>(trips.map((x) => [x.id, asView(x)]));
  const toWallet = (customerId: string, amount: number) => {
    const customer = people.get(customerId);
    if (customer && amount) people.set(customerId, { ...customer, balance: customer.balance + amount });
  };
  const owedBefore = new Map<string, number>();
  for (const op of ops) {
    // Isi saldo mungkin sudah masuk dalam salinan server walau balasannya hilang. Tunggu konfirmasi sebelum dipakai.
    if (op.kind === 'trip') {
      const trip = rides.get(op.orderId);
      if (!trip) continue;
      const moves = op.state === 'waiting' && trip.status === op.body.from && !trip.events.some((e) => e.id === op.id);
      const { to: status, note } = op.body;
      const moved = moves ? { ...trip, status, statusAt: op.shownAt, events: [...trip.events, { id: op.id, at: op.shownAt, by: op.byName, status, note, local: true as const }] } : trip;
      rides.set(trip.id, { ...moved, [op.state]: trip[op.state] + 1 });
      const carried = moves && trip.kind === 'delivery' && status === 'done' && trip.orderId ? view.get(trip.orderId) : undefined;
      if (carried) view.set(carried.id, { ...carried, stage: 'picked_up', stageAt: op.shownAt });
    }
    if (!isOrderOp(op)) continue;
    if (op.kind === 'create' || op.kind === 'update') {
      const { customer } = op.view;
      if (!people.has(customer.id)) people.set(customer.id, { ...customer, address: '', pin: null, balance: 0, points: 0, pointHold: 0, packages: [], lastOrderAt: op.shownAt });
    }
    let order = view.get(op.orderId);
    if (!owedBefore.has(op.orderId)) owedBefore.set(op.orderId, order ? dueOf(order) : 0);
    // Pesanan baru tetap tampil walau perlu dicek: cuciannya memang sudah ada di toko.
    const fresh = !order && op.kind === 'create';
    if (fresh) order = created(op);
    if (!order) continue;
    // Jawaban servernya hilang, tetapi hasilnya sudah ikut termuat: jangan dihitung dua kali.
    const known = order.events.some((e) => e.id === op.id);
    const changedOwner = (op.kind === 'pay' || op.kind === 'refund') && op.body.customerId && op.body.customerId !== order.customerId;
    if (!known && !changedOwner && (fresh || op.state === 'waiting')) {
      // Jangan potong saldo untuk pesanan yang ditolak atau saat perangkat lain sudah menghabiskannya.
      const payment = op.kind === 'create' ? op.body.payment : op.kind === 'pay' ? op.body : null;
      const insufficient = payment?.method === 'balance' && (op.state === 'check' ||
        (payment.amount ?? order.total) > (people.get(order.customerId)?.balance ?? 0));
      const before = order;
      if (!insufficient) order = apply(order, op);
      if (op.kind === 'refund') {
        if (op.body.method === 'balance') toWallet(order.customerId, op.body.amount);
      } else toWallet(order.customerId, before.paidByBalance - order.paidByBalance);
    }
    view.set(op.orderId, { ...order, [op.state]: order[op.state] + 1 });
  }
  let unpaidDelta = 0;
  for (const [id, before] of owedBefore) {
    const order = view.get(id);
    if (order) unpaidDelta += dueOf(order) - before;
  }
  return { orders: view, customers: people, bookings: new Map(bookings.map((b) => [b.id, b])), trips: rides, unpaidDelta };
}

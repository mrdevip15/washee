import type { BookingDto, BootDto, BranchDto, ChangesDto, CustomerDto, OrderDto, OrderEventDto, PlanDto, PromoDto, RulesDto, ServiceDto, TraceDto, TripDto } from '../shared/api';
import { placeOf } from '../shared/place';
import { validTrack } from '../shared/links';
import { addDays, dayOf } from '../shared/days';
import type { BookingStatus, Timezone, TripStatus } from '../shared/domain';
import type { PricedLine } from '../shared/pricing';
import type { Slot } from '../shared/slots';
import { balanceTotals } from './balances';
import type { Db, Tx } from './db';
import type { Prisma } from './generated/prisma/client';
import type { Actor } from './security/session';
import { isLateRecord } from './stamp';

const name = { select: { name: true } } as const;
const asc = 'asc' as const;
/** Kejadian selalu urut menurut waktunya, beserta nama pembuat dan pengirimnya. */
export const traceInclude = { orderBy: [{ at: asc }, { recordedAt: asc }, { id: asc }], include: { account: name, madeBy: name } };

export const orderInclude = {
  lines: { orderBy: { position: 'asc' } },
  payments: { orderBy: { paidAt: 'asc' }, include: { account: name } },
  refunds: { select: { amount: true, method: true } },
  covers: { select: { packageId: true, serviceId: true, qtyCenti: true } },
  photos: { where: { removedAt: null }, orderBy: [{ takenAt: 'asc' }, { id: 'asc' }], include: { account: name } },
  events: traceInclude,
} satisfies Prisma.OrderInclude;

export type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

const sum = (rows: { amount: number }[]) => rows.reduce((total, r) => total + r.amount, 0);
/** Uang yang masih dipegang toko: pembayaran dikurangi pengembalian. */
export const netPaid = (order: Pick<OrderRow, 'payments' | 'refunds'>) => sum(order.payments) - sum(order.refunds);

/** Bagian dari uang itu yang berasal dari saldo pelanggan. */
export const netBalance = (order: Pick<OrderRow, 'payments' | 'refunds'>) => {
  const fromBalance = (rows: { method: string; amount: number }[]) => sum(rows.filter((r) => r.method === 'balance'));
  return Math.min(netPaid(order), Math.max(0, fromBalance(order.payments) - fromBalance(order.refunds)));
};

/** Kg yang dibayar paket, dijumlah per layanan. */
export const coverOf = (order: Pick<OrderRow, 'covers' | 'lines'>) =>
  order.lines.flatMap(({ serviceId }) => {
    const qtyCenti = order.covers.filter((c) => c.serviceId === serviceId).reduce((total, c) => total + c.qtyCenti, 0);
    return qtyCenti ? [{ serviceId, qtyCenti }] : [];
  });

interface TraceRow {
  id: string;
  at: Date;
  recordedAt: Date;
  clockDoubt: boolean;
  account: { name: string };
  madeBy: { name: string } | null;
}
export const traceDto = (e: TraceRow): TraceDto => ({
  id: e.id,
  at: e.at.toISOString(),
  by: (e.madeBy ?? e.account).name,
  ...(isLateRecord(e.at, e.recordedAt) ? { recordedAt: e.recordedAt.toISOString() } : {}),
  ...(e.clockDoubt ? { doubt: true as const } : {}),
  ...(e.madeBy ? { sentBy: e.account.name } : {}),
});

export const lineDto = (l: PricedLine): PricedLine => ({
  serviceId: l.serviceId,
  name: l.name,
  nameEn: l.nameEn,
  unit: l.unit,
  qtyCenti: l.qtyCenti,
  price: l.price,
  hours: l.hours,
  amount: l.amount,
});

export const orderDto = (o: OrderRow): OrderDto => ({
  id: o.id,
  tagNo: o.tagNo,
  customerId: o.customerId,
  speed: o.speed,
  stage: o.stage,
  lines: o.lines.map(lineDto),
  contents: { tops: o.tops, bottoms: o.bottoms, underwear: o.underwear, others: o.others, othersNote: o.othersNote },
  subtotal: o.subtotal,
  covered: o.covered,
  discount: o.discount,
  fee: o.fee,
  total: o.total,
  promoCode: o.promoCode,
  cover: coverOf(o),
  paid: netPaid(o),
  refunded: sum(o.refunds),
  paidByBalance: netBalance(o),
  track: validTrack(o.trackIssuedAt, o.cancelledAt ?? (o.stage === 'picked_up' ? o.stageAt : null)) ? o.trackToken : null,
  note: o.note,
  payMethod: o.payMethod === 'cash' || o.payMethod === 'qris' || o.payMethod === 'balance' ? o.payMethod : null,
  qrisWhen: o.qrisWhen === 'now' || o.qrisWhen === 'later' ? o.qrisWhen : null,
  receivedAt: o.receivedAt.toISOString(),
  dueAt: o.dueAt.toISOString(),
  stageAt: o.stageAt.toISOString(),
  cancelledAt: o.cancelledAt?.toISOString() ?? null,
  cancelReason: o.cancelReason,
  payments: o.payments.map((p) => ({ id: p.id, method: p.method, amount: p.amount, at: p.paidAt.toISOString(), by: p.account.name })),
  photos: o.photos.map((p) => ({ id: p.id, at: p.takenAt.toISOString(), by: p.account.name, width: p.width, height: p.height })),
  events: o.events.map((e) => ({ ...traceDto(e), kind: e.kind, data: e.data }) as OrderEventDto),
  version: o.version,
  editRev: o.editRev,
});

/** Hanya paket yang masih ada isinya. */
export const customerInclude = { packages: { where: { leftCenti: { gt: 0 } }, orderBy: [{ boughtAt: 'asc' }, { id: 'asc' }] } } satisfies Prisma.CustomerInclude;
export type CustomerRow = Prisma.CustomerGetPayload<{ include: typeof customerInclude }>;

export const customerDto = (c: CustomerRow): CustomerDto => ({
  id: c.id,
  name: c.name,
  phone: c.phone,
  address: c.address,
  pin: placeOf(c),
  balance: c.balance,
  points: c.points,
  pointHold: c.pointHold,
  packages: c.packages.map((p) => ({ id: p.id, serviceId: p.serviceId, name: p.name, nameEn: p.nameEn, qtyCenti: p.qtyCenti, leftCenti: p.leftCenti, expiresAt: p.expiresAt?.toISOString() ?? null })),
  lastOrderAt: c.lastOrderAt?.toISOString() ?? null,
});

export const bookingInclude = { handledBy: name } satisfies Prisma.BookingInclude;
export type BookingRow = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;

export const bookingDto = (b: BookingRow): BookingDto => ({
  id: b.id,
  source: b.source,
  status: b.status,
  customerId: b.customerId,
  name: b.name,
  phone: b.phone,
  address: b.address,
  pin: placeOf(b),
  speed: b.speed,
  items: b.items as unknown as BookingDto['items'],
  note: b.note,
  promoCode: b.promoCode,
  pickup: b.pickup,
  delivery: b.delivery,
  day: b.day,
  slot: b.slot as Slot | null,
  tripFee: b.tripFee,
  reason: b.reason,
  orderId: b.orderId,
  handledBy: b.handledBy?.name ?? null,
  createdAt: b.createdAt.toISOString(),
  handledAt: b.status === 'cancelled' || b.status === 'rejected' ? b.handledAt?.toISOString() ?? null : null,
  track: b.status !== 'done' && validTrack(b.trackIssuedAt, b.status === 'new' || b.status === 'accepted' ? null : b.handledAt) ? b.trackToken : null,
  version: b.version,
});

export const tripInclude = { events: traceInclude } satisfies Prisma.TripInclude;
export type TripRow = Prisma.TripGetPayload<{ include: typeof tripInclude }>;

export const tripDto = (trip: TripRow): TripDto => ({
  id: trip.id,
  kind: trip.kind,
  status: trip.status,
  bookingId: trip.bookingId,
  orderId: trip.orderId,
  customerId: trip.customerId,
  name: trip.name,
  phone: trip.phone,
  address: trip.address,
  pin: placeOf(trip),
  day: trip.day,
  slot: trip.slot as Slot | null,
  fee: trip.fee,
  note: trip.note,
  courierId: trip.courierId,
  statusAt: trip.statusAt.toISOString(),
  events: trip.events.map((e) => ({ ...traceDto(e), status: e.status, note: e.note })),
  version: trip.version,
});

export const rulesDto = ({ pointsEvery, pointValue, redeemMin, bookingOpen, bookingPublic, tripFee, detailStages, tagNumbers, paidSticker }: RulesDto): RulesDto =>
  ({ pointsEvery, pointValue, redeemMin, bookingOpen, bookingPublic, tripFee, detailStages, tagNumbers, paidSticker });

export const promoDto = (p: PromoDto): PromoDto => ({
  id: p.id,
  code: p.code,
  title: p.title,
  titleEn: p.titleEn,
  kind: p.kind,
  value: p.value,
  maxDiscount: p.maxDiscount,
  minSpend: p.minSpend,
  startsOn: p.startsOn,
  endsOn: p.endsOn,
  quota: p.quota,
  perCustomer: p.perCustomer,
  listed: p.listed,
  active: p.active,
});

const planDto = (p: PlanDto): PlanDto => ({ id: p.id, serviceId: p.serviceId, name: p.name, nameEn: p.nameEn, qtyCenti: p.qtyCenti, price: p.price, validDays: p.validDays, active: p.active });

/** Yang masih bisa dipakai hari ini atau nanti. Dilonggarkan sehari; hari cabangnya diperiksa saat promonya dipakai. */
export const currentPromos = (now: Date): Prisma.PromoWhereInput => ({ active: true, OR: [{ endsOn: null }, { endsOn: { gte: addDays(dayOf(now, 'Asia/Jakarta'), -1) } }] });

export const branchDto = (b: { id: string; name: string; address: string; phone: string; timezone: string }): BranchDto => ({
  id: b.id,
  name: b.name,
  address: b.address,
  phone: b.phone,
  timezone: b.timezone as Timezone,
});

export const serviceDto = (s: ServiceDto): ServiceDto => ({
  id: s.id,
  name: s.name,
  nameEn: s.nameEn,
  unit: s.unit,
  priceRegular: s.priceRegular,
  hoursRegular: s.hoursRegular,
  priceExpress: s.priceExpress,
  hoursExpress: s.hoursExpress,
  active: s.active,
  position: s.position,
});

/** Cabang yang boleh dibuka orang ini. Owner: semua cabang aktif; Admin: yang ditugaskan saja. */
export const visibleBranches = (actor: Pick<Actor, 'id' | 'role'>): Prisma.BranchWhereInput => ({
  active: true,
  ...(actor.role === 'OWNER' ? {} : { members: { some: { accountId: actor.id } } }),
});

/** Bekal awal aplikasi setelah masuk. */
export async function bootDto(db: Db | Tx, actor: Pick<Actor, 'id' | 'role'>, { waGateway, demoPin }: { waGateway: boolean; demoPin: boolean }): Promise<BootDto> {
  const account = await db.account.findUniqueOrThrow({ where: { id: actor.id } });
  const shop = await db.shop.findUniqueOrThrow({ where: { id: 1 } });
  const branches = await db.branch.findMany({ where: visibleBranches(actor), orderBy: { createdAt: 'asc' } });
  const services = await db.service.findMany({ orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] });
  const promos = await db.promo.findMany({
    // Yang sudah berakhir tetap ikut selama masih menempel di pesanan berjalan, supaya pesanannya masih bisa diubah.
    where: { OR: [currentPromos(new Date()), { orders: { some: { cancelledAt: null, stage: { not: 'picked_up' } } } }] },
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
  });
  const plans = await db.packagePlan.findMany({ orderBy: [{ active: 'desc' }, { createdAt: 'asc' }, { id: 'asc' }] });
  const people = await db.account.findMany({
    where: { active: true, role: { not: 'CUSTOMER' }, OR: [{ role: 'OWNER' }, { branches: { some: { branchId: { in: branches.map((b) => b.id) } } } }] },
    orderBy: { createdAt: 'asc' },
  });
  return {
    me: { id: account.id, name: account.name, username: account.username, jobTitle: account.jobTitle, role: account.role, tourSeen: account.tourSeenAt !== null, guideSeen: account.guideSeenAt !== null, demoPin },
    shop: { name: shop.name, noteLang: shop.noteLang, demo: shop.demo, configRev: shop.configRev, qrisStatic: shop.qrisStatic, waGateway, pricesChecked: shop.pricesCheckedAt !== null },
    branches: branches.map(branchDto),
    services: services.map(serviceDto),
    rules: rulesDto(shop),
    promos: promos.map(promoDto),
    plans: plans.map(planDto),
    people: people.map((p) => ({ id: p.id, name: p.name, jobTitle: p.jobTitle })),
  };
}

const DAY = 24 * 3_600_000;
/** Pesanan selesai yang lebih lama dari ini tidak ikut di muatan pertama; tetap bisa dibuka lewat ID. */
const RECENT_MS = 3 * DAY;
/** Pelanggan yang disimpan perangkat untuk mode offline; sisanya dicari lewat server. */
const CUSTOMER_MS = 180 * DAY;
const CUSTOMER_LIMIT = 1000;
const OPEN_BOOKINGS: BookingStatus[] = ['new', 'accepted'];
const CLOSED_TRIPS: TripStatus[] = ['done', 'cancelled'];

/**
 * Perubahan sejak kursor `since` (0 = muatan pertama).
 * Setiap penulisan di cabang mengunci baris Branch dan menaikkan rev-nya, jadi urutan rev = urutan commit
 * dan tidak ada perubahan yang terlewat oleh kursor.
 */
export async function changesDto(db: Db, branchId: string, since: number, now = new Date()): Promise<ChangesDto> {
  // rev dibaca lebih dulu: perubahan yang masuk sesudahnya paling buruk terkirim dua kali, tidak pernah hilang.
  const { rev } = await db.branch.findUniqueOrThrow({ where: { id: branchId }, select: { rev: true } });
  const { configRev } = await db.shop.findUniqueOrThrow({ where: { id: 1 }, select: { configRev: true } });
  const recent = new Date(now.getTime() - RECENT_MS);
  const orders = await db.order.findMany({
    where: since
      ? { branchId, rev: { gt: since } }
      : { branchId, OR: [{ cancelledAt: null, stage: { not: 'picked_up' } }, { stageAt: { gt: recent } }, { cancelledAt: { gt: recent } }] },
    include: orderInclude,
    orderBy: { rev: 'asc' },
  });
  const bookings = await db.booking.findMany({
    where: { branchId, ...(since ? { rev: { gt: since } } : { OR: [{ status: { in: OPEN_BOOKINGS } }, { updatedAt: { gt: recent } }] }) },
    include: bookingInclude,
    orderBy: { rev: 'asc' },
  });
  const trips = await db.trip.findMany({
    where: { branchId, ...(since ? { rev: { gt: since } } : { OR: [{ status: { notIn: CLOSED_TRIPS } }, { statusAt: { gt: recent } }] }) },
    include: tripInclude,
    orderBy: { rev: 'asc' },
  });
  const named = [...new Set([...orders, ...bookings, ...trips].flatMap((row) => row.customerId ?? []))];
  const [owners, others] = await Promise.all([
    db.customer.findMany({ where: { branchId, id: { in: named } }, include: customerInclude }),
    db.customer.findMany({
      where: { branchId, id: { notIn: named }, ...(since ? { rev: { gt: since } } : { lastOrderAt: { gt: new Date(now.getTime() - CUSTOMER_MS) } }) },
      orderBy: { lastOrderAt: { sort: 'desc', nulls: 'last' } },
      ...(since ? {} : { take: CUSTOMER_LIMIT }),
      include: customerInclude,
    }),
  ]);
  const customers = [...owners, ...others];
  const unpaid = since === rev && since > 0 ? null : (await balanceTotals(db, branchId)).owed;
  return {
    rev,
    configRev,
    now: now.toISOString(),
    unpaid,
    orders: orders.map(orderDto),
    customers: customers.map(customerDto),
    bookings: bookings.map(bookingDto),
    trips: trips.map(tripDto),
  };
}

import type { BootDto, BranchDto, ChangesDto, CustomerDto, OrderDto, OrderEventDto, ServiceDto, TraceDto } from '../shared/api';
import type { Timezone } from '../shared/domain';
import type { PricedLine } from '../shared/pricing';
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
  refunds: { select: { amount: true } },
  photos: { where: { removedAt: null }, orderBy: [{ takenAt: 'asc' }, { id: 'asc' }], include: { account: name } },
  events: traceInclude,
} satisfies Prisma.OrderInclude;

export type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

const sum = (rows: { amount: number }[]) => rows.reduce((total, r) => total + r.amount, 0);
/** Uang yang masih dipegang toko: pembayaran dikurangi pengembalian. */
export const netPaid = (order: Pick<OrderRow, 'payments' | 'refunds'>) => sum(order.payments) - sum(order.refunds);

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
  total: o.total,
  paid: netPaid(o),
  refunded: sum(o.refunds),
  note: o.note,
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

export const customerDto = (c: { id: string; name: string; phone: string; lastOrderAt: Date | null }): CustomerDto => ({ id: c.id, name: c.name, phone: c.phone, lastOrderAt: c.lastOrderAt?.toISOString() ?? null });

const branchDto = (b: { id: string; name: string; address: string; phone: string; timezone: string }): BranchDto => ({
  id: b.id,
  name: b.name,
  address: b.address,
  phone: b.phone,
  timezone: b.timezone as Timezone,
});

const serviceDto = (s: ServiceDto): ServiceDto => ({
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
export async function bootDto(db: Db | Tx, actor: Pick<Actor, 'id' | 'role'>): Promise<BootDto> {
  const account = await db.account.findUniqueOrThrow({ where: { id: actor.id } });
  const shop = await db.shop.findUniqueOrThrow({ where: { id: 1 } });
  const branches = await db.branch.findMany({ where: visibleBranches(actor), orderBy: { createdAt: 'asc' } });
  const services = await db.service.findMany({ orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] });
  return {
    me: { id: account.id, name: account.name, username: account.username, jobTitle: account.jobTitle, role: account.role, tourSeen: account.tourSeenAt !== null },
    shop: { name: shop.name, noteLang: shop.noteLang, demo: shop.demo, configRev: shop.configRev },
    branches: branches.map(branchDto),
    services: services.map(serviceDto),
  };
}

const DAY = 24 * 3_600_000;
/** Pesanan selesai yang lebih lama dari ini tidak ikut di muatan pertama; tetap bisa dibuka lewat ID. */
const RECENT_MS = 3 * DAY;
/** Pelanggan yang disimpan perangkat untuk mode offline; sisanya dicari lewat server. */
const CUSTOMER_MS = 180 * DAY;
const CUSTOMER_LIMIT = 1000;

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
  const named = [...new Set(orders.map((o) => o.customerId))];
  const [owners, others] = await Promise.all([
    db.customer.findMany({ where: { branchId, id: { in: named } } }),
    db.customer.findMany({
      where: { branchId, id: { notIn: named }, ...(since ? { rev: { gt: since } } : { lastOrderAt: { gt: new Date(now.getTime() - CUSTOMER_MS) } }) },
      orderBy: { lastOrderAt: { sort: 'desc', nulls: 'last' } },
      ...(since ? {} : { take: CUSTOMER_LIMIT }),
    }),
  ]);
  const customers = [...owners, ...others];
  const unpaid = since === rev && since > 0 ? null : (await balanceTotals(db, branchId)).owed;
  return { rev, configRev, now: now.toISOString(), unpaid, orders: orders.map(orderDto), customers: customers.map(customerDto) };
}

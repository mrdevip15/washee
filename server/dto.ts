import type { BootDto, BranchDto, ChangesDto, CustomerDto, OrderDto, OrderEventDto, ServiceDto } from '../shared/api';
import type { Timezone } from '../shared/domain';
import type { PricedLine } from '../shared/pricing';
import type { Db, Tx } from './db';
import type { Prisma } from './generated/prisma/client';
import type { Actor } from './security/session';

export const orderInclude = {
  lines: { orderBy: { position: 'asc' } },
  payments: { orderBy: { paidAt: 'asc' }, include: { account: { select: { name: true } } } },
  events: { orderBy: [{ at: 'asc' }, { id: 'asc' }], include: { account: { select: { name: true } } } },
} satisfies Prisma.OrderInclude;

export type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

export const paidOf = (order: Pick<OrderRow, 'payments'>) => order.payments.reduce((sum, p) => sum + p.amount, 0);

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
  paid: paidOf(o),
  note: o.note,
  receivedAt: o.receivedAt.toISOString(),
  dueAt: o.dueAt.toISOString(),
  stageAt: o.stageAt.toISOString(),
  cancelledAt: o.cancelledAt?.toISOString() ?? null,
  cancelReason: o.cancelReason,
  payments: o.payments.map((p) => ({ id: p.id, method: p.method, amount: p.amount, at: p.paidAt.toISOString(), by: p.account.name })),
  events: o.events.map((e) => ({ id: e.id, at: e.at.toISOString(), by: e.account.name, kind: e.kind, data: e.data }) as OrderEventDto),
  version: o.version,
});

export const customerDto = (c: CustomerDto): CustomerDto => ({ id: c.id, name: c.name, phone: c.phone });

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

async function unpaidTotal(db: Db, branchId: string): Promise<number> {
  const [{ unpaid }] = await db.$queryRaw<{ unpaid: number }[]>`
    SELECT (
      COALESCE((SELECT SUM(total) FROM "Order" WHERE "branchId" = ${branchId}::uuid AND "cancelledAt" IS NULL), 0)
      - COALESCE((SELECT SUM(p.amount) FROM "Payment" p JOIN "Order" o ON o.id = p."orderId" WHERE o."branchId" = ${branchId}::uuid AND o."cancelledAt" IS NULL), 0)
    )::float8 AS unpaid`;
  return unpaid;
}

/** Pesanan selesai yang lebih lama dari ini tidak ikut di muatan pertama; tetap bisa dibuka lewat ID. */
const RECENT_MS = 3 * 24 * 3_600_000;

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
  const [orders, customers] = await Promise.all([
    db.order.findMany({
      where: since
        ? { branchId, rev: { gt: since } }
        : { branchId, OR: [{ cancelledAt: null, stage: { not: 'picked_up' } }, { stageAt: { gt: recent } }, { cancelledAt: { gt: recent } }] },
      include: orderInclude,
      orderBy: { rev: 'asc' },
    }),
    db.customer.findMany({ where: { branchId, rev: { gt: since } }, orderBy: { name: 'asc' } }),
  ]);
  const unpaid = since === rev && since > 0 ? null : await unpaidTotal(db, branchId);
  return { rev, configRev, now: now.toISOString(), unpaid, orders: orders.map(orderDto), customers: customers.map(customerDto) };
}

/** Buku pelanggan cabang: pencarian, riwayat, saldo, dan perbaikan nama atau nomor. */
import type { z } from 'zod';
import type { AccessDto, CustomerDetailDto, CustomerPageDto, CustomerRowDto, WalletEntryDto } from '../shared/api';
import { phoneKey } from '../shared/phone';
import type { customerSearchSchema, customerUpdateSchema, orderCreateSchema } from '../shared/schemas';
import { audit } from './accounts';
import { balanceRows } from './balances';
import { inBranch } from './context';
import type { Db, Tx } from './db';
import { customerDto, customerInclude, orderDto, orderInclude, traceDto } from './dto';
import { ApiError } from './errors';
import { Prisma } from './generated/prisma/client';

const PAGE = 50;
const HISTORY = 100;
const WALLET = 200;

async function rowsWhere(db: Db, branchId: string, where: Prisma.Sql, limit: number, offset = 0): Promise<CustomerRowDto[]> {
  const rows = await db.$queryRaw<{ id: string; orders: number; active: number; owed: number }[]>`
    SELECT c.id, COALESCE(s.orders, 0)::int AS orders, COALESCE(s.active, 0)::int AS active, COALESCE(s.owed, 0)::float8 AS owed
    FROM "Customer" c
    LEFT JOIN (
      SELECT b."customerId", COUNT(*) AS orders, COUNT(*) FILTER (WHERE o."cancelledAt" IS NULL AND o.stage <> 'picked_up') AS active, SUM(b.owed) AS owed
      FROM (${balanceRows(branchId)}) b JOIN "Order" o ON o.id = b.id GROUP BY 1
    ) s ON s."customerId" = c.id
    WHERE c."branchId" = ${branchId}::uuid AND ${where}
    ORDER BY c."lastOrderAt" DESC NULLS LAST, c.name, c.id LIMIT ${limit} OFFSET ${offset}`;
  const customers = await db.customer.findMany({ where: { id: { in: rows.map((r) => r.id) } }, include: customerInclude });
  return rows.map(({ id, ...counts }) => ({ ...customerDto(customers.find((c) => c.id === id)!), ...counts }));
}

export async function searchCustomers(db: Db, branchId: string, { q, offset }: z.output<typeof customerSearchSchema>): Promise<CustomerPageDto> {
  const like = (text: string) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;
  // 0812, +62 812, dan 62812 mencari nomor yang sama.
  const digits = /^[+\d\s().-]+$/.test(q) ? q.replace(/\D/g, '').replace(/^(62|0)/, '') : '';
  const where = !q ? Prisma.sql`TRUE` : digits.length >= 3 ? Prisma.sql`regexp_replace(c.phone, '\\D', '', 'g') LIKE ${like(digits)}` : Prisma.sql`c.name ILIKE ${like(q)}`;
  const rows = await rowsWhere(db, branchId, where, PAGE + 1, offset);
  return { customers: rows.slice(0, PAGE), more: rows.length > PAGE };
}

export const walletInclude = {
  account: { select: { name: true } },
  madeBy: { select: { name: true } },
  order: { select: { tagNo: true } },
  package: { select: { name: true, nameEn: true } },
} satisfies Prisma.WalletEntryInclude;
export const newestFirst = [{ at: 'desc' as const }, { recordedAt: 'desc' as const }, { id: 'desc' as const }];

export const walletDto = (e: Prisma.WalletEntryGetPayload<{ include: typeof walletInclude }>): WalletEntryDto => ({
  ...traceDto(e),
  kind: e.kind,
  balance: e.balance,
  points: e.points,
  pointHold: e.pointHold,
  qtyCenti: e.qtyCenti,
  cash: e.cash,
  method: e.method as WalletEntryDto['method'],
  note: e.note,
  orderId: e.orderId,
  tagNo: e.order?.tagNo ?? null,
  packageName: e.package?.name ?? null,
  packageNameEn: e.package?.nameEn ?? null,
});

const usableLink = (now: Date) => ({ usedAt: null, revokedAt: null, expiresAt: { gt: now } }) satisfies Prisma.AccessLinkWhereInput;

async function accessDto(db: Db | Tx, customerId: string): Promise<AccessDto> {
  const account = await db.account.findUnique({ where: { customerId }, select: { active: true, createdAt: true } });
  const link = await db.accessLink.findFirst({ where: { customerId, ...usableLink(new Date()) }, select: { expiresAt: true } });
  return { state: account ? (account.active ? 'active' : 'closed') : 'none', invitedUntil: link?.expiresAt.toISOString() ?? null, activeSince: account?.active ? account.createdAt.toISOString() : null };
}

export async function customerDetail(db: Db, branchId: string, id: string): Promise<CustomerDetailDto> {
  const [customer] = await rowsWhere(db, branchId, Prisma.sql`c.id = ${id}::uuid`, 1);
  if (!customer) throw new ApiError('NOT_FOUND');
  const orders = await db.order.findMany({ where: { branchId, customerId: id }, include: orderInclude, orderBy: [{ receivedAt: 'desc' }, { id: 'asc' }], take: HISTORY });
  const sameNumber = await db.customer.findMany({ where: { branchId, id: { not: id }, phoneKey: phoneKey(customer.phone) }, select: { id: true, name: true, phone: true }, orderBy: { name: 'asc' }, take: 20 });
  const wallet = await db.walletEntry.findMany({ where: { customerId: id }, include: walletInclude, orderBy: newestFirst, take: WALLET });
  return { customer, orders: orders.map(orderDto), sameNumber, wallet: wallet.map(walletDto), access: await accessDto(db, id) };
}

/** Link yang belum dipakai tidak berlaku lagi. */
export const revokeLinks = (tx: Tx, customerId: string, now = new Date()) => tx.accessLink.updateMany({ where: { customerId, usedAt: null, revokedAt: null }, data: { revokedAt: now } });

/**
 * Menutup akun pelanggan: semua HP-nya keluar, dan nomornya bisa dipakai lagi oleh pemiliknya yang baru.
 * Nama penggunanya diganti dengan yang tidak mungkin diketik di layar masuk.
 */
export async function closeAccess(tx: Tx, customerId: string): Promise<boolean> {
  const { count } = await revokeLinks(tx, customerId);
  const account = await tx.account.findUnique({ where: { customerId }, select: { id: true, active: true } });
  if (!account?.active) return count > 0;
  await tx.account.update({ where: { id: account.id }, data: { active: false, username: `-${account.id.replaceAll('-', '').slice(1)}` } });
  await tx.session.deleteMany({ where: { accountId: account.id } });
  return true;
}

export async function updateCustomer(db: Db, branchId: string, actorId: string, id: string, input: z.output<typeof customerUpdateSchema>): Promise<CustomerDetailDto> {
  await inBranch({ db, branchId }, async (tx, rev) => {
    const before = await tx.customer.findFirst({ where: { id, branchId } });
    if (!before) throw new ApiError('NOT_FOUND');
    const { name, phone, address = before.address } = input;
    if (before.name === name && before.phone === phone && before.address === address) return;
    const key = phoneKey(phone);
    const addressChanged = address !== before.address;
    await tx.customer.update({ where: { id }, data: { name, phone, address, phoneKey: key, rev, ...(addressChanged ? { lat: null, lng: null } : {}) } });
    await tx.account.updateMany({ where: { customerId: id }, data: { name } });
    // Nomornya adalah kunci masuk, jadi pemegang nomor lama tidak boleh tetap bisa membuka akunnya.
    const closed = key !== before.phoneKey && (await closeAccess(tx, id));
    const pinCleared = addressChanged && before.lat !== null;
    await audit(tx, actorId, 'customer.updated', { customerId: id, before: { name: before.name, phone: before.phone, address: before.address }, after: { name, phone, address }, ...(closed ? { accessClosed: true } : {}), ...(pinCleared ? { pinCleared: true } : {}) });
  });
  return customerDetail(db, branchId, id);
}

/** Pelanggan yang dipilih dari buku, atau yang baru diketik di layar yang sama. */
export async function resolveCustomer(tx: Tx, branchId: string, input: z.output<typeof orderCreateSchema>['customer'], rev: number): Promise<string> {
  const existing = await tx.customer.findUnique({ where: { id: input.id }, select: { branchId: true } });
  if (existing) {
    if (existing.branchId !== branchId) throw new ApiError('name' in input ? 'ID_CONFLICT' : 'CUSTOMER_NOT_FOUND');
    return input.id;
  }
  if (!('name' in input)) throw new ApiError('CUSTOMER_NOT_FOUND');
  const { id, name, phone } = input;
  await tx.customer.create({ data: { id, branchId, name, phone, phoneKey: phoneKey(phone), rev } });
  return id;
}

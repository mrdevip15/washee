/** Daftar pelanggan cabang, riwayat pesanannya, dan perbaikan nama atau nomor. */
import type { z } from 'zod';
import type { CustomerDetailDto, CustomerPageDto, CustomerRowDto } from '../shared/api';
import { phoneKey } from '../shared/phone';
import type { customerSearchSchema, customerUpdateSchema } from '../shared/schemas';
import { audit } from './accounts';
import { balanceRows } from './balances';
import { inBranch } from './context';
import type { Db } from './db';
import { customerDto, orderDto, orderInclude } from './dto';
import { ApiError } from './errors';
import { Prisma } from './generated/prisma/client';

const PAGE = 50;
const HISTORY = 100;

type Row = Omit<CustomerRowDto, 'lastOrderAt'> & { lastOrderAt: Date | null };

const rowsWhere = (db: Db, branchId: string, where: Prisma.Sql, limit: number, offset = 0) => db.$queryRaw<Row[]>`
  SELECT c.id, c.name, c.phone, c."lastOrderAt", COALESCE(s.orders, 0)::int AS orders, COALESCE(s.active, 0)::int AS active, COALESCE(s.owed, 0)::float8 AS owed
  FROM "Customer" c
  LEFT JOIN (
    SELECT b."customerId", COUNT(*) AS orders, COUNT(*) FILTER (WHERE o."cancelledAt" IS NULL AND o.stage <> 'picked_up') AS active, SUM(b.owed) AS owed
    FROM (${balanceRows(branchId)}) b JOIN "Order" o ON o.id = b.id GROUP BY 1
  ) s ON s."customerId" = c.id
  WHERE c."branchId" = ${branchId}::uuid AND ${where}
  ORDER BY c."lastOrderAt" DESC NULLS LAST, c.name, c.id LIMIT ${limit} OFFSET ${offset}`;

const rowDto = (r: Row): CustomerRowDto => ({ ...r, lastOrderAt: r.lastOrderAt ? new Date(r.lastOrderAt).toISOString() : null });

export async function searchCustomers(db: Db, branchId: string, { q, offset }: z.output<typeof customerSearchSchema>): Promise<CustomerPageDto> {
  const like = (text: string) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;
  // 0812, +62 812, dan 62812 mencari nomor yang sama.
  const digits = /^[+\d\s().-]+$/.test(q) ? q.replace(/\D/g, '').replace(/^(62|0)/, '') : '';
  const where = !q ? Prisma.sql`TRUE` : digits.length >= 3 ? Prisma.sql`regexp_replace(c.phone, '\\D', '', 'g') LIKE ${like(digits)}` : Prisma.sql`c.name ILIKE ${like(q)}`;
  const rows = await rowsWhere(db, branchId, where, PAGE + 1, offset);
  return { customers: rows.slice(0, PAGE).map(rowDto), more: rows.length > PAGE };
}

export async function customerDetail(db: Db, branchId: string, id: string): Promise<CustomerDetailDto> {
  const [row] = await rowsWhere(db, branchId, Prisma.sql`c.id = ${id}::uuid`, 1);
  if (!row) throw new ApiError('NOT_FOUND');
  const orders = await db.order.findMany({ where: { branchId, customerId: id }, include: orderInclude, orderBy: [{ receivedAt: 'desc' }, { id: 'asc' }], take: HISTORY });
  // Bentuk penulisan nomornya bisa berbeda, jadi disaring kasar lewat delapan angka terakhir lalu dibandingkan persis.
  const tail = row.phone.replace(/\D/g, '').slice(-8);
  const similar = await db.$queryRaw<{ id: string; name: string; phone: string; lastOrderAt: Date | null }[]>`
    SELECT id, name, phone, "lastOrderAt" FROM "Customer"
    WHERE "branchId" = ${branchId}::uuid AND id <> ${id}::uuid AND right(regexp_replace(phone, '\\D', '', 'g'), 8) = ${tail} ORDER BY name LIMIT 20`;
  const sameNumber = similar.filter((c) => phoneKey(c.phone) === phoneKey(row.phone)).map((c) => customerDto({ ...c, lastOrderAt: c.lastOrderAt && new Date(c.lastOrderAt) }));
  return { customer: rowDto(row), orders: orders.map(orderDto), sameNumber };
}

export async function updateCustomer(db: Db, branchId: string, actorId: string, id: string, input: z.output<typeof customerUpdateSchema>): Promise<CustomerDetailDto> {
  await inBranch({ db, branchId }, async (tx, rev) => {
    const before = await tx.customer.findFirst({ where: { id, branchId } });
    if (!before) throw new ApiError('NOT_FOUND');
    if (before.name === input.name && before.phone === input.phone) return;
    await tx.customer.update({ where: { id }, data: { ...input, rev } });
    await audit(tx, actorId, 'customer.updated', { customerId: id, before: { name: before.name, phone: before.phone }, after: input });
  });
  return customerDetail(db, branchId, id);
}

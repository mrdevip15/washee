/** Piutang dan uang yang harus dikembalikan. Rumusnya sama dengan shared/money.ts. */
import type { MoneyRowDto, ReceivablesDto } from '../shared/api';
import type { Stage } from '../shared/domain';
import type { Db } from './db';
import { Prisma } from './generated/prisma/client';

/** Satu baris per pesanan cabang ini: yang masih ditagih, dan yang harus dikembalikan. */
export const balanceRows = (branchId: string) => Prisma.sql`
  SELECT o.id, o."customerId",
    CASE WHEN o."cancelledAt" IS NULL THEN GREATEST(o.total - COALESCE(p.paid, 0) + COALESCE(r.refunded, 0), 0) ELSE 0 END AS owed,
    GREATEST(COALESCE(p.paid, 0) - COALESCE(r.refunded, 0) - CASE WHEN o."cancelledAt" IS NULL THEN o.total ELSE 0 END, 0) AS "owedBack"
  FROM "Order" o
  LEFT JOIN (SELECT x."orderId", SUM(x.amount) AS paid FROM "Payment" x JOIN "Order" b ON b.id = x."orderId" WHERE b."branchId" = ${branchId}::uuid GROUP BY 1) p ON p."orderId" = o.id
  LEFT JOIN (SELECT x."orderId", SUM(x.amount) AS refunded FROM "Refund" x JOIN "Order" b ON b.id = x."orderId" WHERE b."branchId" = ${branchId}::uuid GROUP BY 1) r ON r."orderId" = o.id
  WHERE o."branchId" = ${branchId}::uuid`;

export async function balanceTotals(db: Db, branchId: string): Promise<{ owed: number; owedBack: number }> {
  const [row] = await db.$queryRaw<{ owed: number; owedBack: number }[]>`
    SELECT COALESCE(SUM(b.owed), 0)::float8 AS owed, COALESCE(SUM(b."owedBack"), 0)::float8 AS "owedBack" FROM (${balanceRows(branchId)}) b`;
  return row;
}

const LIMIT = 300;

export async function receivablesDto(db: Db, branchId: string): Promise<ReceivablesDto> {
  const totals = await balanceTotals(db, branchId);
  const list = async (column: 'owed' | 'owedBack'): Promise<MoneyRowDto[]> => {
    const amount = Prisma.raw(`b."${column}"`);
    const rows = await db.$queryRaw<{ id: string; tagNo: number; customerId: string; name: string; phone: string; amount: number; receivedAt: Date; stage: Stage; cancelled: boolean }[]>`
      SELECT o.id, o."tagNo", o."customerId", c.name, c.phone, ${amount}::float8 AS amount, o."receivedAt", o.stage::text AS stage, o."cancelledAt" IS NOT NULL AS cancelled
      FROM (${balanceRows(branchId)}) b JOIN "Order" o ON o.id = b.id JOIN "Customer" c ON c.id = o."customerId"
      WHERE ${amount} > 0 ORDER BY o."receivedAt" LIMIT ${LIMIT}`;
    return rows.map((r) => ({ ...r, receivedAt: new Date(r.receivedAt).toISOString() }));
  };
  return { owed: await list('owed'), owedTotal: totals.owed, owedBack: await list('owedBack'), owedBackTotal: totals.owedBack };
}

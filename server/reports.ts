/**
 * Laporan uang per hari menurut zona waktu cabang.
 * Omzet mengikuti tanggal cucian diterima. Uang masuk, pengembalian, dan pengeluaran mengikuti tanggal uangnya bergerak,
 * termasuk yang dicatat saat offline dan baru dikirim kemudian.
 */
import type { MoneyTotals, ReportDto } from '../shared/api';
import { addDays, dayStart, daysBetween, UTC_OFFSET } from '../shared/days';
import type { ExpenseCategory, PayMethod, Timezone } from '../shared/domain';
import { balanceTotals } from './balances';
import type { Db } from './db';
import { ApiError } from './errors';
import { Prisma } from './generated/prisma/client';

const MAX_DAYS = 62;
const ZERO: MoneyTotals = { orders: 0, revenue: 0, paidIn: 0, refunded: 0, spent: 0 };

export async function reportDto(db: Db, branchId: string, { from, to }: { from: string; to: string }): Promise<ReportDto> {
  const span = daysBetween(from, to);
  if (span < 0 || span >= MAX_DAYS) throw new ApiError('VALIDATION', { fields: ['to'] });
  const branch = await db.branch.findUniqueOrThrow({ where: { id: branchId }, select: { timezone: true } });
  const timezone = branch.timezone as Timezone;
  const start = dayStart(from, timezone);
  const end = dayStart(addDays(to, 1), timezone);

  const day = (column: string) => Prisma.raw(`to_char((${column} AT TIME ZONE 'UTC') + interval '${UTC_OFFSET[timezone]} hours', 'YYYY-MM-DD')`);
  const orders = await db.$queryRaw<{ day: string; orders: number; revenue: number }[]>`
    SELECT ${day('"receivedAt"')} AS day, COUNT(*)::int AS orders, SUM(total)::float8 AS revenue FROM "Order"
    WHERE "branchId" = ${branchId}::uuid AND "cancelledAt" IS NULL AND "receivedAt" >= ${start} AND "receivedAt" < ${end} GROUP BY 1`;
  const paid = await db.$queryRaw<{ day: string; method: PayMethod; amount: number }[]>`
    SELECT ${day('x."paidAt"')} AS day, x.method::text AS method, SUM(x.amount)::float8 AS amount FROM "Payment" x JOIN "Order" o ON o.id = x."orderId"
    WHERE o."branchId" = ${branchId}::uuid AND x."paidAt" >= ${start} AND x."paidAt" < ${end} GROUP BY 1, 2`;
  const refunds = await db.$queryRaw<{ day: string; method: PayMethod; amount: number }[]>`
    SELECT ${day('x."refundedAt"')} AS day, x.method::text AS method, SUM(x.amount)::float8 AS amount FROM "Refund" x JOIN "Order" o ON o.id = x."orderId"
    WHERE o."branchId" = ${branchId}::uuid AND x."refundedAt" >= ${start} AND x."refundedAt" < ${end} GROUP BY 1, 2`;
  const spent = await db.$queryRaw<{ day: string; method: PayMethod; category: ExpenseCategory; amount: number }[]>`
    SELECT ${day('"spentAt"')} AS day, method::text AS method, category::text AS category, SUM(amount)::float8 AS amount FROM "Expense"
    WHERE "branchId" = ${branchId}::uuid AND "voidedAt" IS NULL AND "spentAt" >= ${start} AND "spentAt" < ${end} GROUP BY 1, 2, 3`;

  const days = new Map(Array.from({ length: span + 1 }, (_, i) => [addDays(from, i), { ...ZERO }]));
  const totals = { ...ZERO };
  const add = (key: string, field: keyof MoneyTotals, amount: number) => {
    days.get(key)![field] += amount;
    totals[field] += amount;
  };
  const methods: ReportDto['methods'] = { cash: { paidIn: 0, refunded: 0, spent: 0 }, transfer: { paidIn: 0, refunded: 0, spent: 0 }, qris: { paidIn: 0, refunded: 0, spent: 0 } };
  const categories = new Map<ExpenseCategory, number>();
  for (const r of orders) {
    add(r.day, 'orders', r.orders);
    add(r.day, 'revenue', r.revenue);
  }
  for (const [field, rows] of [['paidIn', paid], ['refunded', refunds], ['spent', spent]] as const) {
    for (const r of rows) {
      add(r.day, field, r.amount);
      methods[r.method][field] += r.amount;
    }
  }
  for (const r of spent) categories.set(r.category, (categories.get(r.category) ?? 0) + r.amount);

  return {
    from,
    to,
    totals,
    days: [...days].map(([key, values]) => ({ day: key, ...values })),
    methods,
    categories: [...categories].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount),
    ...(await balanceTotals(db, branchId)),
  };
}

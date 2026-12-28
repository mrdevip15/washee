/**
 * Laporan uang per hari menurut zona waktu cabang.
 * Omzet mengikuti tanggal cucian diterima. Uang masuk, pengembalian, dan pengeluaran mengikuti tanggal uangnya bergerak,
 * termasuk yang dicatat saat offline dan baru dikirim kemudian.
 * Saldo pelanggan dihitung sebagai uang masuk saat diisi, jadi pembayaran dari saldo tidak dihitung lagi.
 */
import type { MoneyTotals, ReportDto } from '../shared/api';
import { addDays, dayStart, daysBetween, UTC_OFFSET } from '../shared/days';
import type { ExpenseCategory, PayMethod, Timezone, WalletKind } from '../shared/domain';
import { supplyValue } from '../shared/money';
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
  const orders = await db.$queryRaw<{ day: string; orders: number; revenue: number; discounts: number }[]>`
    SELECT ${day('"receivedAt"')} AS day, COUNT(*)::int AS orders, SUM(total)::float8 AS revenue, SUM(discount)::float8 AS discounts FROM "Order"
    WHERE "branchId" = ${branchId}::uuid AND "cancelledAt" IS NULL AND "receivedAt" >= ${start} AND "receivedAt" < ${end} GROUP BY 1`;
  const paid = await db.$queryRaw<{ day: string; method: PayMethod; amount: number }[]>`
    SELECT ${day('x."paidAt"')} AS day, x.method::text AS method, SUM(x.amount)::float8 AS amount FROM "Payment" x JOIN "Order" o ON o.id = x."orderId"
    WHERE o."branchId" = ${branchId}::uuid AND x.method <> 'balance' AND x."paidAt" >= ${start} AND x."paidAt" < ${end} GROUP BY 1, 2`;
  const refunds = await db.$queryRaw<{ day: string; method: PayMethod; amount: number }[]>`
    SELECT ${day('x."refundedAt"')} AS day, x.method::text AS method, SUM(x.amount)::float8 AS amount FROM "Refund" x JOIN "Order" o ON o.id = x."orderId"
    WHERE o."branchId" = ${branchId}::uuid AND x.method <> 'balance' AND x."refundedAt" >= ${start} AND x."refundedAt" < ${end} GROUP BY 1, 2`;
  const spent = await db.$queryRaw<{ day: string; method: PayMethod; category: ExpenseCategory; amount: number }[]>`
    SELECT ${day('"spentAt"')} AS day, method::text AS method, category::text AS category, SUM(amount)::float8 AS amount FROM "Expense"
    WHERE "branchId" = ${branchId}::uuid AND "voidedAt" IS NULL AND "spentAt" >= ${start} AND "spentAt" < ${end} GROUP BY 1, 2, 3`;

  const wallet = await db.$queryRaw<{ day: string; kind: WalletKind; method: PayMethod | null; cash: number; balance: number }[]>`
    SELECT ${day('w.at')} AS day, w.kind::text AS kind, w.method::text AS method, SUM(w.cash)::float8 AS cash, SUM(w.balance)::float8 AS balance
    FROM "WalletEntry" w JOIN "Customer" c ON c.id = w."customerId"
    WHERE c."branchId" = ${branchId}::uuid AND w.kind IN ('topup', 'withdraw', 'package_bought', 'package_closed', 'redeem') AND w.at >= ${start} AND w.at < ${end} GROUP BY 1, 2, 3`;
  const held = await db.customer.aggregate({ where: { branchId }, _sum: { balance: true } });
  const outs = await db.supplyMove.findMany({
    where: { branchId, kind: 'out', at: { gte: start, lt: end } },
    select: { qty: true, unitCost: true },
  });
  const stock = await db.supply.findMany({ where: { branchId }, select: { onHand: true, unitCost: true } });
  let used = 0;
  let unpriced = 0;
  for (const row of outs) {
    if (row.unitCost <= 0) unpriced += 1;
    else used += supplyValue(row.qty, row.unitCost);
  }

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
  let topups = 0;
  let packages = 0;
  let redeemed = 0;
  for (const { day: key, kind, method, cash, balance } of wallet) {
    if (kind === 'topup') topups += cash;
    if (kind === 'package_bought') packages += cash;
    if (kind === 'redeem') redeemed += balance;
    if (kind === 'package_bought' || kind === 'package_closed') add(key, 'revenue', cash);
    if (!method || !cash) continue;
    const field = cash > 0 ? 'paidIn' : 'refunded';
    add(key, field, Math.abs(cash));
    methods[method][field] += Math.abs(cash);
  }
  for (const r of spent) categories.set(r.category, (categories.get(r.category) ?? 0) + r.amount);

  return {
    from,
    to,
    totals,
    days: [...days].map(([key, values]) => ({ day: key, ...values })),
    methods,
    categories: [...categories].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount),
    topups,
    packages,
    redeemed,
    discounts: orders.reduce((sum, r) => sum + r.discounts, 0),
    held: held._sum.balance ?? 0,
    materials: { used, unpriced, stockValue: stock.reduce((sum, row) => sum + supplyValue(row.onHand, row.unitCost), 0), suppliesSpent: categories.get('supplies') ?? 0 },
    ...(await balanceTotals(db, branchId)),
  };
}

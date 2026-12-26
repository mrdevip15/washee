/** Pengeluaran cabang. Tidak ada yang dihapus: koreksi dan pembatalan menambah jejak. */
import { createHash } from 'node:crypto';
import type { z } from 'zod';
import type { ExpenseDto, ExpenseEventDto } from '../shared/api';
import { dayOf, dayStart } from '../shared/days';
import type { Timezone } from '../shared/domain';
import type { expenseSchema, expenseUpdateSchema, expenseVoidSchema } from '../shared/schemas';
import { inBranch, traceOf, type Context } from './context';
import type { Db, Tx } from './db';
import { traceDto, traceInclude } from './dto';
import { ApiError } from './errors';
import type { Prisma } from './generated/prisma/client';

const include = { account: { select: { name: true } }, events: traceInclude } satisfies Prisma.ExpenseInclude;
type Row = Prisma.ExpenseGetPayload<{ include: typeof include }>;

const expenseDto = (e: Row): ExpenseDto => {
  const events = e.events.map((x) => ({ ...traceDto(x), kind: x.kind, data: x.data }) as ExpenseEventDto);
  return {
    id: e.id,
    category: e.category,
    method: e.method as ExpenseDto['method'],
    amount: e.amount,
    note: e.note,
    spentAt: e.spentAt.toISOString(),
    by: events[0]?.by ?? e.account.name,
    accountId: e.accountId,
    voidedAt: e.voidedAt?.toISOString() ?? null,
    voidReason: e.voidReason,
    events,
    version: e.version,
  };
};

/** Admin hanya melihat dan mengoreksi pengeluaran yang dicatatnya sendiri; gaji dan sewa urusan Owner. */
export interface Viewer {
  id: string;
  role: string;
}
const visibleTo = (viewer: Viewer): Prisma.ExpenseWhereInput => (viewer.role === 'OWNER' ? {} : { events: { some: { kind: 'created', OR: [{ accountId: viewer.id }, { madeById: viewer.id }] } } });

async function timezoneOf(tx: Tx | Db, branchId: string): Promise<Timezone> {
  return (await tx.branch.findUniqueOrThrow({ where: { id: branchId }, select: { timezone: true } })).timezone as Timezone;
}

/** Tanggal yang dipilih menjadi tengah harinya; hari kejadiannya sendiri memakai jam sebenarnya. */
function spentAt(day: string | null, at: Date, today: string, timezone: Timezone): Date {
  if (day === null || day === dayOf(at, timezone)) return at;
  if (day > today) throw new ApiError('VALIDATION', { fields: ['day'] });
  return new Date(dayStart(day, timezone).getTime() + 12 * 3_600_000);
}

const read = async (tx: Tx | Db, where: Prisma.ExpenseWhereInput): Promise<Row> => {
  const row = await tx.expense.findFirst({ where, include });
  if (!row) throw new ApiError('NOT_FOUND');
  return row;
};

export async function listExpenses(db: Db, branchId: string, viewer: Viewer, range: { from: string; to: string }): Promise<ExpenseDto[]> {
  const timezone = await timezoneOf(db, branchId);
  const rows = await db.expense.findMany({
    where: { branchId, spentAt: { gte: dayStart(range.from, timezone), lt: new Date(dayStart(range.to, timezone).getTime() + 24 * 3_600_000) }, ...visibleTo(viewer) },
    include,
    orderBy: [{ spentAt: 'desc' }, { id: 'asc' }],
    take: 1000,
  });
  return rows.map(expenseDto);
}

export function createExpense(ctx: Context, { meta: _, ...input }: z.output<typeof expenseSchema>): Promise<ExpenseDto> {
  const { branchId } = ctx;
  const { id, day, ...fields } = input;
  const createdDigest = createHash('sha256').update(JSON.stringify(input)).digest('hex');
  return inBranch(ctx, async (tx) => {
    const existing = await tx.expense.findUnique({ where: { id }, select: { branchId: true, createdDigest: true } });
    if (existing) {
      if (existing.branchId !== branchId || existing.createdDigest !== createdDigest) throw new ApiError('ID_CONFLICT');
    } else {
      const timezone = await timezoneOf(tx, branchId);
      const at = spentAt(day, ctx.now, dayOf(ctx.recordedAt ?? ctx.now, timezone), timezone);
      await tx.expense.create({ data: { id, branchId, ...fields, spentAt: at, accountId: ctx.accountId, createdDigest } });
      await tx.expenseEvent.create({ data: { id, expenseId: id, kind: 'created', data: {}, ...traceOf(ctx) } });
    }
    return expenseDto(await read(tx, { id }));
  });
}

export function updateExpense(ctx: Context, viewer: Viewer, id: string, input: z.output<typeof expenseUpdateSchema>): Promise<ExpenseDto> {
  const { branchId } = ctx;
  return inBranch(ctx, async (tx) => {
    const before = await read(tx, { id, branchId, ...visibleTo(viewer) });
    if (before.events.some((e) => e.id === input.eventId)) return expenseDto(before);
    if (before.voidedAt) throw new ApiError('EXPENSE_CLOSED');
    if (before.version !== input.baseVersion) throw new ApiError('STALE');
    const timezone = await timezoneOf(tx, branchId);
    const oldDay = dayOf(before.spentAt, timezone);
    const { category, method, amount, note } = input;
    const day = input.day ?? oldDay;
    const next = { category, method, amount, note };
    const changes = Object.fromEntries(
      Object.entries({ ...next, day })
        .map(([key, value]) => [key, [key === 'day' ? oldDay : before[key as keyof typeof next], value]] as const)
        .filter(([, [a, b]]) => a !== b),
    );
    if (Object.keys(changes).length === 0) return expenseDto(before);
    await tx.expense.update({
      where: { id },
      data: { ...next, ...(day === oldDay ? {} : { spentAt: spentAt(day, ctx.now, dayOf(ctx.now, timezone), timezone) }), version: { increment: 1 } },
    });
    await tx.expenseEvent.create({ data: { id: input.eventId, expenseId: id, kind: 'edited', data: changes, ...traceOf(ctx) } });
    return expenseDto(await read(tx, { id }));
  });
}

export function voidExpense(ctx: Context, viewer: Viewer, id: string, input: z.output<typeof expenseVoidSchema>): Promise<ExpenseDto> {
  const { branchId } = ctx;
  return inBranch(ctx, async (tx) => {
    const before = await read(tx, { id, branchId, ...visibleTo(viewer) });
    if (before.voidedAt) return expenseDto(before);
    await tx.expense.update({ where: { id }, data: { voidedAt: ctx.now, voidReason: input.reason, version: { increment: 1 } } });
    await tx.expenseEvent.create({ data: { id: input.eventId, expenseId: id, kind: 'voided', data: { reason: input.reason }, ...traceOf(ctx) } });
    return expenseDto(await read(tx, { id }));
  });
}

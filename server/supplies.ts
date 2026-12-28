/** Stok bahan cabang. Uang belanjanya tetap pengeluaran; di sini hanya sisa barang. */
import { createHash } from 'node:crypto';
import type { z } from 'zod';
import type { SupplyDto, SupplyMoveDto } from '../shared/api';
import type { SupplyMoveKind } from '../shared/domain';
import { supplyValue } from '../shared/money';
import type { supplyMoveSchema, supplySchema, supplyUpdateSchema } from '../shared/schemas';
import { inBranch, traceOf, type Context } from './context';
import type { Tx } from './db';
import { ApiError } from './errors';
import type { Prisma } from './generated/prisma/client';

const include = {
  _count: { select: { moves: true } },
  moves: { orderBy: [{ at: 'desc' }, { id: 'asc' }], take: 20, include: { account: { select: { name: true } } } },
} satisfies Prisma.SupplyInclude;
type Row = Prisma.SupplyGetPayload<{ include: typeof include }>;

const supplyDto = (row: Row): SupplyDto => ({
  id: row.id,
  name: row.name,
  unit: row.unit,
  onHand: row.onHand,
  lowAt: row.lowAt,
  unitCost: row.unitCost,
  value: supplyValue(row.onHand, row.unitCost),
  note: row.note,
  active: row.active,
  // Bahan yang baru dibuat masih kosong, tetapi belum sempat diisi, jadi belum dihitung habis.
  low: row.active && row._count.moves > 0 && row.onHand <= row.lowAt,
  moved: row._count.moves > 0,
  version: row.version,
  moves: row.moves.map(
    (m): SupplyMoveDto => ({
      id: m.id,
      kind: m.kind,
      qty: m.qty,
      delta: m.delta,
      onHandAfter: m.onHandAfter,
      note: m.note,
      unitCost: m.unitCost,
      by: m.account.name,
      at: m.at.toISOString(),
    }),
  ),
});

const rank = (s: SupplyDto) => (!s.active ? 2 : s.low ? 0 : 1);

const read = async (tx: Tx, where: Prisma.SupplyWhereInput): Promise<Row> => {
  const row = await tx.supply.findFirst({ where, include });
  if (!row) throw new ApiError('NOT_FOUND');
  return row;
};

const digestOf = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export async function listSupplies(ctx: Context): Promise<SupplyDto[]> {
  const rows = await ctx.db.supply.findMany({ where: { branchId: ctx.branchId }, include, take: 200 });
  return rows.map(supplyDto).sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'id'));
}

export function createSupply(ctx: Context, input: z.output<typeof supplySchema>): Promise<SupplyDto> {
  const { branchId } = ctx;
  const createdDigest = digestOf(input);
  return inBranch(ctx, async (tx) => {
    const existing = await tx.supply.findUnique({ where: { id: input.id }, select: { branchId: true, createdDigest: true } });
    if (existing) {
      if (existing.branchId !== branchId || existing.createdDigest !== createdDigest) throw new ApiError('ID_CONFLICT');
    } else {
      await tx.supply.create({
        data: { id: input.id, branchId, name: input.name, unit: input.unit, lowAt: input.lowAt, unitCost: input.unitCost, note: input.note, createdDigest },
      });
    }
    return supplyDto(await read(tx, { id: input.id }));
  });
}

export function updateSupply(ctx: Context, id: string, input: z.output<typeof supplyUpdateSchema>): Promise<SupplyDto> {
  const { branchId } = ctx;
  return inBranch(ctx, async (tx) => {
    const before = await read(tx, { id, branchId });
    if (before.version !== input.baseVersion) throw new ApiError('STALE');
    if (input.unit !== before.unit && (before._count.moves > 0 || before.onHand !== 0)) throw new ApiError('VALIDATION', { fields: ['unit'] });
    const next = { name: input.name, unit: input.unit, lowAt: input.lowAt, unitCost: input.unitCost, note: input.note, active: input.active };
    const changed = (Object.keys(next) as (keyof typeof next)[]).some((key) => before[key] !== next[key]);
    if (!changed) return supplyDto(before);
    await tx.supply.update({ where: { id }, data: { ...next, version: { increment: 1 } } });
    await rememberPrice(tx, id, before.unitCost, input.unitCost);
    return supplyDto(await read(tx, { id }));
  });
}

/** Pemakaian yang tercatat sebelum harga diisi ikut harga pertama yang diketahui. Harga yang sudah ada tidak ditimpa. */
function rememberPrice(tx: Tx, supplyId: string, previous: number, price: number) {
  if (previous !== 0 || price <= 0) return Promise.resolve();
  return tx.supplyMove.updateMany({ where: { supplyId, unitCost: 0 }, data: { unitCost: price } });
}

function nextOnHand(kind: SupplyMoveKind, onHand: number, qty: number): number {
  if (kind === 'in') return onHand + qty;
  if (kind === 'out') return onHand - qty;
  return qty;
}

export function moveSupply(ctx: Context, supplyId: string, input: z.output<typeof supplyMoveSchema>): Promise<SupplyDto> {
  const { branchId } = ctx;
  const createdDigest = digestOf(input);
  return inBranch(ctx, async (tx) => {
    const again = await tx.supplyMove.findUnique({ where: { id: input.id }, select: { supplyId: true, createdDigest: true } });
    if (again) {
      if (again.supplyId !== supplyId || again.createdDigest !== createdDigest) throw new ApiError('ID_CONFLICT');
      return supplyDto(await read(tx, { id: supplyId, branchId }));
    }
    const [locked] = await tx.$queryRaw<{ onHand: number; unitCost: number; active: boolean }[]>`SELECT "onHand", "unitCost", active FROM "Supply" WHERE id = ${supplyId}::uuid AND "branchId" = ${branchId}::uuid FOR UPDATE`;
    if (!locked) throw new ApiError('NOT_FOUND');
    if (!locked.active) throw new ApiError('SUPPLY_INACTIVE');
    const onHandAfter = nextOnHand(input.kind, locked.onHand, input.qty);
    if (onHandAfter < 0) throw new ApiError('STOCK_TOO_LOW');
    // Pakai dan hitung ulang memakai harga yang sedang berlaku. Hanya barang masuk yang boleh menggantinya.
    const price = input.kind === 'in' && input.unitCost !== undefined ? input.unitCost : locked.unitCost;
    await tx.supplyMove.create({
      data: {
        id: input.id,
        supplyId,
        branchId,
        kind: input.kind,
        qty: input.qty,
        delta: onHandAfter - locked.onHand,
        onHandAfter,
        unitCost: price,
        note: input.note,
        createdDigest,
        ...traceOf(ctx),
      },
    });
    await tx.supply.update({
      where: { id: supplyId },
      data: { onHand: onHandAfter, version: { increment: 1 }, ...(input.kind === 'in' && price !== locked.unitCost ? { unitCost: price } : {}) },
    });
    await rememberPrice(tx, supplyId, locked.unitCost, price);
    return supplyDto(await read(tx, { id: supplyId }));
  });
}

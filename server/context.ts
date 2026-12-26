/** Siapa, di cabang mana, dan kapan: bekal semua perubahan di satu cabang. */
import { STAFF_ROLES } from '../shared/domain';
import type { Meta } from '../shared/schemas';
import type { Db, Tx } from './db';
import { ApiError } from './errors';
import { stampOf } from './stamp';

export interface Context {
  db: Db;
  branchId: string;
  /** Orang yang sesinya mengirim perubahan ini. */
  accountId: string;
  /** Waktu kejadian. */
  now: Date;
  /** Jam server saat perubahan masuk; sama dengan `now` bila tidak lewat antrean. */
  recordedAt?: Date;
  doubt?: boolean;
  /** Pembuat aslinya, bila perubahan dikirimkan orang lain. */
  madeById?: string | null;
}

export async function contextFor(db: Db, branchId: string, accountId: string, meta: Meta | undefined, recordedAt = new Date()): Promise<Context> {
  const { at, doubt } = stampOf(meta, recordedAt);
  const context: Context = { db, branchId, accountId, now: at, recordedAt, doubt };
  if (!meta || meta.by === accountId) return context;
  // Perubahan milik Dedi tidak boleh diam-diam tercatat atas nama Sari yang kebetulan sedang masuk.
  if (!meta.takeover) throw new ApiError('ACTOR_MISMATCH');
  const maker = await db.account.findFirst({
    where: { id: meta.by, role: { in: [...STAFF_ROLES] }, OR: [{ role: 'OWNER' }, { branches: { some: { branchId } } }] },
    select: { id: true },
  });
  if (!maker) throw new ApiError('ACTOR_MISMATCH');
  return { ...context, madeById: maker.id };
}

/**
 * Satu transaksi yang mengunci baris Branch lebih dulu, jadi perubahan di satu cabang berjalan berurutan:
 * nomor tag, sisa bayar, dan kursor sinkron tidak bisa balapan.
 */
export async function inBranch<T>({ db, branchId }: Pick<Context, 'db' | 'branchId'>, work: (tx: Tx, rev: number) => Promise<T>): Promise<T> {
  return db.$transaction(
    async (tx) => {
      const [branch] = await tx.$queryRaw<{ rev: number }[]>`UPDATE "Branch" SET rev = rev + 1 WHERE id = ${branchId}::uuid AND active RETURNING rev`;
      if (!branch) throw new ApiError('NOT_FOUND');
      return work(tx, branch.rev);
    },
    { maxWait: 5_000, timeout: 10_000 },
  );
}

/** Kolom jejak yang sama untuk kejadian pesanan dan pengeluaran. */
export const traceOf = ({ accountId, now, recordedAt, doubt, madeById }: Context) => ({
  accountId,
  madeById: madeById ?? null,
  at: now,
  recordedAt: recordedAt ?? now,
  clockDoubt: doubt ?? false,
});

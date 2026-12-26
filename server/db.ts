import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Prisma } from './generated/prisma/client';

export type Db = PrismaClient;
export type Tx = Prisma.TransactionClient;

/**
 * Sesi selalu UTC: driver menulis dan membaca jam tanpa zona, jadi di PostgreSQL berzona lain semua jam akan bergeser.
 * `schema` hanya dipakai tes.
 */
export const createDb = (connectionString: string, schema?: string): Db =>
  new PrismaClient({ adapter: new PrismaPg({ connectionString, max: 10, options: `-c TimeZone=UTC${schema ? ` -c search_path=${schema}` : ''}` }, { schema }) });

/** Kode galat Prisma, misalnya P2002 (nilai unik sudah ada). */
export const prismaCode = (error: unknown) =>
  error instanceof Error && 'code' in error && typeof error.code === 'string' && /^P\d{4}$/.test(error.code) ? error.code : null;

/**
 * Database sedang mati, penuh, atau terlalu sibuk: bukan salah permintaannya, jadi perangkat boleh mencoba lagi nanti.
 * P1xxx = tidak tersambung, P2024 = antre koneksi habis waktu, P2028 = transaksi habis waktu, P2034 = kalah rebutan kunci.
 */
export function databaseIsAway(error: unknown): boolean {
  const code = prismaCode(error);
  if (!code) return false;
  return /^P1\d{3}$|^P20(24|28|34)$/.test(code) || (code === 'P2010' && /reach database|connection|too many clients/i.test((error as Error).message));
}

/** Kunci bersama untuk perubahan tingkat toko (staf, layanan, profil), supaya aturan "minimal satu" tidak bisa disalip. */
export async function lockShop(tx: Tx) {
  await tx.$queryRaw`SELECT id FROM "Shop" WHERE id = 1 FOR UPDATE`;
}

/** Perangkat lain memuat ulang harga, promo, paket, dan daftar stafnya. */
export const bumpConfig = (tx: Tx) => tx.shop.update({ where: { id: 1 }, data: { configRev: { increment: 1 } } });

import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Prisma } from './generated/prisma/client';

export type Db = PrismaClient;
export type Tx = Prisma.TransactionClient;

export const createDb = (connectionString: string): Db => new PrismaClient({ adapter: new PrismaPg({ connectionString, max: 10 }) });

/** Kode galat Prisma, misalnya P2002 (nilai unik sudah ada). */
export const prismaCode = (error: unknown) =>
  error instanceof Error && 'code' in error && typeof error.code === 'string' && /^P\d{4}$/.test(error.code) ? error.code : null;

/** Kunci bersama untuk perubahan tingkat toko (staf, layanan, profil), supaya aturan "minimal satu" tidak bisa disalip. */
export async function lockShop(tx: Tx) {
  await tx.$queryRaw`SELECT id FROM "Shop" WHERE id = 1 FOR UPDATE`;
}

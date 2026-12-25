/**
 * Kode setup: bukti bahwa orang yang mendaftarkan toko memang memegang servernya.
 * Tanpa ini, siapa pun di jaringan yang membuka alamatnya lebih dulu bisa menjadi Owner.
 */
import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import type { Db, Tx } from './db';

const ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ23456789';
const normalize = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');
const digest = (code: string) => createHash('sha256').update(`setup:${normalize(code)}`).digest('hex');

/** Membuat kode baru dan membatalkan yang lama. Null bila toko sudah disiapkan. */
export async function issueSetupCode(db: Db): Promise<string | null> {
  if (await db.shop.findUnique({ where: { id: 1 } })) return null;
  const chars = Array.from({ length: 12 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  const code = chars.replace(/(.{4})(?=.)/g, '$1-');
  await db.setupCode.upsert({ where: { id: 1 }, create: { id: 1, codeHash: digest(code) }, update: { codeHash: digest(code), createdAt: new Date() } });
  return code;
}

export async function isSetupCode(db: Db | Tx, code: string): Promise<boolean> {
  const row = await db.setupCode.findUnique({ where: { id: 1 } });
  return !!row && timingSafeEqual(Buffer.from(row.codeHash), Buffer.from(digest(code)));
}

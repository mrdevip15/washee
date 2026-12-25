/**
 * Pembatas percobaan di database. Setiap percobaan dihitung DULU, baru PIN-nya diperiksa,
 * sehingga banyak permintaan serentak tidak bisa lolos bersama-sama.
 */
import { createHash } from 'node:crypto';
import { isIP } from 'node:net';
import type { Db } from '../db';
import { ApiError } from '../errors';

export interface Policy {
  max: number;
  windowMs: number;
  lockMs: number;
  maxLockMs: number;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** Kunci makin lama bila berulang; hitungan berulangnya dilupakan setelah sehari tenang. */
const STRIKES_FORGET_MS = 24 * HOUR;

export const ACCOUNT_POLICY: Policy = { max: 5, windowMs: 15 * MINUTE, lockMs: 5 * MINUTE, maxLockMs: 4 * HOUR };
export const IP_POLICY: Policy = { max: 30, windowMs: 15 * MINUTE, lockMs: 15 * MINUTE, maxLockMs: 4 * HOUR };

export const accountKey = (username: string) => `acct:${createHash('sha256').update(username.trim().toLowerCase()).digest('hex')}`;

/** IPv4 utuh; IPv6 per blok /64 karena satu pelanggan internet biasanya memegang satu blok penuh. */
export function ipKey(ip: string | undefined): string {
  const address = (ip ?? 'unknown').replace(/^::ffff:(?=\d+\.)/i, '').replace(/%.*$/, '');
  if (isIP(address) !== 6) return `ip:${address.slice(0, 60)}`;
  const [head, tail] = address.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return `ip:${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}/64`;
}

export interface Ticket {
  key: string;
  lockedNow: boolean;
  policy: Policy;
}

/** Menghitung satu percobaan. Melempar TOO_MANY_ATTEMPTS bila sedang dikunci. */
export async function takeAttempt(db: Db, key: string, policy: Policy, now = new Date()): Promise<Ticket> {
  const outcome = await db.$transaction(async (tx) => {
    await tx.$executeRaw`INSERT INTO "Throttle" (key, attempts, strikes, "windowStart", "updatedAt") VALUES (${key}, 0, 0, ${now}, ${now}) ON CONFLICT (key) DO NOTHING`;
    await tx.$queryRaw`SELECT key FROM "Throttle" WHERE key = ${key} FOR UPDATE`;
    const row = await tx.throttle.findUniqueOrThrow({ where: { key } });
    if (row.lockedUntil && row.lockedUntil > now) return { retryAfter: Math.ceil((row.lockedUntil.getTime() - now.getTime()) / 1000) };

    const strikes = now.getTime() - row.updatedAt.getTime() > STRIKES_FORGET_MS ? 0 : row.strikes;
    const fresh = now.getTime() - row.windowStart.getTime() > policy.windowMs;
    const attempts = (fresh ? 0 : row.attempts) + 1;
    const lockedNow = attempts >= policy.max;
    const lock = Math.min(policy.lockMs * 2 ** Math.min(strikes, 20), policy.maxLockMs);
    await tx.throttle.update({
      where: { key },
      data: {
        attempts: lockedNow ? 0 : attempts,
        strikes: lockedNow ? strikes + 1 : strikes,
        windowStart: fresh || lockedNow ? now : row.windowStart,
        lockedUntil: lockedNow ? new Date(now.getTime() + lock) : null,
        updatedAt: now,
      },
    });
    return { lockedNow };
  });
  if ('retryAfter' in outcome) throw new ApiError('TOO_MANY_ATTEMPTS', { retryAfter: outcome.retryAfter });
  return { key, policy, lockedNow: outcome.lockedNow };
}

/** Percobaan yang ternyata benar tidak ikut dihitung. Hanya membatalkan hitungan miliknya sendiri. */
export async function refundAttempt(db: Db, { key, lockedNow, policy }: Ticket): Promise<void> {
  if (lockedNow) await db.$executeRaw`UPDATE "Throttle" SET attempts = ${policy.max - 1}, strikes = GREATEST(strikes - 1, 0), "lockedUntil" = NULL WHERE key = ${key}`;
  else await db.$executeRaw`UPDATE "Throttle" SET attempts = GREATEST(attempts - 1, 0) WHERE key = ${key}`;
}

export const clearAttempts = (db: Pick<Db, 'throttle'>, key: string) => db.throttle.deleteMany({ where: { key } });

export const forgetOldAttempts = (db: Db, now = new Date()) =>
  db.throttle.deleteMany({ where: { updatedAt: { lt: new Date(now.getTime() - 2 * STRIKES_FORGET_MS) }, OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] } });

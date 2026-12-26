import { createHash, randomBytes } from 'node:crypto';
import type { CookieOptions, NextFunction, Request, Response } from 'express';
import type { Role } from '../../shared/domain';
import type { Db, Tx } from '../db';
import type { Env } from '../env';
import { ApiError } from '../errors';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Staf dan pelanggan memakai cookie yang berbeda, jadi Owner bisa mencoba aplikasi pelanggan tanpa keluar dari tokonya. */
export type Side = 'staff' | 'customer';
/** HP pelanggan milik sendiri dan jarang dibuka, jadi sesinya lebih panjang daripada HP toko yang dipakai bergantian. */
export const SESSION_LIFE: Record<Side, { idle: number; absolute: number }> = {
  staff: { idle: 12 * HOUR, absolute: 7 * DAY },
  customer: { idle: 30 * DAY, absolute: 90 * DAY },
};
const TOUCH_MS = 5 * 60_000;

export interface Actor {
  id: string;
  role: Role;
  name: string;
  username: string;
  /** Hanya untuk peran CUSTOMER. */
  customerId: string | null;
  tokenHash: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Locals {
      actor?: Actor;
    }
  }
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/**
 * Awalan __Host- membuat browser menolak cookie tanpa Secure atau dari subdomain lain. Di uji lokal (http) namanya memuat
 * port, karena cookie tidak membedakan port: masuk ke mode demo tidak boleh mengeluarkan orang dari aplikasinya.
 */
export const cookieName = (env: Pick<Env, 'secure' | 'listen'>, side: Side = 'staff') => {
  const name = side === 'staff' ? 'tl_session' : 'tl_customer';
  return env.secure ? `__Host-${name}` : [name, ...env.listen.slice(0, 1).map((l) => l.port)].join('_');
};
const cookieOptions = (env: Pick<Env, 'secure'>): CookieOptions => ({ httpOnly: true, secure: env.secure, sameSite: 'strict', path: '/' });

/** Menghapus sesi lama milik cookie ini (bila ada), supaya token selalu baru setelah masuk. */
export async function createSession(tx: Tx, accountId: string, side: Side, now = new Date()): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await tx.session.create({
    data: { tokenHash: hashToken(token), accountId, createdAt: now, lastSeenAt: now, expiresAt: new Date(now.getTime() + SESSION_LIFE[side].absolute) },
  });
  return token;
}

export const setSessionCookie = (res: Response, env: Env, token: string, side: Side = 'staff') =>
  res.cookie(cookieName(env, side), token, { ...cookieOptions(env), maxAge: SESSION_LIFE[side].absolute });
export const clearSessionCookie = (res: Response, env: Env, side: Side = 'staff') => res.clearCookie(cookieName(env, side), cookieOptions(env));

export function readToken(req: Request, env: Pick<Env, 'secure' | 'listen'>, side: Side = 'staff'): string | null {
  const name = `${cookieName(env, side)}=`;
  const found = (req.headers.cookie ?? '').split(';').map((c) => c.trim()).find((c) => c.startsWith(name));
  const token = found?.slice(name.length);
  return token && /^[\w-]{43}$/.test(token) ? token : null;
}

export async function findActor(db: Db, token: string | null, now = new Date()): Promise<Actor | null> {
  if (!token) return null;
  const tokenHash = hashToken(token);
  const session = await db.session.findUnique({ where: { tokenHash }, include: { account: { include: { customer: { select: { branch: { select: { active: true } } } } } } } });
  if (!session) return null;
  const idle = now.getTime() - session.lastSeenAt.getTime();
  const closedBranch = session.account.role === 'CUSTOMER' && session.account.customerId !== null && !session.account.customer?.branch.active;
  if (closedBranch || session.expiresAt <= now || idle > SESSION_LIFE[session.account.role === 'CUSTOMER' ? 'customer' : 'staff'].idle || !session.account.active) {
    await db.session.deleteMany({ where: { tokenHash } });
    return null;
  }
  if (idle > TOUCH_MS) await db.session.updateMany({ where: { tokenHash }, data: { lastSeenAt: now } });
  const { id, role, name, username, customerId } = session.account;
  return { id, role, name, username, customerId, tokenHash };
}

/** Penjaga rute: harus masuk dan punya salah satu peran ini. */
export const requireRole =
  (db: Db, env: Env, ...roles: Role[]) =>
  async (req: Request, res: Response, next: NextFunction) => {
    const actor = await findActor(db, readToken(req, env, roles.includes('CUSTOMER') ? 'customer' : 'staff'));
    if (!actor) throw new ApiError('UNAUTHENTICATED');
    if (!roles.includes(actor.role)) throw new ApiError('FORBIDDEN');
    res.locals.actor = actor;
    next();
  };

export const actorOf = (res: Response): Actor => {
  if (!res.locals.actor) throw new ApiError('UNAUTHENTICATED');
  return res.locals.actor;
};

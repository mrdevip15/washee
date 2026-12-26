import { createHash, randomBytes } from 'node:crypto';
import type { CookieOptions, NextFunction, Request, Response } from 'express';
import type { Role } from '../../shared/domain';
import type { Db, Tx } from '../db';
import type { Env } from '../env';
import { ApiError } from '../errors';

const HOUR = 3_600_000;
/** Keluar sendiri setelah 12 jam tidak dipakai, dan paling lama 7 hari. */
export const IDLE_MS = 12 * HOUR;
export const ABSOLUTE_MS = 7 * 24 * HOUR;
const TOUCH_MS = 5 * 60_000;

export interface Actor {
  id: string;
  role: Role;
  name: string;
  username: string;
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
export const cookieName = (env: Pick<Env, 'secure' | 'listen'>) => (env.secure ? '__Host-tl_session' : ['tl_session', ...env.listen.slice(0, 1).map((l) => l.port)].join('_'));
const cookieOptions = (env: Pick<Env, 'secure'>): CookieOptions => ({ httpOnly: true, secure: env.secure, sameSite: 'strict', path: '/' });

/** Menghapus sesi lama milik cookie ini (bila ada), supaya token selalu baru setelah masuk. */
export async function createSession(tx: Tx, accountId: string, now = new Date()): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await tx.session.create({
    data: { tokenHash: hashToken(token), accountId, createdAt: now, lastSeenAt: now, expiresAt: new Date(now.getTime() + ABSOLUTE_MS) },
  });
  return token;
}

export const setSessionCookie = (res: Response, env: Env, token: string) =>
  res.cookie(cookieName(env), token, { ...cookieOptions(env), maxAge: ABSOLUTE_MS });
export const clearSessionCookie = (res: Response, env: Env) => res.clearCookie(cookieName(env), cookieOptions(env));

export function readToken(req: Request, env: Pick<Env, 'secure' | 'listen'>): string | null {
  const name = `${cookieName(env)}=`;
  const found = (req.headers.cookie ?? '').split(';').map((c) => c.trim()).find((c) => c.startsWith(name));
  const token = found?.slice(name.length);
  return token && /^[\w-]{43}$/.test(token) ? token : null;
}

export async function findActor(db: Db, token: string | null, now = new Date()): Promise<Actor | null> {
  if (!token) return null;
  const tokenHash = hashToken(token);
  const session = await db.session.findUnique({ where: { tokenHash }, include: { account: true } });
  if (!session) return null;
  const idle = now.getTime() - session.lastSeenAt.getTime();
  if (session.expiresAt <= now || idle > IDLE_MS || !session.account.active) {
    await db.session.deleteMany({ where: { tokenHash } });
    return null;
  }
  if (idle > TOUCH_MS) await db.session.updateMany({ where: { tokenHash }, data: { lastSeenAt: now } });
  const { id, role, name, username } = session.account;
  return { id, role, name, username, tokenHash };
}

/** Penjaga rute: harus masuk dan punya salah satu peran ini. */
export const requireRole =
  (db: Db, env: Env, ...roles: Role[]) =>
  async (req: Request, res: Response, next: NextFunction) => {
    const actor = await findActor(db, readToken(req, env));
    if (!actor) throw new ApiError('UNAUTHENTICATED');
    if (!roles.includes(actor.role)) throw new ApiError('FORBIDDEN');
    res.locals.actor = actor;
    next();
  };

export const actorOf = (res: Response): Actor => {
  if (!res.locals.actor) throw new ApiError('UNAUTHENTICATED');
  return res.locals.actor;
};

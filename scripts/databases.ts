/** Pagar untuk skrip yang mengosongkan data: hanya database yang namanya persis disebut. */
import type { Db } from '../server/db';

export const TABLES = '"Shop", "SetupCode", "Throttle", "Service", "Account", "Branch", "Promo", "AuditLog"';

export function requireDatabase(url: string | undefined, name: string): string {
  const actual = url && decodeURIComponent(new URL(url).pathname.slice(1));
  if (actual !== name) throw new Error(`Skrip ini hanya boleh dijalankan pada database ${name}.`);
  return url!;
}

export const emptyAllTables = (db: Pick<Db, '$executeRawUnsafe'>) => db.$executeRawUnsafe(`TRUNCATE ${TABLES} CASCADE`);

/**
 * Server sungguhan di port acak dengan database kosong.
 * Bawaan: PGlite (PostgreSQL di dalam proses). Dengan TEST_DATABASE_URL: PostgreSQL asli, satu skema
 * sementara per berkas tes, dan hanya di database yang namanya diawali laundry_app_test.
 */
import { PGlite } from '@electric-sql/pglite';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { PrismaPGlite } from 'pglite-prisma-adapter';
import { emptyAllTables } from '../scripts/databases';
import { createApp } from '../server/app';
import { createDb } from '../server/db';
import type { Env } from '../server/env';
import { PrismaClient } from '../server/generated/prisma/client';
import { recordPrice } from '../server/prices';
import { hashPin } from '../server/security/pin';
import { cookieName, createSession, type Side } from '../server/security/session';
import type { ErrorCode } from '../shared/errors';
import type { Role } from '../shared/domain';

export const ORIGIN = 'http://test.local';
export const testEnv: Env = {
  mode: 'local',
  databaseUrl: 'postgresql://unused',
  pinPepper: 'pepper-khusus-tes-pepper-khusus-tes',
  pinCost: 10,
  listen: [],
  origins: [ORIGIN],
  secure: false,
  trustProxy: 1,
  photoDir: '',
  gowa: null,
};

const migrations = path.resolve('prisma/migrations');
/** Urutan yang sama dengan `prisma migrate deploy`: satu berkas satu kali jalan. */
const migrationFiles = readdirSync(migrations, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort()
  .map((name) => ({ name, sql: readFileSync(path.join(migrations, name, 'migration.sql'), 'utf8') }));

/** Data yang sudah ada sebelum migrasi berikutnya dijalankan. */
export interface OldData {
  after: string;
  sql: string;
}
async function migrate(run: (sql: string) => Promise<unknown>, old?: OldData) {
  if (old && !migrationFiles.some((m) => m.name === old.after)) throw new Error(`Migrasi ${old.after} tidak ada.`);
  for (const { name, sql } of migrationFiles) {
    await run(sql);
    if (name === old?.after) await run(old.sql);
  }
}

export const realPostgres = !!process.env.TEST_DATABASE_URL;

export function assertTestDatabase(url: string) {
  const name = decodeURIComponent(new URL(url).pathname.slice(1));
  if (!/^laundry_app_test(_[a-z0-9]+)?$/.test(name)) throw new Error('Tes hanya boleh memakai database yang namanya diawali laundry_app_test.');
}

export async function openDatabase(old?: OldData): Promise<{ db: PrismaClient; close: () => Promise<void> }> {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    const lite = await PGlite.create();
    await migrate((sql) => lite.exec(sql), old);
    await lite.exec("SET TIME ZONE 'UTC'");
    const db = new PrismaClient({ adapter: new PrismaPGlite(lite) });
    return { db, close: async () => (await db.$disconnect(), await lite.close()) };
  }
  assertTestDatabase(url);
  const schema = `t_${randomBytes(6).toString('hex')}`;
  const admin = new pg.Client({ connectionString: url });
  await admin.connect();
  await admin.query(`CREATE SCHEMA ${schema}`);
  await admin.query(`SET search_path TO ${schema}`);
  try {
    await migrate((sql) => admin.query(sql), old);
  } catch (error) {
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.end();
    throw error;
  }
  const db = createDb(url, schema);
  return {
    db,
    close: async () => {
      await db.$disconnect();
      await admin.query(`DROP SCHEMA ${schema} CASCADE`);
      await admin.end();
    },
  };
}

export interface Reply<T = any> {
  status: number;
  body: T;
  code: ErrorCode | undefined;
  headers: Headers;
}

/** Satu "browser": menyimpan cookie dan mengirim Origin yang benar. */
export class Client {
  cookie = '';
  constructor(
    private base: string,
    readonly ip = '203.0.113.10',
  ) {}

  request(method: string, url: string, body?: BodyInit, headers: Record<string, string> = {}): Promise<Response> {
    return fetch(`${this.base}/api${url}`, {
      method,
      headers: { ...(method === 'GET' ? {} : { origin: ORIGIN }), ...(this.cookie ? { cookie: this.cookie } : {}), 'x-forwarded-for': this.ip, ...headers },
      body,
    });
  }
  private async reply<T>(response: Response): Promise<Reply<T>> {
    for (const line of response.headers.getSetCookie()) this.cookie = line.split(';')[0];
    const text = await response.text();
    const parsed = text ? JSON.parse(text) : undefined;
    return { status: response.status, body: parsed, code: parsed?.error?.code, headers: response.headers };
  }
  async send<T = any>(method: string, url: string, body?: unknown, headers: Record<string, string> = {}): Promise<Reply<T>> {
    const text = body === undefined || typeof body === 'string' ? body : JSON.stringify(body);
    return this.reply<T>(await this.request(method, url, text, { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers }));
  }
  /** Isi biner, misalnya foto. */
  async raw<T = any>(method: string, url: string, body: Uint8Array, type: string, headers: Record<string, string> = {}): Promise<Reply<T>> {
    return this.reply<T>(await this.request(method, url, new Uint8Array(body), { 'content-type': type, ...headers }));
  }
  async download(url: string): Promise<{ status: number; headers: Headers; data: Buffer }> {
    const response = await this.request('GET', url);
    return { status: response.status, headers: response.headers, data: Buffer.from(await response.arrayBuffer()) };
  }
  get = <T = any>(url: string) => this.send<T>('GET', url);
  post = <T = any>(url: string, body?: unknown) => this.send<T>('POST', url, body);
  put = <T = any>(url: string, body?: unknown) => this.send<T>('PUT', url, body);
}

export interface TestServer {
  db: PrismaClient;
  client: (ip?: string) => Client;
  /** Sesi langsung tanpa lewat login, supaya tes lain tidak menunggu hash PIN. `door`: cookie yang dipakai; bawaannya sesuai peran. */
  signIn: (accountId: string, ip?: string, door?: Side) => Promise<Client>;
  /** Mengosongkan semua tabel di antara tes. */
  reset: () => Promise<void>;
  photoDir: string;
  /** Proses baru di atas database yang sama: meniru server yang dinyalakan ulang. */
  restart: () => Promise<void>;
  close: () => Promise<void>;
}

export async function startServer(base_: Env = testEnv): Promise<TestServer> {
  const { db, close } = await openDatabase();
  const env = { ...base_, photoDir: mkdtempSync(path.join(tmpdir(), 'laundry-foto-')) };
  let server: Server;
  let base = '';
  const listen = () =>
    new Promise<void>((resolve) => {
      server = createApp({ db, env, log: (message, error) => console.error('SERVER', message, error) }).listen(0, '127.0.0.1', () => {
        base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
        resolve();
      });
    });
  const stop = () => new Promise<void>((resolve) => (server.closeAllConnections(), server.close(() => resolve())));
  await listen();
  return {
    db,
    client: (ip) => new Client(base, ip),
    signIn: async (accountId, ip, door) => {
      const client = new Client(base, ip);
      const { role } = await db.account.findUniqueOrThrow({ where: { id: accountId } });
      const side = role === 'CUSTOMER' ? 'customer' : 'staff';
      client.cookie = `${cookieName(env, door ?? side)}=${await db.$transaction((tx) => createSession(tx, accountId, side))}`;
      return client;
    },
    reset: async () => {
      await emptyAllTables(db);
    },
    restart: async () => {
      await stop();
      await listen();
    },
    photoDir: env.photoDir,
    close: async () => {
      await stop();
      await close();
      rmSync(env.photoDir, { recursive: true, force: true });
    },
  };
}

export const PIN = { owner: '135790', admin: '246801', other: '975310' };

let hashes: Promise<Record<keyof typeof PIN, string>> | undefined;
const pinHashes = () =>
  (hashes ??= (async () => ({
    owner: await hashPin(PIN.owner, testEnv),
    admin: await hashPin(PIN.admin, testEnv),
    other: await hashPin(PIN.other, testEnv),
  }))());

export interface Seeded {
  branchA: string;
  branchB: string;
  owner: string;
  adminA: string;
  adminB: string;
  customerAccount: string;
  kiloan: string;
  bedcover: string;
  carpet: string;
}

/** Toko dengan dua cabang, satu Owner, satu Admin per cabang, dan satu akun pelanggan. */
export async function seedShop(db: PrismaClient): Promise<Seeded> {
  const hash = await pinHashes();
  const id = () => randomUUID();
  const s: Seeded = { branchA: id(), branchB: id(), owner: id(), adminA: id(), adminB: id(), customerAccount: id(), kiloan: id(), bedcover: id(), carpet: id() };
  const place = { address: 'Jl. Contoh 1', phone: '0800-0000-0000' };
  await db.shop.create({ data: { id: 1, name: 'Laundry Tes' } });
  await db.branch.createMany({
    data: [
      // Cabang pertama yang tampil bagi Owner selalu A.
      { id: s.branchA, name: 'A', timezone: 'Asia/Jakarta', createdAt: new Date(Date.now() - 60_000), ...place },
      { id: s.branchB, name: 'B', timezone: 'Asia/Jayapura', ...place },
    ],
  });
  const account = (accountId: string, username: string, role: Role, pinHash: string, branchId?: string) =>
    db.account.create({ data: { id: accountId, username, name: username, role, pinHash, branches: branchId ? { create: { branchId } } : undefined } });
  await account(s.owner, 'owner', 'OWNER', hash.owner);
  await account(s.adminA, 'admin.a', 'ADMIN', hash.admin, s.branchA);
  await account(s.adminB, 'admin.b', 'ADMIN', hash.other, s.branchB);
  await account(s.customerAccount, 'pelanggan', 'CUSTOMER', hash.other, s.branchA);
  await db.service.createMany({
    data: [
      { id: s.kiloan, name: 'Cuci setrika', nameEn: 'Wash & iron', unit: 'kg', priceRegular: 8000, hoursRegular: 48, priceExpress: 13000, hoursExpress: 8, position: 0 },
      { id: s.bedcover, name: 'Bed cover', unit: 'item', priceRegular: 30000, hoursRegular: 72, priceExpress: 45000, hoursExpress: 24, position: 1 },
      { id: s.carpet, name: 'Karpet', unit: 'm2', priceRegular: 15000, hoursRegular: 96, position: 2 },
    ],
  });
  await db.$transaction(async (tx) => {
    for (const id of [s.kiloan, s.bedcover, s.carpet]) await recordPrice(tx, id);
  });
  return s;
}

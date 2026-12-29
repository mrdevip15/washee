/** Akun staf, PIN, dan setup pertama. */
import { randomInt, randomUUID } from 'node:crypto';
import type { z } from 'zod';
import type { StaffDto } from '../shared/api';
import type { StaffRole } from '../shared/domain';
import { DEMO_PINS } from '../shared/demo-pins';
import { isWeakPin } from '../shared/pin';
import type { setupSchema, staffCreateSchema, staffUpdateSchema } from '../shared/schemas';
import { bumpConfig, lockShop, type Db, type Tx } from './db';
import type { Env } from './env';
import { ApiError } from './errors';
import { recordPrice } from './prices';
import { hashPin, verifyPin } from './security/pin';
import { createSession, type Side } from './security/session';
import { ACCOUNT_POLICY, accountKey, clearAttempts, IP_POLICY, refundAttempt, takeAttempt } from './security/throttle';
import { isSetupCode } from './setup-code';

export const audit = (tx: Tx | Db, accountId: string | null, action: string, data: object) =>
  tx.auditLog.create({ data: { id: randomUUID(), accountId, action, data } });

export const refuseWeakPin = (pin: string) => {
  if (isWeakPin(pin)) throw new ApiError('WEAK_PIN');
};

/** Staf dan pelanggan masuk lewat pintu yang berbeda; akun pelanggan tidak pernah menghasilkan sesi staf, dan sebaliknya. */
export async function login(db: Db, env: Env, side: Side, input: { username: string; pin: string }, ip: string): Promise<string> {
  const username = input.username.trim().toLowerCase();
  const ipTicket = await takeAttempt(db, ip, IP_POLICY);
  // Nama yang tidak terdaftar ikut dihitung dan dikunci, supaya jawabannya tidak membedakan akun nyata.
  const accountTicket = await takeAttempt(db, accountKey(username), ACCOUNT_POLICY);

  const account = await db.account.findUnique({ where: { username } });
  const usable = account?.active && (account.role === 'CUSTOMER') === (side === 'customer') ? account : null;
  const correct = await verifyPin(input.pin, usable?.pinHash ?? null, env);
  if (!usable || !correct) throw new ApiError('LOGIN_FAILED');

  const token = await db.$transaction(async (tx) => {
    // Kunci akun, lalu pastikan PIN dan statusnya belum berubah sejak diperiksa di atas.
    const [current] = await tx.$queryRaw<{ pinHash: string; active: boolean }[]>`SELECT "pinHash", active FROM "Account" WHERE id = ${usable.id}::uuid FOR UPDATE`;
    if (!current?.active || current.pinHash !== usable.pinHash) throw new ApiError('LOGIN_FAILED');
    return createSession(tx, usable.id, side);
  });
  await clearAttempts(db, accountTicket.key);
  await refundAttempt(db, ipTicket);
  return token;
}

/** Mengganti PIN dan mematikan SEMUA sesi akun itu dalam transaksi yang sama. */
async function replacePin(tx: Tx, accountId: string, username: string, pinHash: string) {
  await tx.account.update({ where: { id: accountId }, data: { pinHash } });
  await tx.session.deleteMany({ where: { accountId } });
  await clearAttempts(tx, accountKey(username));
}

export async function changeOwnPin(db: Db, env: Env, side: Side, accountId: string, input: { currentPin: string; newPin: string }): Promise<string> {
  refuseWeakPin(input.newPin);
  // PIN contoh milik akun demo lain sama terbukanya dengan yang sedang diganti.
  if (DEMO_PINS.includes(input.newPin) && (await db.shop.findUnique({ where: { id: 1 } }))?.demo) throw new ApiError('WEAK_PIN');
  const account = await db.account.findUniqueOrThrow({ where: { id: accountId } });
  const ticket = await takeAttempt(db, accountKey(account.username), ACCOUNT_POLICY);
  if (!(await verifyPin(input.currentPin, account.pinHash, env))) throw new ApiError('WRONG_CURRENT_PIN');
  await refundAttempt(db, ticket);
  const pinHash = await hashPin(input.newPin, env);
  return db.$transaction(async (tx) => {
    await replacePin(tx, account.id, account.username, pinHash);
    await audit(tx, accountId, 'pin.changed', {});
    return createSession(tx, account.id, side);
  });
}

const staffDto = (a: { id: string; name: string; jobTitle: string; username: string; role: string; active: boolean }): StaffDto => ({
  id: a.id,
  name: a.name,
  jobTitle: a.jobTitle,
  username: a.username,
  role: a.role as StaffRole,
  active: a.active,
});

const STAFF = { role: { in: ['OWNER', 'ADMIN'] as StaffRole[] } };

export async function listStaff(db: Db): Promise<StaffDto[]> {
  const staff = await db.account.findMany({ where: STAFF, orderBy: [{ active: 'desc' }, { createdAt: 'asc' }] });
  return staff.map(staffDto);
}

async function refuseTakenUsername(tx: Tx, username: string, exceptId?: string) {
  const taken = await tx.account.findUnique({ where: { username }, select: { id: true } });
  if (taken && taken.id !== exceptId) throw new ApiError('USERNAME_TAKEN');
}

export async function createStaff(db: Db, env: Env, actorId: string, input: z.output<typeof staffCreateSchema>): Promise<StaffDto> {
  refuseWeakPin(input.pin);
  const { pin, ...fields } = input;
  const pinHash = await hashPin(pin, env);
  return db.$transaction(async (tx) => {
    await lockShop(tx);
    const existing = await tx.account.findUnique({ where: { id: input.id } });
    if (existing) {
      if (existing.username !== input.username) throw new ApiError('ID_CONFLICT');
      return staffDto(existing);
    }
    await refuseTakenUsername(tx, input.username);
    const branches = await tx.branch.findMany({ where: { active: true }, select: { id: true } });
    const account = await tx.account.create({ data: { ...fields, pinHash, branches: { create: branches.map((b) => ({ branchId: b.id })) } } });
    await bumpConfig(tx);
    await audit(tx, actorId, 'staff.created', { staffId: account.id, name: account.name, role: account.role });
    return staffDto(account);
  });
}

export async function updateStaff(db: Db, actorId: string, id: string, input: z.output<typeof staffUpdateSchema>): Promise<StaffDto> {
  return db.$transaction(async (tx) => {
    await lockShop(tx);
    const before = await tx.account.findFirst({ where: { id, ...STAFF } });
    if (!before) throw new ApiError('NOT_FOUND');
    await refuseTakenUsername(tx, input.username, id);
    const losesOwner = before.role === 'OWNER' && before.active && !(input.role === 'OWNER' && input.active);
    if (losesOwner && (await tx.account.count({ where: { role: 'OWNER', active: true, id: { not: id } } })) === 0) throw new ApiError('LAST_OWNER');

    const after = await tx.account.update({ where: { id }, data: input });
    // Hak akses berubah atau dicabut: semua perangkatnya harus masuk ulang.
    if (!after.active || after.role !== before.role) await tx.session.deleteMany({ where: { accountId: id } });
    await bumpConfig(tx);
    await audit(tx, actorId, 'staff.updated', { staffId: id, before: staffDto(before), after: staffDto(after) });
    return staffDto(after);
  });
}

export async function resetStaffPin(db: Db, env: Env, actorId: string, id: string, pin: string): Promise<void> {
  // PIN sendiri lewat /me/pin, yang meminta PIN lama; HP Owner yang tertinggal terbuka tidak cukup untuk mengambil alih.
  if (id === actorId) throw new ApiError('FORBIDDEN');
  refuseWeakPin(pin);
  const pinHash = await hashPin(pin, env);
  await db.$transaction(async (tx) => {
    const account = await tx.account.findFirst({ where: { id, ...STAFF } });
    if (!account) throw new ApiError('NOT_FOUND');
    await replacePin(tx, id, account.username, pinHash);
    await audit(tx, actorId, 'staff.pin_reset', { staffId: id });
  });
}

/** Untuk Owner yang lupa PIN: dijalankan di server (lihat admin.ts), tidak pernah lewat jaringan. */
export async function resetPinOnServer(db: Db, env: Env, username: string): Promise<string | null> {
  const account = await db.account.findFirst({ where: { username: username.trim().toLowerCase(), ...STAFF } });
  if (!account) return null;
  let pin: string;
  do pin = String(randomInt(1_000_000)).padStart(6, '0');
  while (isWeakPin(pin));
  const pinHash = await hashPin(pin, env);
  await db.$transaction(async (tx) => {
    await replacePin(tx, account.id, account.username, pinHash);
    await audit(tx, null, 'staff.pin_reset_on_server', { staffId: account.id });
  });
  return pin;
}

const SETUP_LOCK = 727_001;

export async function checkSetupCode(db: Db, code: string, ip: string): Promise<void> {
  const refuseSecondSetup = async () => {
    if (await db.shop.findUnique({ where: { id: 1 } })) throw new ApiError('SETUP_DONE');
  };
  await refuseSecondSetup();
  const ticket = await takeAttempt(db, `setup:${ip}`, IP_POLICY);
  if (!(await isSetupCode(db, code))) {
    // Kodenya bisa baru saja hangus karena orang lain selesai lebih dulu; itu bukan kode yang salah.
    await refuseSecondSetup();
    throw new ApiError('SETUP_CODE_WRONG');
  }
  await refundAttempt(db, ticket);
}

export async function runSetup(db: Db, env: Env, input: z.output<typeof setupSchema>, ip: string): Promise<{ token: string; ownerId: string }> {
  // Kode diperiksa sebelum hash PIN yang mahal, lalu sekali lagi di dalam transaksi.
  await checkSetupCode(db, input.code, ip);
  const people = [
    { id: randomUUID(), jobTitle: '', role: 'OWNER' as const, ...input.owner },
    ...input.staff,
  ];
  people.forEach((p) => refuseWeakPin(p.pin));
  if (new Set(people.map((p) => p.username)).size !== people.length) throw new ApiError('USERNAME_TAKEN');
  const hashed: (Omit<(typeof people)[number], 'pin'> & { pinHash: string })[] = [];
  for (const { pin, ...person } of people) hashed.push({ ...person, pinHash: await hashPin(pin, env) });

  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SETUP_LOCK}::bigint)`;
    if (await tx.shop.findUnique({ where: { id: 1 } })) throw new ApiError('SETUP_DONE');
    if (!(await isSetupCode(tx, input.code))) throw new ApiError('SETUP_CODE_WRONG');
    await tx.setupCode.deleteMany();

    const { shopName, ...place } = input.profile;
    await tx.shop.create({ data: { id: 1, name: shopName, noteLang: input.lang } });
    const branch = await tx.branch.create({ data: { id: randomUUID(), name: shopName, ...place } });
    await tx.service.createMany({ data: input.services.map((s, position) => ({ ...s, position })) });
    for (const service of input.services) await recordPrice(tx, service.id);
    for (const [i, person] of hashed.entries()) {
      await tx.account.create({ data: { ...person, createdAt: new Date(Date.now() + i), branches: { create: { branchId: branch.id } } } });
    }
    const ownerId = hashed[0].id;
    await audit(tx, ownerId, 'shop.setup', { shopName, services: input.services.length, staff: input.staff.length });
    return { token: await createSession(tx, ownerId, 'staff'), ownerId };
  });
}

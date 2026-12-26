/**
 * Akun pelanggan. Tidak ada OTP: toko membuka chat WhatsApp ke nomor yang tercatat dan mengirimkan link sekali pakai,
 * jadi yang bisa mengaktifkan hanya pemegang nomor itu.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { AccessLinkDto, ActivationDto, CustomerDetailDto } from '../shared/api';
import { phoneKey, waNumber } from '../shared/phone';
import { audit, refuseWeakPin } from './accounts';
import { inBranch, type Context } from './context';
import { closeAccess, customerDetail, revokeLinks } from './customers';
import type { Db, Tx } from './db';
import type { Env } from './env';
import { ApiError } from './errors';
import { newToken } from './order-store';
import { hashPin } from './security/pin';
import { createSession } from './security/session';
import { accountKey, clearAttempts, IP_POLICY, refundAttempt, takeAttempt } from './security/throttle';

const VALID_MS = 72 * 3_600_000;
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** Nama masuk pelanggan: nomornya, dalam bentuk yang tidak bisa ditulis sebagai nama pengguna staf. */
export const phoneUsername = (phone: string): string | null => {
  const number = waNumber(phone);
  return number && `+${number}`;
};

async function refuseTakenPhone(tx: Tx, username: string, customerId: string): Promise<void> {
  const taken = await tx.account.findUnique({ where: { username }, select: { customerId: true } });
  if (taken && taken.customerId !== customerId) throw new ApiError('PHONE_HAS_ACCOUNT');
}

export async function createAccessLink(ctx: Context, customerId: string): Promise<AccessLinkDto> {
  const { db, branchId, accountId, now } = ctx;
  const token = newToken();
  const expiresAt = new Date(now.getTime() + VALID_MS);
  await inBranch(ctx, async (tx) => {
    const customer = await tx.customer.findFirst({ where: { id: customerId, branchId } });
    if (!customer) throw new ApiError('NOT_FOUND');
    const username = phoneUsername(customer.phone);
    if (!username) throw new ApiError('PHONE_NOT_WHATSAPP');
    await refuseTakenPhone(tx, username, customerId);
    await revokeLinks(tx, customerId, now);
    await tx.accessLink.create({ data: { id: randomUUID(), customerId, tokenHash: hashToken(token), phoneKey: customer.phoneKey, accountId, createdAt: now, expiresAt } });
    await audit(tx, accountId, 'access.invited', { customerId });
  });
  return { token, expiresAt: expiresAt.toISOString(), detail: await customerDetail(db, branchId, customerId) };
}

export async function closeCustomerAccess(ctx: Context, customerId: string): Promise<CustomerDetailDto> {
  const { db, branchId, accountId } = ctx;
  await inBranch(ctx, async (tx) => {
    if (!(await tx.customer.findFirst({ where: { id: customerId, branchId }, select: { id: true } }))) throw new ApiError('NOT_FOUND');
    if (await closeAccess(tx, customerId)) await audit(tx, accountId, 'access.closed', { customerId });
  });
  return customerDetail(db, branchId, customerId);
}

async function findLink(db: Db | Tx, token: string) {
  const link = await db.accessLink.findUnique({ where: { tokenHash: hashToken(token) }, include: { customer: { include: { account: { select: { id: true } }, branch: { select: { active: true } } } } } });
  const usable = link && !link.usedAt && !link.revokedAt && link.expiresAt > new Date() && link.customer.branch.active && link.phoneKey === phoneKey(link.customer.phone);
  if (!usable) throw new ApiError('LINK_INVALID');
  return link;
}

/** Hanya tebakan yang salah yang dihitung. */
async function tryLink(db: Db, token: string, ip: string) {
  const ticket = await takeAttempt(db, `link:${ip}`, IP_POLICY);
  const link = await findLink(db, token);
  await refundAttempt(db, ticket);
  return link;
}

export async function checkActivation(db: Db, token: string, ip: string): Promise<ActivationDto> {
  const { customer } = await tryLink(db, token, ip);
  const shop = await db.shop.findUniqueOrThrow({ where: { id: 1 } });
  return { shopName: shop.name, name: customer.name, renewing: customer.account !== null };
}

/** Memakai link: membuat akunnya, atau mengganti PIN yang terlupa. Semua HP lama keluar. */
export async function activate(db: Db, env: Env, { token, pin }: { token: string; pin: string }, ip: string): Promise<string> {
  const { id } = await tryLink(db, token, ip);
  refuseWeakPin(pin);
  const pinHash = await hashPin(pin, env);
  return db.$transaction(async (tx) => {
    // Dua HP yang membuka link yang sama berbarengan: yang kedua menunggu di sini, lalu mendapati linknya sudah terpakai.
    await tx.$queryRaw`SELECT id FROM "AccessLink" WHERE id = ${id}::uuid FOR UPDATE`;
    const { customer } = await findLink(tx, token);
    const username = phoneUsername(customer.phone)!;
    await refuseTakenPhone(tx, username, customer.id);
    await tx.accessLink.update({ where: { id }, data: { usedAt: new Date() } });
    const fields = { username, name: customer.name, pinHash, active: true };
    const account = await tx.account.upsert({
      where: { customerId: customer.id },
      create: { id: randomUUID(), role: 'CUSTOMER', customerId: customer.id, ...fields },
      update: fields,
    });
    await tx.session.deleteMany({ where: { accountId: account.id } });
    await clearAttempts(tx, accountKey(username));
    await audit(tx, account.id, 'access.activated', { customerId: customer.id });
    return createSession(tx, account.id, 'customer');
  });
}

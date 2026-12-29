/**
 * WhatsApp toko: menyambungkan nomornya, dan mengirim nota lewat GoWA. Tanpa gateway, nota kembali sebagai teks
 * untuk dibuka di WhatsApp perangkat. HTTP tidak duduk di dalam transaksi.
 */
import { createHash } from 'node:crypto';
import QRCode from 'qrcode';
import type { NotaSendDto, WaPairDto, WaStatusDto } from '../shared/api';
import { DICTIONARIES } from '../shared/i18n';
import { isLocalHost, trackUrl } from '../shared/links';
import { dueOf } from '../shared/money';
import { buildNota, notaText } from '../shared/nota';
import { waNumber } from '../shared/phone';
import { dynamicQris } from '../shared/qris';
import type { notaSendSchema } from '../shared/schemas';
import { audit } from './accounts';
import type { Context } from './context';
import type { Db } from './db';
import { customerDto, customerInclude, orderDto, orderInclude, branchDto } from './dto';
import type { Env } from './env';
import { ApiError } from './errors';
import { waLogout, waPairCode, waPairQr, waReconnect, waSendImage, waSendText, waStatus, type Gowa } from './gowa';
import { recordNotaSend } from './orders';
import { takeAttempt, type Policy } from './security/throttle';
import type { z } from 'zod';

/** Tanpa gateway, bagian ini memang tidak ada; aplikasinya tidak menampilkan layarnya. */
export function gatewayOf(env: Env): Gowa {
  if (!env.gowa) throw new ApiError('NOT_FOUND');
  return env.gowa;
}

/** Keadaan untuk layar. Gateway yang tidak menjawab adalah keadaan juga, bukan galat. */
export async function shopWaStatus(env: Env): Promise<WaStatusDto> {
  const gowa = gatewayOf(env);
  try {
    return await waStatus(gowa);
  } catch {
    return { state: 'down', phone: null };
  }
}

/** Menyambung dan memutus bergiliran, supaya dua ketukan tidak membuat dua kode yang saling membatalkan. */
let line: Promise<unknown> = Promise.resolve();
function oneAtATime<T>(work: () => Promise<T>): Promise<T> {
  const run = line.then(work, work);
  line = run.catch(() => undefined);
  return run;
}

/** WhatsApp sendiri membatasi permintaan kode, dan pesan uji tidak boleh dipakai mengirimi orang berkali-kali. */
const WA_POLICY: Policy = { max: 8, windowMs: 15 * 60_000, lockMs: 10 * 60_000, maxLockMs: 60 * 60_000 };

const CONNECTED = { state: 'connected', phone: null } as const;

export async function pairByCode(db: Db, env: Env, actorId: string, input: { phone: string }): Promise<WaPairDto> {
  const gowa = gatewayOf(env);
  const phone = waNumber(input.phone);
  if (!phone) throw new ApiError('PHONE_NOT_WHATSAPP');
  await takeAttempt(db, 'wa:pair', WA_POLICY);
  const code = await oneAtATime(() => waPairCode(gowa, phone));
  if (!code) return CONNECTED;
  await audit(db, actorId, 'whatsapp.pairing', { phone });
  return { state: 'none', phone: null, code };
}

export async function pairByQr(db: Db, env: Env, actorId: string): Promise<WaPairDto> {
  const gowa = gatewayOf(env);
  await takeAttempt(db, 'wa:qr', { ...WA_POLICY, max: 20 });
  const picture = await oneAtATime(() => waPairQr(gowa));
  if (!picture) return CONNECTED;
  await audit(db, actorId, 'whatsapp.pairing', {});
  return { state: 'none', phone: null, ...picture };
}

export const reconnectWa = (env: Env): Promise<WaStatusDto> => oneAtATime(() => waReconnect(gatewayOf(env)));

export async function disconnectWa(db: Db, env: Env, actorId: string): Promise<WaStatusDto> {
  const status = await oneAtATime(() => waLogout(gatewayOf(env)));
  await audit(db, actorId, 'whatsapp.disconnected', {});
  return status;
}

export async function sendTestMessage(db: Db, env: Env, actorId: string, input: { phone: string }): Promise<void> {
  const gowa = gatewayOf(env);
  const phone = waNumber(input.phone);
  if (!phone) throw new ApiError('PHONE_NOT_WHATSAPP');
  await takeAttempt(db, 'wa:test', WA_POLICY);
  const shop = await db.shop.findUniqueOrThrow({ where: { id: 1 } });
  await waSendText(gowa, phone, DICTIONARIES[shop.noteLang].whatsapp.testMessage(shop.name));
  await audit(db, actorId, 'whatsapp.tested', { phone });
}

export type NotaSendInput = z.output<typeof notaSendSchema>;

/** Sidik nomor + teks + isi QR. Sama persis berarti nota yang sama, jadi tidak dikirim ulang. */
export function notaDigest(phone: string, text: string, payload = ''): string {
  return createHash('sha256').update(`${phone}\n${text}${payload && `\n${payload}`}`).digest('hex').slice(0, 16);
}

/** QR untuk dikirim: cukup besar untuk disimpan lalu dipindai dari galeri, dengan pinggir putih yang utuh. */
const qrisPicture = (payload: string): Promise<Buffer> => QRCode.toBuffer(payload, { type: 'png', errorCorrectionLevel: 'M', margin: 4, width: 720, color: { dark: '#000000', light: '#ffffff' } });

/** Sudah tercatat, atau teksnya sama dengan kiriman nota terakhir, kecuali staf memang menekan kirim lagi. */
export function notaSendDecision(eventExists: boolean, lastDigest: string | null, digest: string, again: boolean): 'already' | 'send' {
  if (eventExists) return 'already';
  if (lastDigest === digest && !again) return 'already';
  return 'send';
}

/** Alamat publik pertama. Alamat lokal tidak ditulis di nota, karena pelanggan di luar toko tidak bisa membukanya. */
export function trackOrigin(origins: string[]): string | null {
  for (const origin of origins) {
    const host = URL.parse(origin)?.hostname;
    if (host && !isLocalHost(host)) return origin;
  }
  return null;
}

const tails = new Map<string, Promise<void>>();
/** Kiriman yang sudah sampai ke GoWA di proses ini, bila catatannya gagal tersimpan. */
const remembered = new Map<string, string>();

function lastNotaDigest(events: { kind: string; data: unknown }[]): string | null {
  for (let i = events.length - 1; i >= 0; i--) {
    const data = events[i].data;
    if (events[i].kind !== 'contacted' || !data || typeof data !== 'object') continue;
    const row = data as { about?: unknown; digest?: unknown };
    if (row.about === 'nota' && typeof row.digest === 'string') return row.digest;
  }
  return null;
}

async function sendOnce(ctx: Context, orderId: string, input: NotaSendInput, env: Env): Promise<NotaSendDto> {
  const { db, branchId } = ctx;
  const row = await db.order.findFirst({ where: { id: orderId, branchId }, include: orderInclude });
  if (!row) throw new ApiError('NOT_FOUND');
  const [customer, branch, shop, existing] = await Promise.all([
    db.customer.findUniqueOrThrow({ where: { id: row.customerId }, include: customerInclude }),
    db.branch.findUniqueOrThrow({ where: { id: branchId } }),
    db.shop.findUniqueOrThrow({ where: { id: 1 } }),
    db.orderEvent.findUnique({ where: { id: input.eventId }, select: { orderId: true } }),
  ]);
  if (existing && existing.orderId !== orderId) throw new ApiError('ID_CONFLICT');

  const order = orderDto(row);
  const phone = waNumber(customer.phone);
  if (!phone) throw new ApiError('PHONE_NOT_WHATSAPP');
  const origin = trackOrigin(env.origins);
  const track = order.track && origin ? trackUrl(origin, order.track) : null;
  const payload = env.gowa || input.qris ? dynamicQris(shop.qrisStatic, dueOf(order)) : '';
  // Dari WhatsApp toko, QR-nya ikut sebagai gambar. Lewat tautan wa.me tidak bisa melampirkan apa pun.
  const picture = env.gowa ? payload : '';
  const text = notaText(
    buildNota({
      order,
      customer: customerDto(customer),
      branch: branchDto(branch),
      shopName: shop.name,
      demo: shop.demo,
      lang: input.lang,
      now: ctx.now,
      track,
      qris: picture ? 'image' : payload ? 'phone' : undefined,
      tags: shop.tagNumbers,
    }),
    input.lang,
  );
  const digest = notaDigest(phone, text, picture);
  const again = input.again === true;
  const decision = notaSendDecision(!!existing, remembered.get(orderId) === digest ? digest : lastNotaDigest(row.events), digest, again);
  const answer = async (status: NotaSendDto['status'], body?: string): Promise<NotaSendDto> => {
    const fresh = await db.order.findFirst({ where: { id: orderId, branchId }, include: orderInclude });
    if (!fresh) throw new ApiError('NOT_FOUND');
    const person = await db.customer.findUniqueOrThrow({ where: { id: fresh.customerId }, include: customerInclude });
    return { status, ...(body ? { text: body } : {}), order: orderDto(fresh), customer: customerDto(person) };
  };
  if (decision === 'already') return answer('already');

  if (!env.gowa) {
    await recordNotaSend(ctx, orderId, input.eventId, digest);
    return answer('link', text);
  }
  // GoWA yang mendukung Idempotency-Key bisa mengenali percobaan ulang walau jawaban pertama hilang.
  const sendKey = `nota-${orderId}-${digest}${again ? '-' + input.eventId : ''}`;
  if (picture) await waSendImage(env.gowa, phone, text, await qrisPicture(picture), sendKey);
  else await waSendText(env.gowa, phone, text, sendKey);
  try {
    await recordNotaSend(ctx, orderId, input.eventId, digest);
    remembered.delete(orderId);
  } catch {
    remembered.set(orderId, digest);
    // Pesan sudah pergi. Jangan suruh klien mengulang, karena itu mengirim nota kedua.
    return answer('sent');
  }
  return answer('sent');
}

/** Satu pesanan satu kiriman pada satu waktu, supaya dua ketukan tidak lolos bersamaan. */
export function sendNota(ctx: Context, orderId: string, input: NotaSendInput, env: Env): Promise<NotaSendDto> {
  const previous = tails.get(orderId) ?? Promise.resolve();
  const run = previous.then(() => sendOnce(ctx, orderId, input, env));
  const tail = run.then(
    () => undefined,
    () => undefined,
  );
  tails.set(orderId, tail);
  void tail.finally(() => {
    if (tails.get(orderId) === tail) tails.delete(orderId);
  });
  return run;
}

/** Kirim nota lewat GoWA, atau kembalikan teks bila gateway belum dipasang. HTTP tidak duduk di dalam transaksi. */
import { createHash } from 'node:crypto';
import type { NotaSendDto } from '../shared/api';
import { isLocalHost, trackUrl } from '../shared/links';
import { dueOf } from '../shared/money';
import { buildNota, notaText } from '../shared/nota';
import { waNumber } from '../shared/phone';
import { isStaticQris } from '../shared/qris';
import type { notaSendSchema } from '../shared/schemas';
import type { Context } from './context';
import { customerDto, customerInclude, orderDto, orderInclude, branchDto } from './dto';
import type { Env } from './env';
import { ApiError } from './errors';
import { recordNotaSend } from './orders';
import type { z } from 'zod';

export type NotaSendInput = z.output<typeof notaSendSchema>;

/** Sidik nomor + teks. Sama persis berarti nota yang sama, jadi tidak dikirim ulang. */
export function notaDigest(phone: string, text: string): string {
  return createHash('sha256').update(`${phone}\n${text}`).digest('hex').slice(0, 16);
}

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

async function postGowa(gowa: NonNullable<Env['gowa']>, phone: string, message: string): Promise<void> {
  let response: Response;
  try {
    response = await fetch(new URL('/send/message', gowa.url), {
      method: 'POST',
      redirect: 'manual',
      headers: {
        'content-type': 'application/json',
        authorization: `Basic ${Buffer.from(`${gowa.user}:${gowa.password}`).toString('base64')}`,
      },
      body: JSON.stringify({ phone: `${phone}@s.whatsapp.net`, message }),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new ApiError('WHATSAPP_OFFLINE');
  }
  if (response.status < 200 || response.status >= 300) throw new ApiError('WHATSAPP_OFFLINE');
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
  const qris = input.qris && dueOf(order) > 0 && isStaticQris(shop.qrisStatic);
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
      qris,
      tags: shop.tagNumbers,
    }),
    input.lang,
  );
  const digest = notaDigest(phone, text);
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
  await postGowa(env.gowa, phone, text);
  remembered.set(orderId, digest);
  try {
    await recordNotaSend(ctx, orderId, input.eventId, digest);
  } catch {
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

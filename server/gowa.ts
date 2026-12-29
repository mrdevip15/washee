/**
 * Klien GoWA (go-whatsapp-web-multidevice), WhatsApp toko yang jalan di komputer server.
 * Alamat dan kata sandinya hanya dipakai di sini; jawaban API ke browser tidak pernah memuatnya.
 *
 * Bentuk permintaannya dicocokkan dengan sumber v8.0, v9.12, dan v10.11. Yang berbeda antarversi:
 * - `/devices` membalas array (v8, v9) atau `{ data }` (v10).
 * - Menyambung lewat `/devices/{id}/login` belum jadi di v8.0; di sana pintunya `/app/login`, yang dihapus di v10.
 * - Logout menghapus slotnya di v8.0 atau membiarkannya kosong di v9.12 dan v10.11.
 */
import { setTimeout as sleep } from 'node:timers/promises';
import type { WaStatusDto } from '../shared/api';
import type { Env } from './env';
import { ApiError } from './errors';

export type Gowa = NonNullable<Env['gowa']>;

/** Satu slot milik aplikasi ini. Perangkat lain di gateway yang sama tidak disentuh. */
const DEVICE = 'washee';
const IMAGE_MAX = 512 * 1024;

const authorization = (gowa: Gowa) => `Basic ${Buffer.from(`${gowa.user}:${gowa.password}`).toString('base64')}`;

interface Reply {
  ok: boolean;
  status: number;
  /** Kosong bila jawabannya bukan dari GoWA, misalnya alamat yang tidak ada di versi itu. */
  code: string;
  message: string;
  results: unknown;
}

interface Ask {
  /** Alamat yang bekerja atas nama satu perangkat; tanpa header ini GoWA menolak dengan DEVICE_ID_REQUIRED. */
  device?: boolean;
  json?: object;
  form?: FormData;
  sendKey?: string;
  timeout?: number;
}

async function ask(gowa: Gowa, method: 'GET' | 'POST', path: string, { device, json, form, sendKey, timeout = 20_000 }: Ask = {}): Promise<Reply> {
  try {
    const response = await fetch(new URL(path, gowa.url), {
      method,
      redirect: 'manual',
      headers: {
        authorization: authorization(gowa),
        ...(device ? { 'x-device-id': DEVICE } : {}),
        ...(json ? { 'content-type': 'application/json' } : {}),
        ...(sendKey ? { 'idempotency-key': sendKey } : {}),
      },
      body: json ? JSON.stringify(json) : form,
      signal: AbortSignal.timeout(timeout),
    });
    const text = await response.text();
    let body: Record<string, unknown> = {};
    try {
      const parsed: unknown = JSON.parse(text);
      if (parsed && typeof parsed === 'object') body = parsed as Record<string, unknown>;
    } catch {
      // Halaman teks biasa, bukan jawaban GoWA.
    }
    return {
      ok: response.ok && body.code === 'SUCCESS',
      status: response.status,
      code: typeof body.code === 'string' ? body.code : '',
      message: typeof body.message === 'string' ? body.message : '',
      results: body.results,
    };
  } catch {
    throw new ApiError('WHATSAPP_OFFLINE');
  }
}

const field = (value: unknown, name: string): unknown => (value && typeof value === 'object' ? (value as Record<string, unknown>)[name] : undefined);

/** Slot aplikasi ini di gateway, atau null bila belum dibuat. */
async function slot(gowa: Gowa): Promise<WaStatusDto | null> {
  const reply = await ask(gowa, 'GET', '/devices', { timeout: 8_000 });
  if (!reply.ok) throw new ApiError('WHATSAPP_OFFLINE');
  const list = Array.isArray(reply.results) ? reply.results : field(reply.results, 'data');
  if (reply.results == null || list === null) return null;
  if (!Array.isArray(list)) throw new ApiError('WHATSAPP_OFFLINE');
  const mine = list.find((row) => field(row, 'id') === DEVICE);
  if (!mine) return null;
  // "6281234567890:12@s.whatsapp.net" atau angkanya saja.
  const phone = [field(mine, 'jid'), field(mine, 'phone_number')].map((v) => /^\+?(\d{8,15})/.exec(String(v ?? ''))?.[1]).find(Boolean) ?? null;
  return { state: field(mine, 'state') === 'logged_in' ? 'connected' : phone ? 'lost' : 'none', phone };
}

const EMPTY: WaStatusDto = { state: 'none', phone: null };

export const waStatus = async (gowa: Gowa): Promise<WaStatusDto> => (await slot(gowa)) ?? EMPTY;

/** Menunggu sampai tersambung; mengembalikan keadaan terakhir bila waktunya habis. */
async function settle(gowa: Gowa, ms: number): Promise<WaStatusDto> {
  const until = Date.now() + ms;
  for (;;) {
    const now = await waStatus(gowa);
    if (now.state === 'connected' || Date.now() >= until) return now;
    await sleep(700);
  }
}

/** Nomor yang sudah tertaut tapi sedang terputus: coba sesi lamanya dulu, tanpa kode baru. */
export async function waReconnect(gowa: Gowa): Promise<WaStatusDto> {
  const now = await waStatus(gowa);
  if (now.state !== 'lost') return now;
  await ask(gowa, 'POST', `/devices/${DEVICE}/reconnect`);
  return settle(gowa, 6_000);
}

/** Melepas nomor toko. Pesan yang sudah terkirim tidak terpengaruh. */
export async function waLogout(gowa: Gowa): Promise<WaStatusDto> {
  if (!(await slot(gowa))) return EMPTY;
  // DELETE juga menghapus riwayat chat. Pakai logout saja, hanya setelah konfirmasi Owner.
  const reply = await ask(gowa, 'POST', `/devices/${DEVICE}/logout`, { timeout: 30_000 });
  const now = await waStatus(gowa);
  if (!reply.ok || now.state !== 'none') throw new ApiError('WHATSAPP_OFFLINE');
  return now;
}

/** Slot kosong yang siap ditautkan, atau `connected` bila ternyata sudah tersambung. */
async function openSlot(gowa: Gowa): Promise<WaStatusDto> {
  const now = await slot(gowa);
  if (now?.state === 'lost') throw new ApiError('WHATSAPP_PAIR');
  if (now) return now;
  await ask(gowa, 'POST', '/devices', { json: { device_id: DEVICE } });
  const made = await slot(gowa);
  if (!made) throw new ApiError('WHATSAPP_OFFLINE');
  return made;
}

/** Alamat itu tidak ada di versi yang terpasang, jadi pakai pintu yang lama. */
const notBuilt = (reply: Reply) => (reply.status === 404 && !reply.code) || /not implemented/i.test(reply.message);

/** Kode delapan huruf untuk WhatsApp di HP toko. Null = ternyata sudah tersambung. */
export async function waPairCode(gowa: Gowa, phone: string): Promise<string | null> {
  if ((await openSlot(gowa)).state === 'connected') return null;
  const read = async () => {
    // Nomornya di alamat: v8 dan v9 hanya membaca dari sana, dan v10 masih menerimanya.
    let reply = await ask(gowa, 'POST', `/devices/${DEVICE}/login/code?phone=${phone}`, { timeout: 40_000 });
    if (notBuilt(reply)) reply = await ask(gowa, 'GET', `/app/login-with-code?phone=${phone}`, { device: true, timeout: 40_000 });
    const raw = String(field(reply.results, 'pair_code') ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    return { reply, code: reply.ok && raw.length === 8 ? `${raw.slice(0, 4)}-${raw.slice(4)}` : null };
  };
  let { reply, code } = await read();
  // Sambungan ke WhatsApp baru dibuka, jadi permintaan pertama kadang terlalu cepat. Batas dari WhatsApp tidak diulang.
  if (!code && reply.status >= 500 && !/rate|429/i.test(reply.message)) {
    await sleep(1_500);
    ({ reply, code } = await read());
  }
  if (reply.code === 'ALREADY_LOGGED_IN') return null;
  if (!code) throw new ApiError('WHATSAPP_PAIR');
  return code;
}

/** Gambar QR untuk dipindai dari HP lain. Null = ternyata sudah tersambung. */
export async function waPairQr(gowa: Gowa): Promise<{ image: string; seconds: number } | null> {
  if ((await openSlot(gowa)).state === 'connected') return null;
  let reply = await ask(gowa, 'GET', `/devices/${DEVICE}/login`, { timeout: 40_000 });
  if (notBuilt(reply)) reply = await ask(gowa, 'GET', '/app/login', { device: true, timeout: 40_000 });
  if (reply.code === 'ALREADY_LOGGED_IN') return null;
  const rawLink = field(reply.results, 'qr_link');
  const link = typeof rawLink === 'string' && rawLink ? URL.parse(rawLink, gowa.url) : null;
  if (!reply.ok || !link || !link.pathname.startsWith('/statics/')) throw new ApiError('WHATSAPP_PAIR');
  const source = new URL(gowa.url);
  source.pathname = link.pathname;
  source.search = link.search;
  let picture: Buffer;
  try {
    // Alamat di jawabannya ditulis GoWA sendiri; yang dipakai hanya jalurnya, tetap ke gateway yang sama.
    const response = await fetch(source, { redirect: 'manual', headers: { authorization: authorization(gowa) }, signal: AbortSignal.timeout(10_000) });
    picture = Buffer.from(await response.arrayBuffer());
    if (response.status !== 200 || picture.length > IMAGE_MAX || picture.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error();
  } catch {
    throw new ApiError('WHATSAPP_PAIR');
  }
  // `qr_duration` adalah separuh umur kodenya; sebagian versi menulisnya dalam nanodetik.
  const raw = Number(field(reply.results, 'qr_duration')) || 0;
  const half = raw > 100_000 ? raw / 1e9 : raw;
  return { image: `data:image/png;base64,${picture.toString('base64')}`, seconds: half ? Math.min(55, Math.max(15, Math.round(half * 2) - 5)) : 40 };
}

/** Pesan keluar. Nomor yang memang tidak ada di WhatsApp dibedakan dari sambungan yang putus. */
async function send(gowa: Gowa, path: string, options: Ask): Promise<void> {
  const reply = await ask(gowa, 'POST', path, { ...options, device: true });
  if (reply.ok) return;
  throw new ApiError(reply.code === 'INVALID_JID' ? 'WHATSAPP_NO_ACCOUNT' : 'WHATSAPP_OFFLINE');
}

export const waSendText = (gowa: Gowa, phone: string, message: string, sendKey?: string) => send(gowa, '/send/message', { sendKey, json: { phone: `${phone}@s.whatsapp.net`, message } });

/** Gambar dengan teks di bawahnya, satu pesan. */
export function waSendImage(gowa: Gowa, phone: string, caption: string, png: Buffer, sendKey: string): Promise<void> {
  const form = new FormData();
  form.set('phone', `${phone}@s.whatsapp.net`);
  form.set('caption', caption);
  form.set('image', new Blob([new Uint8Array(png)], { type: 'image/png' }), 'qris.png');
  return send(gowa, '/send/image', { form, sendKey, timeout: 40_000 });
}

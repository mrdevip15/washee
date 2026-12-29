/**
 * GoWA tiruan untuk tes: tidak ada pesan yang keluar dari komputer ini. Perbedaan antarversinya mengikuti sumber
 * v8.0.0, v9.12.4, dan v10.11.0 (daftar perangkat, pintu menyambung, dan nasib slot setelah diputus).
 */
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import QRCode from 'qrcode';

export type GowaVersion = 8 | 9 | 10;
export interface SentMessage {
  phone: string;
  text: string;
  image: Buffer | null;
  type: string | null;
}

export const GOWA_LOGIN = { user: 'washee', password: 'rahasia-gateway-tiruan' };
const CODE = 'K7QM2XPA';

interface Slot {
  id: string;
  jid: string;
  state: 'disconnected' | 'connected' | 'logged_in';
}

async function read(req: IncomingMessage): Promise<Buffer> {
  const parts: Buffer[] = [];
  for await (const part of req) parts.push(part as Buffer);
  return Buffer.concat(parts);
}

export async function startFakeGowa(version: GowaVersion = 9, port = 0) {
  const slots = new Map<string, Slot>();
  const sent: SentMessage[] = [];
  /** Semua permintaan yang masuk, tanpa isinya. */
  const calls: string[] = [];
  const unknown = new Set<string>();
  let pairings = 0;
  let down = false;
  let reconnects = true;
  const picture = await QRCode.toBuffer('gowa-tiruan-bukan-qr-whatsapp', { type: 'png', width: 512 });

  const server = createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url!, 'http://gowa');
      const body = await read(req);
      calls.push(`${req.method} ${url.pathname}`);
      if (down) return void req.socket.destroy();
      const answer = (status: number, code: string, results: unknown = null, message = code) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ status, code, message, results }));
      };
      const missing = () => {
        res.writeHead(404, { 'content-type': 'text/plain' });
        res.end(`Cannot ${req.method} ${url.pathname}`);
      };
      const expected = `Basic ${Buffer.from(`${GOWA_LOGIN.user}:${GOWA_LOGIN.password}`).toString('base64')}`;
      if (req.headers.authorization !== expected) {
        res.writeHead(401);
        return void res.end('Unauthorized');
      }
      if (url.pathname.startsWith('/statics/')) {
        res.writeHead(200, { 'content-type': 'image/png' });
        return void res.end(picture);
      }

      const shown = (s: Slot) => ({ id: s.id, state: s.state, created_at: '2026-01-01T00:00:00Z', ...(s.jid ? { jid: s.jid, phone_number: s.jid.split('@')[0].split(':')[0] } : {}) });
      const giveCode = (slot: Slot) => {
        const phone = url.searchParams.get('phone') ?? '';
        if (!/^628\d{8,11}$/.test(phone)) return answer(400, 'VALIDATION_ERROR', null, 'phone_number: format is invalid');
        if (slot.state === 'logged_in') return answer(400, 'ALREADY_LOGGED_IN', null, 'you are already logged in.');
        pairings++;
        slot.state = 'connected';
        return answer(200, 'SUCCESS', { device_id: slot.id, pair_code: `${CODE.slice(0, 4)}-${CODE.slice(4)}` });
      };
      const giveQr = (slot: Slot) => {
        if (slot.state === 'logged_in') return answer(400, 'ALREADY_LOGGED_IN', null, 'you are already logged in.');
        pairings++;
        slot.state = 'connected';
        // Alamatnya sengaja nama lain: aplikasi tidak boleh mengikuti alamat dari jawaban ini.
        return answer(200, 'SUCCESS', { device_id: slot.id, qr_link: 'http://gowa.internal.invalid/statics/qrcode/scan-qr-1.png?sig=abc', qr_duration: 30 });
      };

      if (url.pathname === '/devices') {
        if (req.method === 'GET') {
          const list = [...slots.values()].map(shown);
          return answer(200, 'SUCCESS', version === 10 ? { data: list, pagination: { limit: 100, offset: 0, total: list.length } } : list);
        }
        const { device_id: id } = JSON.parse(body.toString()) as { device_id: string };
        if (slots.has(id)) return answer(version === 10 ? 409 : 500, 'DEVICE_ALREADY_EXISTS');
        slots.set(id, { id, jid: '', state: 'disconnected' });
        return answer(200, 'SUCCESS', shown(slots.get(id)!));
      }
      const [, area, id, ...rest] = url.pathname.split('/');
      if (area === 'devices') {
        const slot = slots.get(decodeURIComponent(id));
        if (!slot) return answer(404, 'NOT_FOUND', null, 'device not found');
        const action = `${req.method} ${rest.join('/')}`;
        if (action === 'POST login/code') return version === 8 ? answer(500, 'INTERNAL_SERVER_ERROR', null, 'device login with code is not implemented yet') : giveCode(slot);
        if (action === 'GET login') return version === 8 ? answer(500, 'INTERNAL_SERVER_ERROR', null, 'device login per ID is not implemented yet') : giveQr(slot);
        if (action === 'POST reconnect') {
          if (slot.jid && reconnects) slot.state = 'logged_in';
          return answer(200, 'SUCCESS');
        }
        if (action === 'POST logout') {
          if (version !== 8) Object.assign(slot, { jid: '', state: 'disconnected' });
          else slots.delete(slot.id);
          return answer(200, 'SUCCESS');
        }
        return missing();
      }

      // Selain /devices, setiap alamat bekerja atas nama satu perangkat.
      const header = req.headers['x-device-id'];
      if (!header) return answer(400, 'DEVICE_ID_REQUIRED', null, 'device_id is required via X-Device-Id header or device_id query');
      const slot = slots.get(String(header));
      if (!slot) return answer(404, 'DEVICE_NOT_FOUND');
      if (area === 'app' && version !== 10) {
        if (id === 'login-with-code') return giveCode(slot);
        if (id === 'login') return giveQr(slot);
      }
      if (area === 'send' && (id === 'message' || id === 'image')) {
        if (slot.state !== 'logged_in') return answer(401, 'AUTHENTICATION_ERROR', null, 'you are not logged in');
        let message: SentMessage;
        if (id === 'message') {
          const json = JSON.parse(body.toString()) as { phone: string; message: string };
          message = { phone: json.phone, text: json.message, image: null, type: null };
        } else {
          const form = await new Response(new Uint8Array(body), { headers: { 'content-type': req.headers['content-type']! } }).formData();
          const file = form.get('image');
          if (!(file instanceof File) || !['image/png', 'image/jpeg'].includes(file.type)) return answer(400, 'VALIDATION_ERROR');
          message = { phone: String(form.get('phone')), text: String(form.get('caption')), image: Buffer.from(await file.arrayBuffer()), type: file.type };
        }
        if (unknown.has(message.phone.split('@')[0])) return answer(400, 'INVALID_JID', null, `Phone ${message.phone} is not on whatsapp`);
        sent.push(message);
        return answer(200, 'SUCCESS', { message_id: `TIRUAN-${sent.length}`, status: 'sent' });
      }
      return missing();
    })().catch((error) => {
      res.writeHead(500);
      res.end(String(error));
    });
  });
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  const mine = () => slots.get('washee')!;
  return {
    env: { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, ...GOWA_LOGIN },
    sent,
    calls,
    slots,
    unknown,
    pairings: () => pairings,
    /** Pemilik memasukkan kode atau memindai QR di WhatsApp. */
    link: (phone = '6281200000000') => void Object.assign(mine(), { jid: `${phone}:7@s.whatsapp.net`, state: 'logged_in' }),
    /** HP toko mati atau tanpa internet. */
    drop: () => void (mine().state = 'disconnected'),
    /** Sesi lamanya tidak bisa dihidupkan lagi, misalnya dicabut dari HP. */
    revoke: () => void ((mine().state = 'disconnected'), (reconnects = false)),
    down: (off: boolean) => void (down = off),
    close: () => new Promise<void>((resolve) => (server.closeAllConnections(), server.close(() => resolve()))),
  };
}
export type FakeGowa = Awaited<ReturnType<typeof startFakeGowa>>;

/**
 * Semua setelan server. Bawaannya mode produksi: apa pun yang tidak aman harus diminta dengan sengaja
 * lewat APP_MODE=local, dan server menolak jalan bila setelan lokal tertinggal di produksi.
 */
import path from 'node:path';
import { z } from 'zod';
import { PIN_COST } from './security/pin';

export interface Env {
  mode: 'production' | 'local';
  databaseUrl: string;
  pinPepper: string;
  pinCost: number;
  listen: { host: string; port: number }[];
  origins: string[];
  /** true = cookie Secure + HSTS. */
  secure: boolean;
  trustProxy: number;
  /** Folder foto cucian. Ikut dicadangkan bersama database. */
  photoDir: string;
  /** Null = Kirim Nota hanya membuka chat. Isi = server yang mengirim, lewat GoWA di komputer ini. */
  gowa: { url: string; user: string; password: string } | null;
}

export class EnvError extends Error {}

const schema = z.object({
  APP_MODE: z.enum(['production', 'local']).default('production'),
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//),
  PIN_PEPPER: z.string().min(32),
  LISTEN: z.string().default('127.0.0.1:8080'),
  APP_ORIGINS: z.string().min(1),
  ALLOW_INSECURE_HTTP: z.enum(['true', 'false']).default('false'),
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
  PHOTO_DIR: z.string().min(1).default('uploads/photos'),
  GOWA_URL: z.string().optional(),
  GOWA_USER: z.string().optional(),
  GOWA_PASSWORD: z.string().optional(),
});

/** Kosongkan semuanya, atau isi ketiganya. Kata sandi tidak boleh menumpang di alamat. */
function gowaOf(mode: 'production' | 'local', url: string | undefined, user: string | undefined, password: string | undefined): Env['gowa'] {
  const address = url?.trim() ?? '';
  const name = user?.trim() ?? '';
  const secret = password?.trim() ?? '';
  if (!address && !name && !secret) return null;
  if (!address || !name || !secret) throw new EnvError('GOWA_URL, GOWA_USER, dan GOWA_PASSWORD harus diisi bersama, atau dikosongkan semua.');
  const parsed = URL.parse(address);
  if (!parsed || !['http:', 'https:'].includes(parsed.protocol)) throw new EnvError('GOWA_URL harus alamat lengkap, misalnya http://127.0.0.1:3010.');
  if (parsed.username || parsed.password) throw new EnvError('GOWA_URL tidak boleh berisi kata sandi. Pakai GOWA_USER dan GOWA_PASSWORD.');
  const host = parsed.hostname;
  if (mode === 'production' && host !== '127.0.0.1' && host !== 'localhost' && host !== '::1') {
    throw new EnvError('Di mode produksi, GOWA_URL hanya boleh mengarah ke komputer ini.');
  }
  return { url: parsed.origin, user: name, password: secret };
}

export function readEnv(source: Record<string, string | undefined>): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    // Hanya nama setelannya; nilainya bisa berisi rahasia.
    const names = [...new Set(parsed.error.issues.map((i) => i.path.join('.')))].join(', ');
    throw new EnvError(`Setelan belum benar: ${names}. Lihat .env.example.`);
  }
  const e = parsed.data;

  const listen = e.LISTEN.split(',').map((item) => {
    const match = /^(.+):(\d{1,5})$/.exec(item.trim());
    const port = Number(match?.[2]);
    if (!match || port < 1 || port > 65535) throw new EnvError('LISTEN harus berbentuk host:port, dipisah koma.');
    return { host: match[1].replace(/^\[|\]$/g, ''), port };
  });

  const origins = e.APP_ORIGINS.split(',').map((item) => {
    const url = URL.parse(item.trim());
    if (!url || !['http:', 'https:'].includes(url.protocol)) throw new EnvError('APP_ORIGINS harus berisi alamat lengkap, misalnya https://laundry.example.com.');
    return url.origin;
  });

  const insecure = e.ALLOW_INSECURE_HTTP === 'true';
  if (e.APP_MODE === 'production') {
    if (insecure) throw new EnvError('ALLOW_INSECURE_HTTP tidak boleh aktif di mode produksi. Hapus setelan itu, lalu pakai HTTPS.');
    if (origins.some((o) => !o.startsWith('https://'))) throw new EnvError('Di mode produksi, APP_ORIGINS harus https://.');
  } else if (!insecure && origins.some((o) => !o.startsWith('https://'))) {
    throw new EnvError('Alamat http:// butuh ALLOW_INSECURE_HTTP=true (hanya untuk uji di jaringan sendiri).');
  }

  return {
    mode: e.APP_MODE,
    databaseUrl: e.DATABASE_URL,
    pinPepper: e.PIN_PEPPER,
    pinCost: PIN_COST,
    listen,
    origins,
    secure: !insecure,
    trustProxy: e.TRUST_PROXY,
    photoDir: path.resolve(e.PHOTO_DIR),
    gowa: gowaOf(e.APP_MODE, e.GOWA_URL, e.GOWA_USER, e.GOWA_PASSWORD),
  };
}

/**
 * PIN disimpan sebagai scrypt(HMAC(pepper, pin), salt).
 * scrypt N=2^16 r=8 p=2 (64 MB) mengikuti anjuran OWASP. Pepper ada di environment, bukan di database:
 * PIN hanya punya sejuta kemungkinan, jadi database yang bocor tanpa pepper tidak cukup untuk menebaknya.
 */
import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

/** log2 dari N. Hanya tes yang memakai nilai lain, supaya ratusan percobaan masuk tetap cepat. */
export const PIN_COST = 16;
const R = 8;
const P = 2;
const KEY_LENGTH = 32;

const derive = (pin: string, pepper: string, salt: Buffer, logN: number, r: number, p: number) =>
  new Promise<Buffer>((resolve, reject) => {
    const input = createHmac('sha256', pepper).update(pin).digest();
    const N = 2 ** logN;
    scrypt(input, salt, KEY_LENGTH, { N, r, p, maxmem: 128 * N * r * 2 }, (error, key) => (error ? reject(error) : resolve(key)));
  });

export interface PinConfig {
  pinPepper: string;
  pinCost: number;
}

export async function hashPin(pin: string, { pinPepper, pinCost }: PinConfig): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(pin, pinPepper, salt, pinCost, R, P);
  return ['scrypt', pinCost, R, P, salt.toString('base64url'), key.toString('base64url')].join('$');
}

// Dipakai saat akun tidak ada, supaya lama jawabannya sama dengan PIN yang salah.
const dummy = (cost: number) => ['scrypt', cost, R, P, Buffer.alloc(16).toString('base64url'), Buffer.alloc(KEY_LENGTH).toString('base64url')].join('$');

export async function verifyPin(pin: string, stored: string | null, { pinPepper, pinCost }: PinConfig): Promise<boolean> {
  const [, logN, r, p, salt, key] = (stored ?? dummy(pinCost)).split('$');
  const expected = Buffer.from(key, 'base64url');
  const actual = await derive(pin, pinPepper, Buffer.from(salt, 'base64url'), Number(logN), Number(r), Number(p));
  return timingSafeEqual(actual, expected) && stored !== null;
}

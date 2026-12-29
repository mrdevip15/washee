/**
 * PIN akun demo diketahui umum. Selama Owner masih memakainya, uang (QRIS) dan nomor toko (WhatsApp) tidak boleh
 * dialihkan: siapa pun yang tahu PIN itu bisa masuk.
 */
import { DEMO_PINS } from '../shared/demo-pins';
import type { Db } from './db';
import { ApiError } from './errors';
import { verifyPin, type PinConfig } from './security/pin';

/** scrypt sengaja mahal, jadi satu hash cukup diperiksa sekali selama server jalan. */
const checked = new Map<string, Promise<boolean>>();

async function isDemoHash(pinHash: string, config: PinConfig): Promise<boolean> {
  for (const pin of DEMO_PINS) if (await verifyPin(pin, pinHash, config)) return true;
  return false;
}

export async function usesDemoPin(db: Db, config: PinConfig, accountId: string): Promise<boolean> {
  const shop = await db.shop.findUnique({ where: { id: 1 }, select: { demo: true } });
  if (!shop?.demo) return false;
  const { pinHash } = await db.account.findUniqueOrThrow({ where: { id: accountId }, select: { pinHash: true } });
  let answer = checked.get(pinHash);
  if (!answer) {
    answer = isDemoHash(pinHash, config);
    checked.set(pinHash, answer);
    answer.catch(() => checked.delete(pinHash));
  }
  return answer;
}

export async function refuseDemoPin(db: Db, config: PinConfig, accountId: string): Promise<void> {
  if (await usesDemoPin(db, config, accountId)) throw new ApiError('DEMO_PIN');
}

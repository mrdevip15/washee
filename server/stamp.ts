/**
 * Waktu kejadian untuk perubahan yang dibuat saat offline.
 * Jam perangkat tidak dipercaya mentah-mentah: yang dipakai hanya lamanya menunggu (sentAt - at), lalu dikurangkan
 * dari jam server. HP yang jamnya salah tahun pun tetap menghasilkan waktu yang benar, selama jamnya tidak
 * diubah di antara keduanya. Bila diubah, hasilnya dijepit ke batas yang pasti benar dan ditandai meragukan.
 */
import type { Meta } from '../shared/schemas';

export interface Stamp {
  at: Date;
  recordedAt: Date;
  doubt: boolean;
}

const TOLERANCE = 2 * 60_000;
export const MAX_AGE = 45 * 24 * 3_600_000;

export function stampOf(meta: Meta | undefined, now: Date): Stamp {
  if (!meta) return { at: now, recordedAt: now, doubt: false };
  const age = Date.parse(meta.sentAt) - Date.parse(meta.at);
  let at = now.getTime() - Math.max(0, age);
  let doubt = age < -TOLERANCE;

  let floor = now.getTime() - MAX_AGE;
  const after = meta.after ? Date.parse(meta.after) : null;
  if (after !== null) {
    if (after > now.getTime() + TOLERANCE) doubt = true;
    else floor = Math.max(floor, Math.min(after, now.getTime()));
  }
  if (at < floor) {
    if (at < floor - TOLERANCE) doubt = true;
    at = floor;
  }
  return { at: new Date(at), recordedAt: now, doubt };
}

/** Selisih yang cukup besar untuk disebut "dicatat saat offline". */
export const isLateRecord = (at: Date, recordedAt: Date) => recordedAt.getTime() - at.getTime() > TOLERANCE;

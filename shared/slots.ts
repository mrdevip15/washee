/** Hari dan jam antar-jemput. Jamnya sama untuk semua cabang. */
import { addDays, dayOf, UTC_OFFSET } from './days';
import type { Timezone } from './domain';

export const SLOTS = ['08-11', '11-14', '14-17', '17-20'] as const;
export type Slot = (typeof SLOTS)[number];
export const MAX_DAYS_AHEAD = 14;

/** "08-11" menjadi "08.00-11.00" atau "08:00-11:00". */
export const slotText = (slot: string, separator: string) =>
  slot.split('-').map((hour) => `${hour}${separator}00`).join('-');

const hourNow = (now: Date, timezone: Timezone) => new Date(now.getTime() + UTC_OFFSET[timezone] * 3_600_000).getUTCHours();

/** Masih bisa dipilih: jamnya belum habis dan tidak lebih dari dua minggu lagi. */
export function isSlotOpen(day: string, slot: Slot, now: Date, timezone: Timezone): boolean {
  const today = dayOf(now, timezone);
  if (day < today || day > addDays(today, MAX_DAYS_AHEAD)) return false;
  return day > today || Number(slot.slice(3)) > hourNow(now, timezone);
}

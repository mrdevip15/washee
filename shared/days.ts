/** Batas hari menurut zona waktu cabang. Tiga zona Indonesia tidak mengenal waktu musim panas, jadi selisihnya tetap. */
import type { Timezone } from './domain';

const HOUR = 3_600_000;
export const UTC_OFFSET: Record<Timezone, number> = { 'Asia/Jakarta': 7, 'Asia/Makassar': 8, 'Asia/Jayapura': 9 };

/** Tepat pukul 00.00 waktu cabang pada tanggal ini. */
export const dayStart = (day: string, timezone: Timezone) => new Date(Date.parse(`${day}T00:00:00Z`) - UTC_OFFSET[timezone] * HOUR);

export const dayOf = (at: Date, timezone: Timezone) => new Date(at.getTime() + UTC_OFFSET[timezone] * HOUR).toISOString().slice(0, 10);

export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 24 * HOUR).toISOString().slice(0, 10);

export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / (24 * HOUR));

/** 2026-12-26 menjadi tanggal pertama dan terakhir bulannya. */
export function monthOf(day: string): { from: string; to: string } {
  const [year, month] = day.split('-').map(Number);
  return { from: `${day.slice(0, 7)}-01`, to: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10) };
}

export const addMonths = (day: string, n: number) => {
  const [year, month] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1 + n, 1)).toISOString().slice(0, 10);
};

/** Selisih hari kalender, untuk "sudah siap 3 hari". */
export const calendarDays = (from: Date, to: Date, timezone: Timezone) => daysBetween(dayOf(from, timezone), dayOf(to, timezone));

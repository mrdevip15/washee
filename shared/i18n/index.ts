import type { Lang, Timezone } from '../domain';
import { slotText, type Slot } from '../slots';
import { en } from './en';
import { id } from './id';

/** Teks menjadi `string`, fungsi tetap dengan parameter yang sama, sehingga kunci yang hilang gagal di typecheck. */
type Widen<T> = T extends (...args: infer A) => string ? (...args: A) => string : T extends string ? string : { [K in keyof T]: Widen<T[K]> };
export type Dictionary = Widen<typeof id>;

export const DICTIONARIES: Record<Lang, Dictionary> = { id, en };
/** Nama bahasa selalu ditulis dalam bahasanya sendiri. */
export const LANG_NAMES: Record<Lang, string> = { id: 'Bahasa Indonesia', en: 'English' };
export const BRAND = 'Washee';

const LOCALES: Record<Lang, string> = { id: 'id-ID', en: 'en-GB' };

/** 2026-12-25 menurut zona waktu cabang; untuk membandingkan "hari yang sama". */
export function dayKey(at: Date, timezone: Timezone): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Semua format angka, uang, dan tanggal untuk satu bahasa dan satu zona waktu. */
export function formatters(lang: Lang, timezone: Timezone) {
  const t = DICTIONARIES[lang];
  const locale = LOCALES[lang];
  const integer = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  const decimal = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const clock = new Intl.DateTimeFormat(locale, { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const short = new Intl.DateTimeFormat(locale, { timeZone: timezone, weekday: 'short', day: 'numeric', month: 'short' });
  const full = new Intl.DateTimeFormat(locale, { timeZone: timezone, weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const month = new Intl.DateTimeFormat(locale, { timeZone: timezone, month: 'long', year: 'numeric' });
  const long = new Intl.DateTimeFormat(locale, { timeZone: timezone, weekday: 'long', day: 'numeric', month: 'long' });

  const dayMonth = new Intl.DateTimeFormat(locale, { timeZone: timezone, day: 'numeric', month: 'short' });
  const weekday = new Intl.DateTimeFormat(locale, { timeZone: timezone, weekday: 'short' });

  const dayText = (day: string, now: Date | null) => {
    // Tengah hari UTC jatuh di tanggal yang sama untuk ketiga zona waktu.
    const noon = new Date(`${day}T12:00:00Z`);
    if (!now) return short.format(noon);
    const near = (offset: number) => dayKey(new Date(now.getTime() + offset * 86_400_000), timezone);
    return day === near(0) ? t.common.today : day === near(1) ? t.common.tomorrow : day === near(-1) ? t.common.yesterday : short.format(noon);
  };
  const slot = (value: Slot) => slotText(value, lang === 'id' ? '.' : ':');

  return {
    int: (n: number) => integer.format(n),
    /** Rp34.000 (id) atau Rp34,000 (en). */
    money: (n: number) => `${n < 0 ? '-' : ''}Rp${integer.format(Math.abs(n))}`,
    qty: (centi: number) => decimal.format(centi / 100),
    /** Untuk layar: "Hari ini 20.36", "Besok 09.00", atau "Min, 27 Des 09.00". */
    when(iso: string, now: Date): string {
      const at = new Date(iso);
      const time = clock.format(at);
      const day = dayKey(at, timezone);
      const near = (offset: number) => dayKey(new Date(now.getTime() + offset * 86_400_000), timezone);
      if (day === near(0)) return `${t.common.today} ${time}`;
      if (day === near(1)) return `${t.common.tomorrow} ${time}`;
      if (day === near(-1)) return `${t.common.yesterday} ${time}`;
      return `${short.format(at)} ${time}`;
    },
    /** Pendek, untuk di tengah kalimat dan kolom sempit: "08.05" hari ini, "Jum 10.12" minggu ini, selebihnya "26 Des". */
    brief(iso: string, now: Date): string {
      const at = new Date(iso);
      if (dayKey(at, timezone) === dayKey(now, timezone)) return clock.format(at);
      return Math.abs(at.getTime() - now.getTime()) < 6 * 86_400_000 ? `${weekday.format(at)} ${clock.format(at)}` : dayMonth.format(at);
    },
    /** Untuk nota: tetap benar walau dibaca besok. */
    dateTime(iso: string): string {
      const at = new Date(iso);
      return `${full.format(at)} ${clock.format(at)}`;
    },
    /** "Hari ini", "Besok", atau "Min, 27 Des", dari 2026-12-27. */
    day: dayText,
    /** Hari di tengah kalimat: "Selesai besok 18.00". */
    mid: (when: string) => ([t.common.today, t.common.tomorrow, t.common.yesterday].some((day) => when.startsWith(day)) ? when.charAt(0).toLowerCase() + when.slice(1) : when),
    /** "08.00-11.00" */
    slot,
    /** Jadwal antar-jemput; null = belum ditentukan. Tanpa `now` harinya selalu bertanggal, untuk pesan yang dibaca kapan saja. */
    schedule: (day: string | null, hours: Slot | null, now: Date | null) => (day && hours ? `${dayText(day, now)} ${slot(hours)}` : null),
    longDate: (at: Date) => long.format(at),
    /** "12.00" */
    time: (iso: string) => clock.format(new Date(iso)),
    /** "7 Jan" */
    dayMonth: (at: Date) => dayMonth.format(at),
    /** "Kam" untuk hari dari 2026-12-31. */
    weekday: (day: string) => weekday.format(new Date(`${day}T12:00:00Z`)),
    /** "Desember 2026" */
    month: (at: Date) => month.format(at),
    /** "Sab, 26 Des 2026" */
    date: (iso: string) => full.format(new Date(iso)),
  };
}
export type Formatters = ReturnType<typeof formatters>;

/** Nama layanan sesuai bahasa; tanpa nama Inggris, nama aslinya dipakai. */
export const localName = (item: { name: string; nameEn: string }, lang: Lang) => (lang === 'en' && item.nameEn ? item.nameEn : item.name);

export const tagNumber = (n: number) => String(n).padStart(4, '0');

/** Tulisan di kartu pesanan: satu sumber untuk kartu bernomor tag dan kartu tanpa nomor tag. */
import type { OrderDto } from './api';
import { calendarDays, dayOf } from './days';
import type { Timezone } from './domain';
import type { Dictionary, Formatters } from './i18n';
import { isLate } from './nota';

export type CardTone = 'late' | 'today' | 'ready' | 'plain' | 'done';
export interface CardTime {
  tone: CardTone;
  /** Kalimat tenggat di badan kartu. */
  line: string;
  /** Isi pangkal kartu saat nomor tag dimatikan. */
  head: string;
  num: string;
}

const MINUTE = 60_000;
/** "3 jam", "2 hari"; dibulatkan ke bawah, paling sedikit satu menit. */
export function howLong(ms: number, t: Dictionary): string {
  const minutes = Math.max(1, Math.floor(ms / MINUTE));
  if (minutes < 60) return t.tag.minutes(minutes);
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? t.tag.hoursShort(hours) : t.tag.days(Math.floor(hours / 24));
}

/** Sisa waktu hanya ditulis kalau sudah dekat, supaya yang mendesak terlihat beda. */
const SOON = 3 * 60 * MINUTE;

export function cardTime(order: Pick<OrderDto, 'stage' | 'dueAt' | 'stageAt' | 'cancelledAt'>, t: Dictionary, f: Formatters, now: Date, timezone: Timezone): CardTime {
  const { stub } = t.tag;
  const dayText = (at: Date) => (Math.abs(calendarDays(now, at, timezone)) <= 6 ? f.weekday(dayOf(at, timezone)) : f.dayMonth(at));
  if (order.cancelledAt) return { tone: 'done', line: t.tag.cancelledAt(f.brief(order.cancelledAt, now)), head: stub.cancelled, num: dayText(new Date(order.cancelledAt)) };
  if (order.stage === 'picked_up') return { tone: 'done', line: t.tag.pickedUp(f.brief(order.stageAt, now)), head: stub.picked, num: dayText(new Date(order.stageAt)) };
  if (order.stage === 'ready') {
    // Setelah siap, yang berguna adalah sudah berapa lama menunggu, bukan tenggatnya.
    const days = calendarDays(new Date(order.stageAt), now, timezone);
    return { tone: 'ready', line: days > 0 ? t.tag.readyFor(t.tag.days(days)) : t.tag.readyToday, head: stub.ready, num: days > 0 ? t.tag.days(days) : stub.now };
  }
  const due = new Date(order.dueAt);
  const left = due.getTime() - now.getTime();
  if (isLate(order, now)) return { tone: 'late', line: t.tag.lateFor(howLong(-left, t)), head: stub.late, num: howLong(-left, t) };
  const time = f.time(order.dueAt);
  if (calendarDays(now, due, timezone) === 0) return { tone: 'today', line: left <= SOON ? t.tag.atSoon(time, howLong(left, t)) : t.tag.at(time), head: stub.today, num: time };
  return { tone: 'plain', line: f.when(order.dueAt, now), head: stub.due, num: dayText(due) };
}

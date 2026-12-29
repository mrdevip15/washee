import { useState } from 'react';
import { addDays, dayOf } from '../../../shared/days';
import type { Timezone } from '../../../shared/domain';
import { formatters } from '../../../shared/i18n';
import { isSlotOpen, MAX_DAYS_AHEAD, SLOTS, type Slot } from '../../../shared/slots';
import { useLanguage } from '../state/language';
import { Chips } from './Chips';

export interface Schedule {
  day: string | null;
  slot: Slot | null;
}

interface Props {
  value: Schedule;
  onChange: (value: Schedule) => void;
  now: Date;
  timezone: Timezone;
  /** Boleh dikosongkan, misalnya antaran yang menunggu cuciannya siap. */
  optional?: boolean;
  /** Jadwal lama; tetap boleh dipakai walau jamnya sudah lewat. */
  kept?: Schedule;
  error?: boolean;
}

/** Yang langsung terlihat; sisanya lewat "Hari lain". */
const NEAR = 3;

/** Hari dan jam antar-jemput; yang jamnya sudah lewat tidak bisa dipilih. */
export function ScheduleFields({ value, onChange, now, timezone, optional, kept, error }: Props) {
  const { t, lang } = useLanguage();
  const f = formatters(lang, timezone);
  const today = dayOf(now, timezone);
  const isKept = (day: string, slot: Slot) => day === kept?.day && slot === kept.slot;
  const open = (day: string, slot: Slot) => isKept(day, slot) || isSlotOpen(day, slot, now, timezone);
  const ahead = Array.from({ length: MAX_DAYS_AHEAD + 1 }, (_, i) => addDays(today, i)).filter((day) => SLOTS.some((slot) => open(day, slot)));
  const days = kept?.day && !ahead.includes(kept.day) ? [kept.day, ...ahead] : ahead;
  const [all, setAll] = useState(() => value.day !== null && days.indexOf(value.day) >= NEAR);
  const pickDay = (day: string) => {
    if (day === 'more') return setAll(true);
    if (day === 'later') return onChange({ day: null, slot: null });
    const slot = value.slot && open(day, value.slot) ? value.slot : (SLOTS.find((s) => open(day, s)) ?? null);
    onChange({ day, slot });
  };
  const options = [
    ...(optional ? [{ value: 'later', label: t.schedule.later }] : []),
    ...(all ? days : days.slice(0, NEAR)).map((day) => ({ value: day, label: f.day(day, now) })),
    ...(!all && days.length > NEAR ? [{ value: 'more', label: t.schedule.more }] : []),
  ];
  return (
    <div>
      <Chips label={t.schedule.day} options={options} value={value.day ?? (optional ? 'later' : null)} onChange={pickDay} wrong={error && !value.day} />
      {value.day && <Chips label={t.schedule.slot} options={SLOTS.map((slot) => ({ value: slot, label: f.slot(slot), disabled: !open(value.day!, slot) }))} value={value.slot} onChange={(slot) => onChange({ day: value.day, slot })} />}
    </div>
  );
}

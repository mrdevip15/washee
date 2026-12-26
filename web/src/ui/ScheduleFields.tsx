import { MenuItem, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { addDays, dayOf } from '../../../shared/days';
import type { Timezone } from '../../../shared/domain';
import { formatters } from '../../../shared/i18n';
import { isSlotOpen, MAX_DAYS_AHEAD, SLOTS, type Slot } from '../../../shared/slots';
import { useLanguage } from '../state/language';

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

/** Hari dan jam antar-jemput; yang jamnya sudah lewat tidak bisa dipilih. */
export function ScheduleFields({ value, onChange, now, timezone, optional, kept, error }: Props) {
  const { t, lang } = useLanguage();
  const f = formatters(lang, timezone);
  const today = dayOf(now, timezone);
  const isKept = (day: string, slot: Slot) => day === kept?.day && slot === kept.slot;
  const open = (day: string, slot: Slot) => isKept(day, slot) || isSlotOpen(day, slot, now, timezone);
  const ahead = Array.from({ length: MAX_DAYS_AHEAD + 1 }, (_, i) => addDays(today, i)).filter((day) => SLOTS.some((slot) => open(day, slot)));
  const days = kept?.day && !ahead.includes(kept.day) ? [kept.day, ...ahead] : ahead;
  const pickDay = (day: string) => {
    if (!day) return onChange({ day: null, slot: null });
    const slot = value.slot && open(day, value.slot) ? value.slot : (SLOTS.find((s) => open(day, s)) ?? null);
    onChange({ day, slot });
  };
  return (
    <>
      <TextField select label={t.schedule.day} value={value.day ?? ''} onChange={(e) => pickDay(e.target.value)} error={error && !value.day} fullWidth>
        {optional && <MenuItem value="">{t.schedule.later}</MenuItem>}
        {days.map((day) => (
          <MenuItem key={day} value={day}>
            {f.day(day, now)}
          </MenuItem>
        ))}
      </TextField>
      {value.day && (
        <div>
          <Typography variant="body2" sx={{ fontWeight: 700, mb: 0.5 }}>
            {t.schedule.slot}
          </Typography>
          <ToggleButtonGroup
            exclusive
            color="primary"
            value={value.slot}
            onChange={(_, slot: Slot | null) => slot && onChange({ day: value.day, slot })}
            aria-label={t.schedule.slot}
            sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1, '& .MuiToggleButtonGroup-grouped': { border: '1px solid', borderColor: 'divider', borderRadius: '10px !important', m: 0 } }}
          >
            {SLOTS.map((slot) => (
              <ToggleButton key={slot} value={slot} disabled={!open(value.day!, slot)}>
                {f.slot(slot)}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        </div>
      )}
    </>
  );
}

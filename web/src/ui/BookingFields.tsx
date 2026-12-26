import { Checkbox, FormControlLabel, Stack, Switch, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import type { ServiceDto } from '../../../shared/api';
import { SPEEDS, type Speed, type Timezone } from '../../../shared/domain';
import { formatters, localName, type Dictionary } from '../../../shared/i18n';
import type { MyBookingInput } from '../../../shared/schemas';
import type { Slot } from '../../../shared/slots';
import { useLanguage } from '../state/language';
import { ScheduleFields } from './ScheduleFields';
import { Stepper } from './Stepper';

/** Isian permintaan dari rumah, dipakai staf dan pelanggan. */
export interface BookingDraft {
  speed: Speed;
  /** Layanan yang dipilih; jumlah hanya untuk yang dihitung per potong, 0 = belum tahu. */
  items: Record<string, number>;
  pickup: boolean;
  delivery: boolean;
  address: string;
  day: string | null;
  slot: Slot | null;
  note: string;
}
export const newBooking = (address: string, pickup: boolean): BookingDraft => ({ speed: 'regular', items: {}, pickup, delivery: pickup, address, day: null, slot: null, note: '' });

export const bookingWork = (d: BookingDraft): Omit<MyBookingInput, 'id' | 'promoCode'> => ({
  speed: d.speed,
  items: Object.entries(d.items).map(([serviceId, n]) => ({ serviceId, qtyCenti: n ? n * 100 : null })),
  note: d.note.trim(),
  pickup: d.pickup,
  delivery: d.delivery,
  address: d.pickup || d.delivery ? d.address.trim() : '',
  day: d.pickup ? d.day : null,
  slot: d.pickup ? d.slot : null,
});

export function bookingError(d: BookingDraft, t: Dictionary): string | null {
  if (Object.keys(d.items).length === 0) return t.booking.errServices;
  if ((d.pickup || d.delivery) && !d.address.trim()) return t.booking.errAddress;
  if (d.pickup && !(d.day && d.slot)) return t.booking.errSchedule;
  return null;
}

interface Props {
  value: BookingDraft;
  onChange: (draft: BookingDraft) => void;
  services: ServiceDto[];
  now: Date;
  timezone: Timezone;
  /** Ongkos sekali jalan; ditulis di sebelah pilihannya. */
  tripFee: number;
  tried: boolean;
}

export function BookingFields({ value, onChange, services, now, timezone, tripFee, tried }: Props) {
  const { t, lang } = useLanguage();
  const f = formatters(lang, timezone);
  const set = (change: Partial<BookingDraft>) => onChange({ ...value, ...change });
  const offered = services.filter((s) => s.active && (value.speed === 'regular' || s.priceExpress !== null));
  const pickSpeed = (speed: Speed) => {
    const kept = services.filter((s) => s.active && (speed === 'regular' || s.priceExpress !== null) && s.id in value.items);
    set({ speed, items: Object.fromEntries(kept.map((s) => [s.id, value.items[s.id]])) });
  };
  const toggle = (id: string, on: boolean) => {
    const { [id]: _, ...rest } = value.items;
    set({ items: on ? { ...rest, [id]: 0 } : rest });
  };
  const count = (id: string, n: number) => set({ items: { ...value.items, [id]: Math.min(999, Math.max(0, n)) } });
  const fee = tripFee ? t.booking.perTrip(f.money(tripFee)) : t.booking.freeTrip;
  return (
    <Stack spacing={2}>
      {services.some((s) => s.active && s.priceExpress !== null) && (
        <ToggleButtonGroup exclusive fullWidth color="primary" value={value.speed} onChange={(_, v: Speed | null) => v && pickSpeed(v)} aria-label={t.orderForm.speed}>
          {SPEEDS.map((s) => (
            <ToggleButton key={s} value={s}>
              {t.speeds[s]}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      )}
      <div role="group" aria-label={t.booking.what}>
        <Typography variant="h2" sx={{ mb: 1 }}>
          {t.booking.what}
        </Typography>
        <Stack spacing={1}>
          {offered.map((s) => {
            const picked = s.id in value.items;
            const express = value.speed === 'express';
            const name = localName(s, lang);
            return (
              <Stack
                key={s.id}
                direction="row"
                useFlexGap
                sx={{ flexWrap: 'wrap', alignItems: 'center', border: 2, borderColor: picked ? 'primary.main' : tried && !Object.keys(value.items).length ? 'error.main' : 'divider', borderRadius: 2, bgcolor: 'background.paper', pl: 1.25, pr: 1, py: 0.75 }}
              >
                <FormControlLabel
                  sx={{ flex: '1 1 170px', minWidth: 0, m: 0 }}
                  control={<Checkbox checked={picked} onChange={(_, on) => toggle(s.id, on)} />}
                  label={
                    <>
                      <Typography component="span" sx={{ display: 'block', fontWeight: 800 }}>
                        {name}
                      </Typography>
                      <Typography component="span" variant="body2" color="text.secondary" sx={{ display: 'block' }}>
                        {t.service.price(f.money(express ? s.priceExpress! : s.priceRegular), t.units[s.unit], t.hours(express ? s.hoursExpress! : s.hoursRegular))}
                      </Typography>
                    </>
                  }
                />
                {picked && s.unit === 'item' && (
                  <Stepper name={name} value={value.items[s.id] ? String(value.items[s.id]) : ''} empty={!value.items[s.id]} inputMode="numeric" onType={(text) => count(s.id, Number(text.replace(/\D/g, '')))} onBump={(d) => count(s.id, value.items[s.id] + d)} />
                )}
              </Stack>
            );
          })}
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          {t.booking.weighedAtShop}
        </Typography>
      </div>

      <div role="group" aria-label={t.booking.how}>
        <Typography variant="h2" sx={{ mb: 0.5 }}>
          {t.booking.how}
        </Typography>
        <FormControlLabel control={<Switch checked={value.pickup} onChange={(_, on) => set({ pickup: on })} />} label={t.booking.wantPickup} sx={{ display: 'flex', minHeight: 48, mr: 0 }} />
        <FormControlLabel control={<Switch checked={value.delivery} onChange={(_, on) => set({ delivery: on })} />} label={t.booking.wantDelivery} sx={{ display: 'flex', minHeight: 48, mr: 0 }} />
        <Typography variant="body2" color="text.secondary">
          {value.pickup || value.delivery ? fee : t.booking.selfBoth}
        </Typography>
      </div>
      {(value.pickup || value.delivery) && (
        <TextField
          label={t.booking.address}
          value={value.address}
          onChange={(e) => set({ address: e.target.value })}
          error={tried && !value.address.trim()}
          helperText={t.booking.addressHint}
          fullWidth
          multiline
          minRows={2}
          slotProps={{ htmlInput: { maxLength: 200, autoComplete: 'street-address' } }}
        />
      )}
      {value.pickup && <ScheduleFields value={value} onChange={set} now={now} timezone={timezone} error={tried} />}
      <TextField label={t.booking.note} value={value.note} onChange={(e) => set({ note: e.target.value })} fullWidth multiline minRows={2} slotProps={{ htmlInput: { maxLength: 300 } }} />
    </Stack>
  );
}

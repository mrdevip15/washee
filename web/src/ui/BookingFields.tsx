import Place from '@mui/icons-material/Place';
import { Box, FormControlLabel, Stack, Switch, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import type { ServiceDto } from '../../../shared/api';
import { SPEEDS, type Speed, type Timezone } from '../../../shared/domain';
import { formatters, localName, type Dictionary } from '../../../shared/i18n';
import type { MyBookingInput } from '../../../shared/schemas';
import type { Slot } from '../../../shared/slots';
import { useLanguage } from '../state/language';
import { CheckChips } from './Chips';
import { Facts } from './common';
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
  /** Ongkos sekali jalan. Null bila ongkosnya diisi sendiri di tempat lain. */
  tripFee: number | null;
  tried: boolean;
}

export function BookingFields({ value, onChange, services, now, timezone, tripFee, tried }: Props) {
  const { t, lang } = useLanguage();
  const f = formatters(lang, timezone);
  const express = value.speed === 'express';
  const set = (change: Partial<BookingDraft>) => onChange({ ...value, ...change });
  const offered = services.filter((s) => s.active && (!express || s.priceExpress !== null));
  const pickSpeed = (speed: Speed) => {
    const kept = services.filter((s) => s.active && (speed === 'regular' || s.priceExpress !== null) && s.id in value.items);
    set({ speed, items: Object.fromEntries(kept.map((s) => [s.id, value.items[s.id]])) });
  };
  const toggle = (id: string, on: boolean) => {
    const { [id]: _, ...rest } = value.items;
    set({ items: on ? { ...rest, [id]: 0 } : rest });
  };
  const count = (id: string, n: number) => set({ items: { ...value.items, [id]: Math.min(999, Math.max(0, n)) } });
  const picked = offered.filter((s) => s.id in value.items);
  const rides = Number(value.pickup) + Number(value.delivery);
  return (
    <Stack spacing={2.25}>
      <section>
        <Typography variant="h2" sx={{ mb: 0.5 }}>
          {t.booking.what}
        </Typography>
        <CheckChips label={t.booking.what} options={offered.map((s) => ({ value: s.id, label: localName(s, lang) }))} value={Object.keys(value.items)} onToggle={toggle} wrong={tried && !picked.length} />
        {picked.length > 0 && (
          <Box className="rows" sx={{ mt: 0.75, gap: '6px !important' }}>
            {picked.map((s) => {
              const name = localName(s, lang);
              return (
                <Stack key={s.id} direction="row" sx={{ alignItems: 'center', gap: 1, minHeight: s.unit === 'item' ? 48 : 0 }}>
                  <Typography variant="body2" color="textSecondary" sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                    <b>{name}</b> · {t.service.per(f.money(express ? s.priceExpress! : s.priceRegular), t.units[s.unit])} · {t.hours(express ? s.hoursExpress! : s.hoursRegular)}
                  </Typography>
                  {s.unit === 'item' && (
                    <Stepper name={name} value={value.items[s.id] ? String(value.items[s.id]) : ''} empty={!value.items[s.id]} inputMode="numeric" onType={(text) => count(s.id, Number(text.replace(/\D/g, '')))} onBump={(d) => count(s.id, value.items[s.id] + d)} />
                  )}
                </Stack>
              );
            })}
          </Box>
        )}
      </section>
      {services.some((s) => s.active && s.priceExpress !== null) && (
        <ToggleButtonGroup exclusive fullWidth value={value.speed} onChange={(_, v: Speed | null) => v && pickSpeed(v)} aria-label={t.orderForm.speed}>
          {SPEEDS.map((s) => (
            <ToggleButton key={s} value={s}>
              {t.speeds[s]}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
      )}
      <section>
        <Typography variant="h2" sx={{ mb: 0.5 }}>
          {t.booking.how}
        </Typography>
        <FormControlLabel labelPlacement="start" control={<Switch checked={value.pickup} onChange={(_, on) => set({ pickup: on })} />} label={t.booking.wantPickup} sx={{ display: 'flex', justifyContent: 'space-between', minHeight: 48, mx: 0 }} />
        <FormControlLabel labelPlacement="start" control={<Switch checked={value.delivery} onChange={(_, on) => set({ delivery: on })} />} label={t.booking.wantDelivery} sx={{ display: 'flex', justifyContent: 'space-between', minHeight: 48, mx: 0 }} />
        {rides === 0 && (
          <Typography variant="body2" color="textSecondary">
            {t.booking.selfBoth}
          </Typography>
        )}
      </section>
      {value.pickup && (
        <section>
          <Typography variant="h2" sx={{ mb: 0.5 }}>
            {t.booking.when}
          </Typography>
          <ScheduleFields value={value} onChange={set} now={now} timezone={timezone} error={tried} />
        </section>
      )}
      {rides > 0 && (
        <>
          <TextField
            label={t.booking.address}
            value={value.address}
            onChange={(e) => set({ address: e.target.value })}
            error={tried && !value.address.trim()}
            placeholder={t.booking.addressHint}
            fullWidth
            multiline
            slotProps={{ htmlInput: { maxLength: 200, autoComplete: 'street-address' }, input: { startAdornment: <Place sx={{ mr: 1, color: 'text.secondary' }} /> } }}
          />
          {tripFee !== null && <Facts rows={[{ label: rides === 2 ? t.booking.feeBoth : t.trip.fee, value: tripFee ? f.money(tripFee * rides) : t.trip.free }]} />}
        </>
      )}
    </Stack>
  );
}

/** Catatan bebas untuk toko; terpisah supaya halaman pelanggan bisa melipatnya. */
export const BookingNote = ({ value, onChange }: { value: string; onChange: (note: string) => void }) => {
  const { t } = useLanguage();
  return <TextField label={t.booking.note} value={value} onChange={(e) => onChange(e.target.value)} fullWidth multiline minRows={2} slotProps={{ htmlInput: { maxLength: 300 } }} />;
};

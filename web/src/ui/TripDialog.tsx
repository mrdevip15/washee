import { Alert, MenuItem, TextField } from '@mui/material';
import { useState } from 'react';
import type { OrderDto, TripDto, TripResultDto } from '../../../shared/api';
import { failedWith } from '../lib/api';
import { newId } from '../lib/id';
import { useSubmit } from '../lib/submit';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { useToast } from '../state/toast';
import { FormSheet } from './FormSheet';
import { MoneyField } from './MoneyField';
import { ScheduleFields, type Schedule } from './ScheduleFields';

export function CourierField({ value, onChange }: { value: string | null; onChange: (id: string | null) => void }) {
  const { boot } = useSession();
  const t = useT();
  return (
    <TextField select label={t.trip.courier} value={value && boot.people.some((p) => p.id === value) ? value : ''} onChange={(e) => onChange(e.target.value || null)} fullWidth>
      <MenuItem value="">{t.trip.noCourier}</MenuItem>
      {boot.people.map((p) => (
        <MenuItem key={p.id} value={p.id}>
          {[p.name, p.jobTitle].filter(Boolean).join(' · ')}
        </MenuItem>
      ))}
    </TextField>
  );
}

/** Menjadwalkan antaran untuk satu pesanan, atau mengatur ulang perjalanan yang sudah ada. */
export function TripDialog({ trip, order, address: known = '', onClose }: { trip?: TripDto; order?: OrderDto; address?: string; onClose: () => void }) {
  const { boot, branch, now, call, keepTrips, refresh } = useSession();
  const t = useT();
  const { notify } = useToast();
  const { busy, failure, submit } = useSubmit();
  const [id] = useState(newId);
  const [address, setAddress] = useState(trip?.address ?? known);
  const [schedule, setSchedule] = useState<Schedule>({ day: trip?.day ?? null, slot: trip?.slot ?? null });
  const [fee, setFee] = useState(String(trip?.fee ?? boot.rules.tripFee));
  const [courierId, setCourierId] = useState(trip?.courierId ?? null);
  const [note, setNote] = useState(trip?.note ?? '');
  // Versi yang dibuka pertama kali; kalau orang lain mengubahnya lebih dulu, server menolak.
  const [baseVersion] = useState(trip?.version ?? 1);

  const save = () =>
    submit(async () => {
      const plan = { address: address.trim(), ...schedule, fee: Number(fee) || 0, note: note.trim(), courierId };
      try {
        await keepTrips(
          trip
            ? await call<TripResultDto>('PUT', `/branches/${branch.id}/trips/${trip.id}`, { baseVersion, ...plan })
            : await call<TripResultDto>('POST', `/branches/${branch.id}/trips`, { id, orderId: order!.id, ...plan }),
        );
      } catch (error) {
        if (failedWith(error, 'STALE', 'TRIP_CLOSED', 'TRIP_OPEN', 'ORDER_CLOSED')) void refresh().catch(() => {});
        throw error;
      }
      notify(t.trip.saved);
      onClose();
    });

  return (
    <FormSheet title={trip ? t.trip.planTitle(t.trip.kinds[trip.kind], trip.name) : t.trip.addTitle} action={t.trip.save} busy={busy} failure={failure} blocked={!address.trim()} onSubmit={() => void save()} onClose={onClose}>
      <TextField label={t.booking.address} value={address} onChange={(e) => setAddress(e.target.value)} fullWidth multiline minRows={2} slotProps={{ htmlInput: { maxLength: 200 } }} />
      <ScheduleFields optional value={schedule} onChange={setSchedule} now={now} timezone={branch.timezone} kept={trip} />
      <CourierField value={courierId} onChange={setCourierId} />
      <MoneyField label={t.trip.fee} value={fee} onValue={setFee} helperText={t.trip.feeHint} />
      <TextField label={t.trip.note} value={note} onChange={(e) => setNote(e.target.value)} fullWidth multiline minRows={2} slotProps={{ htmlInput: { maxLength: 300 } }} />
      {trip?.status === 'asked' && <Alert severity="info">{t.trip.askedHint}</Alert>}
    </FormSheet>
  );
}

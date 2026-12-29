import CheckRounded from '@mui/icons-material/CheckRounded';
import { Alert, Box, Button, Stack } from '@mui/material';
import { useState, type FormEvent } from 'react';
import type { TripResultDto } from '../../../shared/api';
import { errorText } from '../lib/api';
import { newId } from '../lib/id';
import { replace, useLeaveGuard } from '../lib/router';
import { useSubmit } from '../lib/submit';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { useToast } from '../state/toast';
import { BookingFields, BookingNote, bookingError, bookingWork, newBooking } from '../ui/BookingFields';
import { Dock, LeaveDialog, PageHead, Tip } from '../ui/common';
import { CourierField } from '../ui/CourierField';
import { CustomerPicker, isWhoReady, whoInput, type Who } from '../ui/CustomerPicker';
import { MoneyField } from '../ui/MoneyField';

/** Permintaan jemput yang datang lewat telepon atau chat, dicatat staf. */
export function BookingForm({ customerId }: { customerId?: string }) {
  const { boot, branch, customer, now, call, keepTrips } = useSession();
  const t = useT();
  const { notify } = useToast();
  const { busy, failure, submit } = useSubmit();
  const [ids] = useState(() => ({ booking: newId(), customer: newId() }));
  const [start] = useState(() => ({ who: { customer: customer(customerId ?? '') ?? null, isNew: false, name: '', phone: '' } as Who, draft: newBooking(customer(customerId ?? '')?.address ?? '', true) }));
  const [who, setWho] = useState(start.who);
  const [draft, setDraft] = useState(start.draft);
  const [fee, setFee] = useState(String(boot.rules.tripFee));
  const [courierId, setCourierId] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const guard = useLeaveGuard(who !== start.who || draft !== start.draft);
  const error = !isWhoReady(who) ? (who.isNew ? t.orderForm.errNewCustomer : t.orderForm.errCustomer) : bookingError(draft, t);
  const moves = draft.pickup || draft.delivery;

  const pick = (next: Who) => {
    setWho(next);
    // Alamat yang sudah dikenal langsung terisi, kecuali sudah ada yang mengetiknya.
    if (next.customer?.address && !draft.address) setDraft({ ...draft, address: next.customer.address });
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (error) return;
    void submit(async () => {
      const result = await call<TripResultDto>('POST', `/branches/${branch.id}/bookings`, {
        id: ids.booking,
        customer: whoInput(who, ids.customer),
        ...bookingWork(draft),
        promoCode: null,
        fee: moves ? Number(fee) || 0 : 0,
        courierId: draft.pickup ? courierId : null,
      });
      await keepTrips(result);
      notify(t.booking.savedNote);
      guard.release();
      replace(`/bookings/${ids.booking}`);
    });
  };

  return (
    <Box component="form" noValidate onSubmit={save} sx={{ maxWidth: 640, mx: 'auto' }}>
      <PageHead title={t.booking.add} onBack={() => guard.leaveTo('/bookings')} />
      <CustomerPicker value={who} onChange={pick} tried={tried} />
      <Box sx={{ mt: 2.5 }}>
        <BookingFields value={draft} onChange={setDraft} services={boot.services} now={now} timezone={branch.timezone} tripFee={null} tried={tried} />
      </Box>
      <Stack spacing={2} sx={{ mt: 2.25 }}>
        {moves && <MoneyField label={t.trip.fee} value={fee} onValue={setFee} helperText={t.trip.feeHint} />}
        {draft.pickup && <CourierField value={courierId} onChange={setCourierId} day={draft.day} />}
        <BookingNote value={draft.note} onChange={(note) => setDraft({ ...draft, note })} />
        {tried && error && <Alert severity="error">{error}</Alert>}
        {failure !== null && <Alert severity="error">{errorText(t, failure)}</Alert>}
      </Stack>
      <Dock>
        <Tip title={t.booking.addTip}>
          <Button type="submit" fullWidth variant="contained" size="large" startIcon={<CheckRounded />} loading={busy} loadingPosition="start">
            {t.booking.save}
          </Button>
        </Tip>
      </Dock>
      <LeaveDialog guard={guard} />
    </Box>
  );
}

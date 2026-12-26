import ArrowBack from '@mui/icons-material/ArrowBack';
import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import { useState, type FormEvent } from 'react';
import type { TripResultDto } from '../../../shared/api';
import { errorText } from '../lib/api';
import { newId } from '../lib/id';
import { replace, useLeaveGuard } from '../lib/router';
import { useSubmit } from '../lib/submit';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { useToast } from '../state/toast';
import { BookingFields, bookingError, bookingWork, newBooking } from '../ui/BookingFields';
import { Block, IconAction, LeaveDialog } from '../ui/common';
import { CustomerPicker, isWhoReady, whoInput, type Who } from '../ui/CustomerPicker';
import { MoneyField } from '../ui/MoneyField';
import { CourierField } from '../ui/TripDialog';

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
    <Box component="form" noValidate onSubmit={save} sx={{ maxWidth: 640, mx: 'auto', pb: 3 }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <IconAction label={t.common.back} onClick={() => guard.leaveTo('/bookings')}>
          <ArrowBack />
        </IconAction>
        <Typography variant="h1">{t.booking.add}</Typography>
      </Stack>
      <Block title={t.orderForm.customer}>
        <CustomerPicker value={who} onChange={pick} tried={tried} />
      </Block>
      <Box sx={{ mt: 3 }}>
        <BookingFields value={draft} onChange={setDraft} services={boot.services} now={now} timezone={branch.timezone} tripFee={0} tried={tried} />
      </Box>
      <Stack spacing={2} sx={{ mt: 2 }}>
        {draft.pickup && <CourierField value={courierId} onChange={setCourierId} />}
        {moves && <MoneyField label={t.trip.fee} value={fee} onValue={setFee} helperText={t.trip.feeHint} />}
        {tried && error && <Alert severity="error">{error}</Alert>}
        {failure !== null && <Alert severity="error">{errorText(t, failure)}</Alert>}
        <Button type="submit" variant="contained" size="large" loading={busy} sx={{ minHeight: 56 }}>
          {t.booking.save}
        </Button>
      </Stack>
      <LeaveDialog guard={guard} />
    </Box>
  );
}

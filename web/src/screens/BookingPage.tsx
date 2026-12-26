import ArrowBack from '@mui/icons-material/ArrowBack';
import BlockIcon from '@mui/icons-material/Block';
import CheckRounded from '@mui/icons-material/CheckRounded';
import PersonOutlined from '@mui/icons-material/PersonOutlined';
import ReceiptLongOutlined from '@mui/icons-material/ReceiptLongOutlined';
import ScaleOutlined from '@mui/icons-material/ScaleOutlined';
import { Alert, Box, Button, Chip, CircularProgress, Stack, TextField, Typography } from '@mui/material';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { BookingDto, TripResultDto } from '../../../shared/api';
import { isOpenBooking } from '../../../shared/domain';
import { bookingText } from '../../../shared/messages';
import { errorText, failedWith } from '../lib/api';
import { newId } from '../lib/id';
import { sharedTrackLink } from '../lib/links';
import { go } from '../lib/router';
import { useSubmit } from '../lib/submit';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { useToast } from '../state/toast';
import { Block, ConfirmDialog, IconAction, Tip } from '../ui/common';
import { CustomerPicker, isWhoReady, whoInput, type Who } from '../ui/CustomerPicker';
import { FormSheet } from '../ui/FormSheet';
import { MoneyField } from '../ui/MoneyField';
import { ScheduleFields, type Schedule } from '../ui/ScheduleFields';
import { TrackLink } from '../ui/TrackLink';
import { TripCard } from '../ui/TripCard';
import { CourierField } from '../ui/TripDialog';
import { ChatButton } from '../ui/WhatsAppButton';
import { useBecoming, useItemsText } from './Bookings';

/** Menerima permintaan: siapa orangnya, kapan dijemput, dan siapa kurirnya. */
function AcceptDialog({ booking, onClose }: { booking: BookingDto; onClose: () => void }) {
  const { branch, now, call, keepTrips, refresh, f } = useSession();
  const t = useT();
  const { notify } = useToast();
  const { busy, failure, submit } = useSubmit();
  const [customerId] = useState(newId);
  const [who, setWho] = useState<Who>({ customer: null, isNew: true, name: booking.name, phone: booking.phone });
  const [schedule, setSchedule] = useState<Schedule>({ day: booking.day, slot: booking.slot });
  const [fee, setFee] = useState(String(booking.tripFee));
  const [courierId, setCourierId] = useState<string | null>(null);
  const moves = booking.pickup || booking.delivery;
  const ready = (booking.customerId !== null || isWhoReady(who)) && (!booking.pickup || (schedule.day !== null && schedule.slot !== null));
  const save = () =>
    submit(async () => {
      const customer = booking.customerId ? { id: booking.customerId } : whoInput(who, customerId);
      try {
        await keepTrips(await call<TripResultDto>('POST', `/branches/${branch.id}/bookings/${booking.id}/accept`, { customer, day: schedule.day, slot: schedule.slot, fee: Number(fee) || 0, courierId }));
      } catch (error) {
        if (failedWith(error, 'BOOKING_CLOSED')) void refresh().catch(() => {});
        throw error;
      }
      notify(t.booking.acceptedNote);
      onClose();
    });
  return (
    <FormSheet title={t.booking.acceptTitle(booking.name)} action={t.booking.accept} busy={busy} failure={failure} blocked={!ready} onSubmit={() => void save()} onClose={onClose}>
      {!booking.customerId && (
        <div>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            {t.booking.matchHint}
          </Typography>
          <CustomerPicker value={who} onChange={setWho} tried={false} />
        </div>
      )}
      {booking.pickup && <ScheduleFields value={schedule} onChange={setSchedule} now={now} timezone={branch.timezone} kept={booking} />}
      {booking.pickup && <CourierField value={courierId} onChange={setCourierId} />}
      {moves && <MoneyField label={t.trip.fee} value={fee} onValue={setFee} helperText={booking.pickup && booking.delivery ? t.booking.feeTwice(f.money((Number(fee) || 0) * 2)) : t.trip.feeHint} />}
      {!moves && <Alert severity="info">{t.booking.acceptPlain}</Alert>}
    </FormSheet>
  );
}

function Detail({ booking }: { booking: BookingDto }) {
  const { boot, branch, trips, customer, f, now, online, call, keepTrips } = useSession();
  const t = useT();
  const { notify, notifyError } = useToast();
  const items = useItemsText();
  const becoming = useBecoming().has(booking.id);
  const [dialog, setDialog] = useState<'accept' | 'refuse' | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const open = isOpenBooking(booking.status) && !becoming;
  const rides = trips.filter((x) => x.bookingId === booking.id);
  const pickup = rides.find((x) => x.kind === 'pickup');
  const shop = { shopName: boot.shop.name, demo: boot.shop.demo, lang: boot.shop.noteLang, branch };
  const refuse = async () => {
    setBusy(true);
    try {
      await keepTrips(await call<TripResultDto>('POST', `/branches/${branch.id}/bookings/${booking.id}/close`, { reason: reason.trim() }));
      notify(t.booking.refused);
    } catch (error) {
      notifyError(error);
    }
    setBusy(false);
  };
  const rows: { label: string; value: ReactNode }[] = [
    { label: t.orderForm.phone, value: booking.phone },
    { label: t.orderForm.services, value: `${items(booking)} (${t.speeds[booking.speed]})` },
    { label: t.booking.arrives, value: booking.pickup ? t.booking.pickupAt(f.schedule(booking.day, booking.slot, now) ?? t.schedule.none) : t.booking.selfDrop },
    { label: t.booking.returns, value: booking.delivery ? t.booking.deliverHome : t.booking.selfCollect },
    ...(booking.address ? [{ label: t.booking.address, value: booking.address }] : []),
    ...(booking.pickup || booking.delivery ? [{ label: t.trip.fee, value: booking.tripFee ? f.money(booking.tripFee) : t.trip.free }] : []),
    ...(booking.promoCode ? [{ label: t.orderForm.promo, value: booking.promoCode }] : []),
    ...(booking.note ? [{ label: t.orderForm.note, value: booking.note }] : []),
    { label: t.booking.source, value: `${t.booking.sources[booking.source]} · ${f.when(booking.createdAt, now)}` },
    ...(booking.handledBy ? [{ label: t.booking.handledBy, value: booking.handledBy }] : []),
  ];
  const known = booking.customerId ? customer(booking.customerId) : undefined;

  return (
    <>
      <Stack direction="row" spacing={0.75} sx={{ mt: 1 }}>
        <Chip size="small" color={booking.status === 'new' ? 'primary' : 'default'} label={t.booking.statuses[booking.status]} />
        {becoming && <Chip size="small" label={t.tag.waiting} />}
      </Stack>
      {booking.reason && (
        <Alert severity="warning" sx={{ mt: 2 }}>
          {booking.reason}
        </Alert>
      )}
      {booking.status === 'new' && booking.source === 'public' && (
        <Alert severity="info" sx={{ mt: 2 }}>
          {t.booking.publicHint}
        </Alert>
      )}
      <Box component="dl" sx={{ bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderRadius: 2, px: 2, py: 1, my: 2, '& dt': { color: 'text.secondary', fontSize: '0.875rem', mt: 1 }, '& dd': { m: 0, fontWeight: 700, overflowWrap: 'anywhere', whiteSpace: 'pre-line' } }}>
        {rows.map((r) => (
          <div key={r.label}>
            <dt>{r.label}</dt>
            <dd>{r.value}</dd>
          </div>
        ))}
      </Box>

      <Stack spacing={1}>
        {booking.status === 'new' && open && (
          <Tip title={t.booking.acceptTip}>
            <Button variant="contained" size="large" startIcon={<CheckRounded />} disabled={!online || busy} onClick={() => setDialog('accept')} sx={{ minHeight: 56 }}>
              {t.booking.accept}
            </Button>
          </Tip>
        )}
        {open && (
          <Tip title={t.booking.weighTip}>
            <Button variant={booking.status === 'new' ? 'outlined' : 'contained'} size="large" startIcon={<ScaleOutlined />} onClick={() => go(`/new/booking/${booking.id}`)} sx={{ minHeight: 56 }}>
              {t.booking.weigh}
            </Button>
          </Tip>
        )}
        {booking.orderId && (
          <Tip title={t.booking.openOrderTip}>
            <Button variant="contained" size="large" startIcon={<ReceiptLongOutlined />} onClick={() => go(`/order/${booking.orderId}`)} sx={{ minHeight: 56 }}>
              {t.sync.openOrder}
            </Button>
          </Tip>
        )}
        {booking.status !== 'done' && (
          <ChatButton size="large" phone={booking.phone} text={bookingText(shop, booking, pickup, sharedTrackLink(booking.track))} label={t.booking.chat[booking.status === 'new' ? 'ask' : open ? 'accepted' : 'refused']} tip={t.contact.tip} sx={{ minHeight: 56 }} />
        )}
        {known && (
          <Tip title={t.booking.openCustomerTip}>
            <Button startIcon={<PersonOutlined />} href={`#/customers/${known.id}`}>
              {t.booking.openCustomer}
            </Button>
          </Tip>
        )}
        {open && (
          <Tip title={t.booking.refuseTip}>
            <Button color="error" startIcon={<BlockIcon />} disabled={!online || busy} onClick={() => setDialog('refuse')}>
              {booking.status === 'new' ? t.booking.refuse : t.booking.cancel}
            </Button>
          </Tip>
        )}
      </Stack>
      {!online && open && (
        <Alert severity="info" sx={{ mt: 2 }}>
          {t.booking.needsServer}
        </Alert>
      )}
      {booking.status !== 'done' && !becoming && (
        <Block title={t.track.title}>
          <TrackLink booking={booking} />
        </Block>
      )}
      {rides.length > 0 && (
        <Block title={t.trip.tab}>
          <Stack spacing={1.25}>
            {rides.map((x) => (
              <TripCard key={x.id} trip={x} bare />
            ))}
          </Stack>
        </Block>
      )}
      {dialog === 'accept' && <AcceptDialog booking={booking} onClose={() => setDialog(null)} />}
      <ConfirmDialog
        open={dialog === 'refuse'}
        title={(booking.status === 'new' ? t.booking.refuseTitle : t.booking.cancelTitle)(booking.name)}
        confirmLabel={booking.status === 'new' ? t.booking.refuse : t.booking.cancel}
        stayLabel={booking.status === 'new' ? undefined : t.common.dontCancel}
        onClose={() => setDialog(null)}
        onConfirm={() => void refuse()}
      >
        <Typography sx={{ mb: 2 }}>{t.booking.refuseBody}</Typography>
        <TextField label={t.booking.refuseReason} value={reason} onChange={(e) => setReason(e.target.value)} fullWidth slotProps={{ htmlInput: { maxLength: 200 } }} />
      </ConfirmDialog>
    </>
  );
}

/** Permintaan dari salinan di perangkat; yang lama diambil dari server. */
export function WithBooking({ id, children }: { id: string; children: (booking: BookingDto) => ReactNode }) {
  const { bookings, loaded, call, branch } = useSession();
  const t = useT();
  const [fetched, setFetched] = useState<BookingDto | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const found = bookings.find((b) => b.id === id) ?? fetched;
  const missing = loaded && !found;
  const load = useCallback(() => {
    setFailure(null);
    call<TripResultDto>('GET', `/branches/${branch.id}/bookings/${encodeURIComponent(id)}`).then((result) => setFetched(result.booking), setFailure);
  }, [branch.id, call, id]);
  useEffect(() => {
    if (missing) load();
  }, [missing, load]);
  if (found) return children(found);
  if (failure === null)
    return (
      <Box sx={{ py: 6, textAlign: 'center' }}>
        <CircularProgress aria-label={t.common.loading} />
      </Box>
    );
  const gone = failedWith(failure, 'NOT_FOUND', 'VALIDATION');
  return (
    <Alert severity="warning" action={<Button color="inherit" onClick={() => (gone ? go('/bookings') : load())}>{gone ? t.common.back : t.common.retry}</Button>}>
      {errorText(t, failure)}
    </Alert>
  );
}

export function BookingPage({ id }: { id: string }) {
  const t = useT();
  return (
    <Box sx={{ maxWidth: 640, mx: 'auto' }}>
      <WithBooking id={id}>
        {(booking) => (
          <>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <IconAction label={t.common.back} onClick={() => (history.length > 1 ? history.back() : go('/bookings'))}>
                <ArrowBack />
              </IconAction>
              <Typography variant="h1" sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                {booking.name}
              </Typography>
            </Stack>
            <Detail booking={booking} />
          </>
        )}
      </WithBooking>
    </Box>
  );
}

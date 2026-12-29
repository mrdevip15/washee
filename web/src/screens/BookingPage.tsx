import Chat from '@mui/icons-material/Chat';
import CheckRounded from '@mui/icons-material/CheckRounded';
import Close from '@mui/icons-material/Close';
import Event from '@mui/icons-material/Event';
import LinkIcon from '@mui/icons-material/Link';
import Person from '@mui/icons-material/Person';
import Place from '@mui/icons-material/Place';
import ReceiptLong from '@mui/icons-material/ReceiptLong';
import Scale from '@mui/icons-material/Scale';
import { Alert, Box, Button, CircularProgress, Stack, TextField, Typography } from '@mui/material';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { BookingDto, TripResultDto } from '../../../shared/api';
import { isOpenBooking } from '../../../shared/domain';
import { localName } from '../../../shared/i18n';
import { bookingText } from '../../../shared/messages';
import { waLink, waNumber } from '../../../shared/phone';
import { errorText, failedWith } from '../lib/api';
import { newId } from '../lib/id';
import { mapLink, sharedTrackLink } from '../lib/links';
import { back, go } from '../lib/router';
import { useSubmit } from '../lib/submit';
import { useSession } from '../state/app';
import { useLanguage, useT } from '../state/language';
import { useToast } from '../state/toast';
import { Block, ConfirmDialog, Dock, Facts, PageHead, Row, Sheet, Tip } from '../ui/common';
import { CourierField } from '../ui/CourierField';
import { CustomerPicker, isWhoReady, whoInput, type Who } from '../ui/CustomerPicker';
import { FormSheet } from '../ui/FormSheet';
import { MoneyField } from '../ui/MoneyField';
import { ScheduleFields, type Schedule } from '../ui/ScheduleFields';
import { serviceIcon } from '../ui/serviceIcon';
import { TrackLink } from '../ui/TrackLink';
import { TripCard } from '../ui/TripCard';
import { useBecoming } from './Bookings';

/** Menerima permintaan: siapa kurirnya, dan siapa orangnya bila nomornya belum dikenal. */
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
  const planned = f.schedule(schedule.day, schedule.slot, now);
  const ready = (booking.customerId !== null || isWhoReady(who)) && (!booking.pickup || planned !== null);
  const time = <ScheduleFields value={schedule} onChange={setSchedule} now={now} timezone={branch.timezone} kept={booking} />;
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
    <FormSheet
      title={booking.pickup ? t.booking.who : t.booking.acceptTitle(booking.name)}
      action={booking.pickup && planned ? t.booking.planAction(f.mid(planned)) : t.booking.accept}
      icon={<Event />}
      busy={busy}
      failure={failure}
      blocked={!ready}
      onSubmit={() => void save()}
      onClose={onClose}
    >
      {!booking.customerId && (
        <div>
          <Typography variant="body2" color="textSecondary" sx={{ mb: 1.5 }}>
            {t.booking.matchHint}
          </Typography>
          <CustomerPicker value={who} onChange={setWho} tried={false} />
        </div>
      )}
      {booking.pickup && <CourierField bare value={courierId} onChange={setCourierId} day={schedule.day} />}
      {booking.pickup &&
        (booking.day && booking.slot ? (
          <details className="more">
            <summary>{t.booking.changeTime}</summary>
            {time}
          </details>
        ) : (
          time
        ))}
      {moves && <MoneyField label={t.trip.fee} value={fee} onValue={setFee} helperText={booking.pickup && booking.delivery ? t.booking.feeTwice(f.money((Number(fee) || 0) * 2)) : t.trip.feeHint} />}
      {!moves && <Alert severity="info">{t.booking.acceptPlain}</Alert>}
    </FormSheet>
  );
}

function Detail({ booking }: { booking: BookingDto }) {
  const { boot, branch, trips, customer, f, now, online, call, keepTrips } = useSession();
  const { t, lang } = useLanguage();
  const { notify, notifyError } = useToast();
  const becoming = useBecoming().has(booking.id);
  const [dialog, setDialog] = useState<'accept' | 'refuse' | 'track' | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const fresh = booking.status === 'new';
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
  const legs = Number(booking.pickup) + Number(booking.delivery);
  const facts = [
    { label: t.trip.kinds.pickup, value: booking.pickup ? (f.schedule(booking.day, booking.slot, now) ?? t.schedule.none) : t.booking.selfDrop },
    { label: t.booking.returnTrip, value: booking.delivery ? t.booking.yes : t.booking.no },
    ...(legs ? [{ label: legs === 2 ? t.booking.feeBoth : t.trip.fee, value: booking.tripFee ? f.money(booking.tripFee * legs) : t.trip.free }] : []),
    ...(booking.speed === 'express' ? [{ label: t.orderForm.speed, value: t.speeds.express }] : []),
    ...(booking.promoCode ? [{ label: t.orderForm.promo, value: booking.promoCode }] : []),
    ...(booking.handledBy ? [{ label: t.booking.handledBy, value: booking.handledBy }] : []),
  ];
  const known = booking.customerId ? customer(booking.customerId) : undefined;
  const number = waNumber(booking.phone);
  const weigh = () => go(`/new/booking/${booking.id}`);
  const refuseLabel = fresh ? t.booking.refuse : t.booking.cancel;

  return (
    <>
      <PageHead title={booking.name} sub={`${t.booking.sources[booking.source]} · ${f.brief(booking.createdAt, now)}`} onBack={() => back('/bookings')} />
      <div className="rows">
        {!fresh && <span className="pill" style={{ justifySelf: 'start' }}>{becoming ? t.tag.waiting : t.booking.statuses[booking.status]}</span>}
        {booking.reason && <Alert severity="warning">{booking.reason}</Alert>}
        {fresh && booking.source === 'public' && <Alert severity="info">{t.booking.publicHint}</Alert>}
        <Facts rows={facts} />
        {booking.address && <Row icon={<Place />} title={booking.address} sub={booking.pin ? t.trip.pinSaved : t.trip.mapHint} href={mapLink(booking.address, booking.pin)} external />}
        {booking.items.map((i) => {
          const service = boot.services.find((s) => s.id === i.serviceId);
          return service && <Row key={i.serviceId} icon={serviceIcon(service)} title={localName(service, lang)} sub={i.qtyCenti ? `${f.qty(i.qtyCenti)} ${t.units[service.unit]}` : t.booking.unweighed} />;
        })}
        {booking.note && (
          <Alert severity="warning" sx={{ whiteSpace: 'pre-line' }}>
            {booking.note}
          </Alert>
        )}
        {booking.status !== 'done' &&
          (number ? (
            <Row icon={<Chat />} title={t.booking.chat[fresh ? 'ask' : open ? 'accepted' : 'refused']} sub={booking.phone} href={waLink(number, bookingText(shop, booking, pickup, sharedTrackLink(booking.track)))} external />
          ) : (
            <Alert severity="warning">
              {booking.phone}: {t.orderForm.phoneNotWa}
            </Alert>
          ))}
        {fresh && open && <Row icon={<Scale />} title={t.booking.weigh} sub={t.booking.weighTip} onClick={weigh} />}
        {known && <Row icon={<Person />} title={t.booking.openCustomer} sub={t.booking.openCustomerTip} href={`#/customers/${known.id}`} />}
        {booking.status !== 'done' && !becoming && <Row icon={<LinkIcon />} title={t.track.title} sub={t.track.requestHint} onClick={() => setDialog('track')} />}
        {!online && open && <Alert severity="info">{t.booking.needsServer}</Alert>}
      </div>
      {rides.length > 0 && (
        <Block title={t.trip.tab}>
          <Stack spacing={1.25}>
            {[...rides].sort((a, b) => Number(b.kind === 'pickup') - Number(a.kind === 'pickup')).map((x) => (
              <TripCard key={x.id} trip={x} bare />
            ))}
          </Stack>
        </Block>
      )}

      {booking.orderId ? (
        <Dock>
          <Tip title={t.booking.openOrderTip}>
            <Button fullWidth variant="contained" size="large" startIcon={<ReceiptLong />} onClick={() => go(`/order/${booking.orderId}`)}>
              {t.sync.openOrder}
            </Button>
          </Tip>
        </Dock>
      ) : (
        open && (
          <Dock
            second={
              <Tip title={t.booking.refuseTip}>
                <Button fullWidth variant="outlined" size="large" startIcon={<Close />} disabled={!online || busy} onClick={() => setDialog('refuse')}>
                  {refuseLabel}
                </Button>
              </Tip>
            }
          >
            {fresh ? (
              <Tip title={t.booking.acceptTip}>
                <Button fullWidth variant="contained" size="large" startIcon={<CheckRounded />} disabled={!online || busy} onClick={() => setDialog('accept')}>
                  {t.booking.accept}
                </Button>
              </Tip>
            ) : (
              <Tip title={t.booking.weighTip}>
                <Button fullWidth variant="contained" size="large" startIcon={<Scale />} onClick={weigh}>
                  {t.booking.weigh}
                </Button>
              </Tip>
            )}
          </Dock>
        )
      )}
      {dialog === 'accept' && <AcceptDialog booking={booking} onClose={() => setDialog(null)} />}
      {dialog === 'track' && (
        <Sheet title={t.track.title} onClose={() => setDialog(null)}>
          <TrackLink booking={booking} />
        </Sheet>
      )}
      <ConfirmDialog open={dialog === 'refuse'} title={(fresh ? t.booking.refuseTitle : t.booking.cancelTitle)(booking.name)} confirmLabel={refuseLabel} stayLabel={fresh ? undefined : t.common.dontCancel} onClose={() => setDialog(null)} onConfirm={() => void refuse()}>
        <Typography sx={{ mb: 2, fontSize: 'inherit' }}>{t.booking.refuseBody}</Typography>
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
  return (
    <Box sx={{ maxWidth: 640, mx: 'auto' }}>
      <WithBooking id={id}>{(booking) => <Detail booking={booking} />}</WithBooking>
    </Box>
  );
}

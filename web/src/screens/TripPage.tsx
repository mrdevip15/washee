import Chat from '@mui/icons-material/Chat';
import EditCalendarOutlined from '@mui/icons-material/EditCalendarOutlined';
import EventBusyOutlined from '@mui/icons-material/EventBusyOutlined';
import MoveToInbox from '@mui/icons-material/MoveToInbox';
import Place from '@mui/icons-material/Place';
import ReceiptLong from '@mui/icons-material/ReceiptLong';
import TwoWheeler from '@mui/icons-material/TwoWheeler';
import Warning from '@mui/icons-material/Warning';
import { Alert, Box, Button } from '@mui/material';
import type { TripView } from '../offline/project';
import { back } from '../lib/router';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { Dock, Empty, Facts, IconAction, PageHead, roundAction, Row, Tip } from '../ui/common';
import { useOrderName } from '../ui/orderName';
import { red } from '../ui/theme';
import { TRIP_ICON, useTrip } from '../ui/TripCard';

function Detail({ trip }: { trip: TripView }) {
  const { boot, f, now } = useSession();
  const t = useT();
  const nameOf = useOrderName();
  const x = useTrip(trip, (to) => (to === 'failed' || to === 'cancelled' || (to === 'done' && trip.kind === 'delivery')) && back('/trips'));
  const courier = boot.people.find((p) => p.id === trip.courierId);
  return (
    <Box sx={{ maxWidth: 560, mx: 'auto' }}>
      <PageHead
        title={`${t.trip.kinds[trip.kind]} · ${trip.name}`}
        sub={x.line}
        onBack={() => back('/trips')}
        actions={
          x.open && (
            <IconAction label={x.online ? t.trip.plan : t.trip.planOffline} disabled={!x.canPlan} onClick={x.plan} sx={roundAction}>
              <EditCalendarOutlined fontSize="small" />
            </IconAction>
          )
        }
      />
      {trip.status === 'on_way' && (
        <div className="ride" aria-hidden>
          <TwoWheeler />
        </div>
      )}
      {trip.check > 0 && (
        <Alert severity="error" sx={{ mb: 1.25 }} action={<Button color="inherit" href="#/sync">{t.sync.review}</Button>}>
          {t.tag.check}
        </Alert>
      )}
      {trip.status === 'failed' && x.lastNote && (
        <Alert severity="error" sx={{ mb: 1.25 }}>
          {x.lastNote}
        </Alert>
      )}
      <Box className="rows">
        <Facts
          rows={[
            { label: t.trip.when, value: f.schedule(trip.day, trip.slot, now) ?? t.schedule.none },
            { label: t.trip.courier, value: courier?.name ?? t.trip.noCourier },
            { label: t.trip.fee, value: trip.fee ? f.money(trip.fee) : t.trip.free },
            ...(x.due > 0 && x.open ? [{ label: t.trip.collect, value: f.money(x.due), color: red }] : []),
          ]}
        />
        <Row icon={<Place />} title={trip.address} sub={trip.pin ? t.trip.pinSaved : t.trip.mapHint} href={x.map} external />
        {x.chat ? <Row icon={<Chat />} title={t.trip.chatCustomer} sub={t.trip.chatHint} href={x.chat} external /> : <Alert severity="warning">{t.orderForm.phoneNotWa}</Alert>}
        {x.order && <Row icon={<ReceiptLong />} title={nameOf(x.order)} sub={t.sync.openOrder} href={`#/order/${x.order.id}`} />}
        {!x.order && x.booking && <Row icon={<MoveToInbox />} title={t.booking.openBooking} sub={t.booking.sources[x.booking.source]} href={`#/bookings/${x.booking.id}`} />}
        {trip.note && (
          <Alert severity="warning" sx={{ whiteSpace: 'pre-line' }}>
            {trip.note}
          </Alert>
        )}
        {x.hold && <Alert severity="info">{x.hold}</Alert>}
        {x.canCancel && (
          <Tip title={t.trip.cancelTip}>
            <Button color="error" startIcon={<EventBusyOutlined />} disabled={x.busy} onClick={x.cancel}>
              {trip.status === 'asked' ? t.trip.refuse : t.trip.cancel}
            </Button>
          </Tip>
        )}
      </Box>
      {x.main && (
        <Dock
          second={
            trip.status === 'on_way' && (
              <Tip title={t.trip.goTip.failed}>
                <Button fullWidth variant="outlined" size="large" startIcon={<Warning />} disabled={x.busy} onClick={x.fail}>
                  {t.trip.go.failed}
                </Button>
              </Tip>
            )
          }
        >
          <Tip title={x.main.tip}>
            <Button fullWidth variant="contained" size="large" startIcon={TRIP_ICON[x.main.to]} loading={x.busy} loadingPosition="start" disabled={x.main.to === 'plan' && !x.canPlan} onClick={x.main.run}>
              {x.main.label}
            </Button>
          </Tip>
        </Dock>
      )}
      {x.dialogs}
    </Box>
  );
}

export function TripPage({ id }: { id: string }) {
  const { trips, loaded } = useSession();
  const t = useT();
  const trip = trips.find((x) => x.id === id);
  if (trip) return <Detail key={trip.id} trip={trip} />;
  if (!loaded) return null;
  return (
    <>
      <PageHead title={t.trip.tab} onBack={() => back('/trips')} />
      <Empty art="kosong-cari" title={t.trip.notFound} />
    </>
  );
}

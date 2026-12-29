import CheckRounded from '@mui/icons-material/CheckRounded';
import EditCalendarOutlined from '@mui/icons-material/EditCalendarOutlined';
import EventAvailableOutlined from '@mui/icons-material/EventAvailableOutlined';
import EventBusyOutlined from '@mui/icons-material/EventBusyOutlined';
import MapOutlined from '@mui/icons-material/MapOutlined';
import ReportProblemOutlined from '@mui/icons-material/ReportProblemOutlined';
import ScaleOutlined from '@mui/icons-material/ScaleOutlined';
import TwoWheelerOutlined from '@mui/icons-material/TwoWheelerOutlined';
import { Alert, Box, Button, Chip, Stack, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import { dayOf } from '../../../shared/days';
import { isOpenTrip, type TripStatus } from '../../../shared/domain';
import { tripText } from '../../../shared/messages';
import { dueOf } from '../../../shared/money';
import { tagText } from '../../../shared/temp-code';
import { failedWith } from '../lib/api';
import { mapLink, sharedTrackLink } from '../lib/links';
import { go } from '../lib/router';
import type { TripView } from '../offline/project';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { useToast } from '../state/toast';
import { ConfirmDialog, IconAction, Tip } from './common';
import { TripDialog } from './TripDialog';
import { ChatButton } from './WhatsAppButton';
import { useStages } from './stages';

/** Mencatat status kurir; tanpa sambungan pun tersimpan dulu di perangkat. */
export function useTripMove() {
  const { save, refresh } = useSession();
  const t = useT();
  const { notify, notifyError } = useToast();
  const [busy, setBusy] = useState(false);
  const move = async (trip: TripView, to: TripStatus, note = '') => {
    setBusy(true);
    try {
      const { queued } = await save({ orderId: trip.id, op: { kind: 'trip', body: { from: trip.status, to, note }, view: { kind: trip.kind, name: trip.name } } });
      notify(queued ? t.sync.savedHere : t.trip.moved[to]);
    } catch (error) {
      notifyError(error);
      if (failedWith(error, 'STALE', 'TRIP_CLOSED', 'ORDER_CLOSED', 'ORDER_NOT_READY')) await refresh().catch(() => {});
    } finally {
      setBusy(false);
    }
  };
  return { move, busy };
}

/** Satu jemputan atau antaran, dengan semua yang dibutuhkan kurir di jalan. */
export function TripCard({ trip, bare }: { trip: TripView; bare?: boolean }) {
  const { boot, branch, bookings, order: findOrder, f, now, online } = useSession();
  const t = useT();
  const stages = useStages();
  const { move, busy } = useTripMove();
  const [dialog, setDialog] = useState<'plan' | 'failed' | 'cancel' | 'done' | null>(null);
  const [reason, setReason] = useState('');
  const { kind, status } = trip;
  const order = trip.orderId ? findOrder(trip.orderId) : undefined;
  const booking = trip.bookingId ? bookings.find((b) => b.id === trip.bookingId) : undefined;
  const due = order ? dueOf(order) : 0;
  const open = isOpenTrip(status);
  const waitsForLaundry = kind === 'delivery' && open && order?.stage !== 'ready';
  const when = f.schedule(trip.day, trip.slot, now);
  const late = open && !!trip.day && trip.day < dayOf(now, branch.timezone);
  const courier = boot.people.find((p) => p.id === trip.courierId);
  const lastNote = trip.events.findLast((e) => e.note)?.note;
  const track = sharedTrackLink(order ? order.track : booking?.track ?? null);
  const step = (to: 'on_way' | 'done') => (
    <Tip title={to === 'done' ? t.trip.goTip.done[kind] : t.trip.goTip.on_way}>
      <Button variant="contained" size="large" startIcon={to === 'done' ? <CheckRounded /> : <TwoWheelerOutlined />} loading={busy} onClick={() => (to === 'done' && due > 0 ? setDialog('done') : void move(trip, to))} sx={{ flex: '1 1 140px', minHeight: 56 }}>
        {t.trip.go[to][kind]}
      </Button>
    </Tip>
  );

  return (
    <Box component="article" sx={{ bgcolor: 'background.paper', border: 1, borderColor: late || trip.check ? 'error.main' : 'divider', borderRadius: 2, p: 1.5 }}>
      <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: 'wrap', alignItems: 'center' }}>
        <Chip size="small" color="primary" label={t.trip.kinds[kind]} />
        <Chip size="small" variant="outlined" color={status === 'failed' ? 'error' : status === 'done' ? 'success' : 'default'} label={t.trip.statuses[status]} />
        {trip.waiting > 0 && <Chip size="small" label={t.tag.waiting} />}
        {trip.check > 0 && <Chip size="small" color="error" label={t.tag.check} />}
        {open && (
          <Box sx={{ ml: 'auto' }}>
            <IconAction label={online ? t.trip.plan : t.trip.planOffline} disabled={!online || trip.waiting > 0} onClick={() => setDialog('plan')}>
              <EditCalendarOutlined />
            </IconAction>
          </Box>
        )}
      </Stack>
      <Typography sx={{ fontWeight: 800, color: late ? 'error.main' : 'text.primary' }}>{when ?? t.schedule.none}</Typography>
      {!bare && (
        <Typography sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>
          {trip.name}
          {order && (
            <>
              {' · '}
              <a className="text-link" href={`#/order/${order.id}`}>{t.order.title(tagText(order))}</a>
            </>
          )}
        </Typography>
      )}
      <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
        {trip.address}
      </Typography>
      {trip.pin && (
        <Typography variant="body2" color="text.secondary">
          {t.trip.pinSaved}
        </Typography>
      )}
      <Typography variant="body2" color="text.secondary">
        {[courier ? t.trip.by(courier.name) : t.trip.noCourier, trip.fee ? t.trip.feeOf(f.money(trip.fee)) : t.trip.free].join(' · ')}
      </Typography>
      {trip.note && (
        <Typography variant="body2" sx={{ whiteSpace: 'pre-line', mt: 0.5 }}>
          {trip.note}
        </Typography>
      )}
      {status === 'failed' && lastNote && <Alert severity="warning" sx={{ mt: 1 }}>{lastNote}</Alert>}
      {waitsForLaundry && open && <Alert severity="info" sx={{ mt: 1 }}>{order ? t.trip.notReady(stages.names[order.stage]) : t.trip.notWeighed}</Alert>}
      {kind === 'delivery' && open && order && due > 0 && (
        <Alert severity="warning" sx={{ mt: 1 }}>
          {t.trip.collect} <b>{f.money(due)}</b>
        </Alert>
      )}
      {open && (
        <>
          <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', mt: 1.5 }}>
            <ChatButton phone={trip.phone} text={tripText({ shopName: boot.shop.name, demo: boot.shop.demo, lang: boot.shop.noteLang, branch }, trip, track)} label={t.trip.chat} tip={t.trip.chatTip} sx={{ flex: '1 1 130px' }} />
            <Tip title={trip.pin ? t.trip.mapPinTip : t.trip.mapTip}>
              <Button variant="outlined" startIcon={<MapOutlined />} href={mapLink(trip.address, trip.pin)} target="_blank" rel="noopener noreferrer" sx={{ flex: '1 1 130px' }}>
                {trip.pin ? t.trip.mapPin : t.trip.map}
              </Button>
            </Tip>
          </Stack>
          <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', mt: 1 }}>
            {status === 'asked' && (
              <Tip title={t.trip.approveTip}>
                <Button variant="contained" size="large" startIcon={<EventAvailableOutlined />} disabled={!online} onClick={() => setDialog('plan')} sx={{ flex: '1 1 140px', minHeight: 56 }}>
                  {t.trip.approve}
                </Button>
              </Tip>
            )}
            {(status === 'planned' || status === 'failed') && !waitsForLaundry && step('on_way')}
            {status === 'on_way' && step('done')}
            {status === 'on_way' && (
              <Tip title={t.trip.goTip.failed}>
                <Button variant="outlined" color="error" size="large" startIcon={<ReportProblemOutlined />} disabled={busy} onClick={() => setDialog('failed')} sx={{ flex: '1 1 100px', minHeight: 56 }}>
                  {t.trip.go.failed}
                </Button>
              </Tip>
            )}
          </Stack>
          {kind === 'pickup' && booking && status === 'on_way' && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              {t.trip.weighLater}
            </Typography>
          )}
          {kind === 'delivery' && status !== 'on_way' && (
            <Tip title={t.trip.cancelTip}>
              <Button color="error" startIcon={<EventBusyOutlined />} disabled={busy} onClick={() => setDialog('cancel')} sx={{ mt: 0.5 }}>
                {status === 'asked' ? t.trip.refuse : t.trip.cancel}
              </Button>
            </Tip>
          )}
        </>
      )}
      {kind === 'pickup' && status === 'done' && booking && booking.status !== 'done' && (
        <Tip title={t.booking.weighTip}>
          <Button variant="contained" size="large" fullWidth startIcon={<ScaleOutlined />} onClick={() => go(`/new/booking/${booking.id}`)} sx={{ mt: 1.5, minHeight: 56 }}>
            {t.booking.weigh}
          </Button>
        </Tip>
      )}

      {dialog === 'plan' && <TripDialog trip={trip} onClose={() => setDialog(null)} />}
      <ConfirmDialog open={dialog === 'failed'} title={t.trip.failedTitle(trip.name)} confirmLabel={t.trip.go.failed} blocked={!reason.trim()} onClose={() => setDialog(null)} onConfirm={() => void move(trip, 'failed', reason.trim())}>
        <Typography sx={{ mb: 2 }}>{t.trip.failedBody}</Typography>
        <TextField label={t.trip.failedReason} value={reason} onChange={(e) => setReason(e.target.value)} fullWidth slotProps={{ htmlInput: { maxLength: 200 } }} />
      </ConfirmDialog>
      <ConfirmDialog open={dialog === 'cancel'} title={t.trip.cancelTitle(trip.name)} confirmLabel={status === 'asked' ? t.trip.refuse : t.trip.cancel} stayLabel={status === 'asked' ? undefined : t.common.dontCancel} onClose={() => setDialog(null)} onConfirm={() => void move(trip, 'cancelled')}>
        {t.trip.cancelBody}
      </ConfirmDialog>
      <ConfirmDialog open={dialog === 'done'} danger={false} title={t.trip.owedTitle} confirmLabel={t.trip.go.done.delivery} onClose={() => setDialog(null)} onConfirm={() => void move(trip, 'done')}>
        {t.trip.owedBody(f.money(due))}
      </ConfirmDialog>
    </Box>
  );
}

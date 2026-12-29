import Chat from '@mui/icons-material/Chat';
import CheckCircle from '@mui/icons-material/CheckCircle';
import ChevronRight from '@mui/icons-material/ChevronRight';
import EventAvailable from '@mui/icons-material/EventAvailable';
import LocalShipping from '@mui/icons-material/LocalShipping';
import Map from '@mui/icons-material/Map';
import MoveToInbox from '@mui/icons-material/MoveToInbox';
import Scale from '@mui/icons-material/Scale';
import Send from '@mui/icons-material/Send';
import TwoWheeler from '@mui/icons-material/TwoWheeler';
import Warning from '@mui/icons-material/Warning';
import { Alert, Button, Stack, TextField, Typography } from '@mui/material';
import { useState, type ReactNode } from 'react';
import { howLong } from '../../../shared/card';
import { dayOf, UTC_OFFSET } from '../../../shared/days';
import { isOpenTrip, type Timezone, type TripStatus } from '../../../shared/domain';
import { tripText } from '../../../shared/messages';
import { dueOf } from '../../../shared/money';
import { waLink, waNumber } from '../../../shared/phone';
import type { Slot } from '../../../shared/slots';
import { failedWith } from '../lib/api';
import { newId } from '../lib/id';
import { mapLink, sharedTrackLink } from '../lib/links';
import { go } from '../lib/router';
import type { TripView } from '../offline/project';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { useToast } from '../state/toast';
import { Chips } from './Chips';
import { ConfirmDialog, Sheet, Tip } from './common';
import { useMoneySave } from './PayDialog';
import { useStages } from './stages';
import { TripDialog } from './TripDialog';

/** Mencatat status kurir; tanpa sambungan pun tersimpan dulu di perangkat. */
function useTripMove() {
  const { save, refresh } = useSession();
  const t = useT();
  const { notify, notifyError } = useToast();
  const [busy, setBusy] = useState(false);
  const move = async (trip: TripView, to: TripStatus, note = ''): Promise<boolean> => {
    setBusy(true);
    try {
      const { queued } = await save({ orderId: trip.id, op: { kind: 'trip', body: { from: trip.status, to, note }, view: { kind: trip.kind, name: trip.name } } });
      notify(queued ? t.sync.savedHere : t.trip.moved[to]);
      return true;
    } catch (error) {
      notifyError(error);
      if (failedWith(error, 'STALE', 'TRIP_CLOSED', 'ORDER_CLOSED', 'ORDER_NOT_READY')) await refresh().catch(() => {});
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { move, busy };
}

/** Jam mulainya jadwal ini. */
const slotStart = (day: string, slot: Slot, timezone: Timezone) => Date.parse(`${day}T${slot.slice(0, 2)}:00:00Z`) - UTC_OFFSET[timezone] * 3_600_000;

const REASONS = ['empty', 'address', 'cancelled', 'other'] as const;

function FailedSheet({ busy, onSave, onClose }: { busy: boolean; onSave: (note: string) => void; onClose: () => void }) {
  const t = useT();
  const [reason, setReason] = useState<(typeof REASONS)[number]>('empty');
  const [note, setNote] = useState('');
  const missing = reason === 'other' && !note.trim();
  const [tried, setTried] = useState(false);
  const save = () => {
    setTried(true);
    if (!missing) onSave([reason === 'other' ? '' : t.trip.reasons[reason], note.trim()].filter(Boolean).join('. '));
  };
  return (
    <Sheet
      form
      title={t.trip.failedTitle}
      onClose={onClose}
      footer={
        <Tip title={t.trip.goTip.failed}>
          <Button fullWidth variant="contained" color="error" size="large" startIcon={<Send />} loading={busy} loadingPosition="start" onClick={save}>
            {t.trip.failedSave}
          </Button>
        </Tip>
      }
    >
      <Stack spacing={1.5}>
        <Chips label={t.trip.failedTitle} options={REASONS.map((r) => ({ value: r, label: t.trip.reasons[r] }))} value={reason} onChange={setReason} />
        <TextField label={t.trip.failedNote} value={note} onChange={(e) => setNote(e.target.value)} error={tried && missing} helperText={tried && missing ? t.trip.failedNoteNeeded : undefined} fullWidth slotProps={{ htmlInput: { maxLength: 160 } }} />
      </Stack>
    </Sheet>
  );
}

export interface TripAction {
  label: string;
  tip: string;
  to: TripStatus | 'plan' | 'weigh';
  run: () => void;
}

export const TRIP_ICON: Record<TripAction['to'], ReactNode> = { plan: <EventAvailable />, weigh: <Scale />, on_way: <TwoWheeler />, done: <CheckCircle />, asked: <EventAvailable />, planned: <EventAvailable />, failed: <Warning />, cancelled: <Warning /> };

/** Keadaan satu perjalanan dan apa yang bisa dilakukan sekarang; dipakai kartu dan halamannya. */
export function useTrip(trip: TripView, onMoved?: (to: TripStatus) => void) {
  const { boot, branch, bookings, order: findOrder, f, now, online } = useSession();
  const t = useT();
  const stages = useStages();
  const { move, busy } = useTripMove();
  const [dialog, setDialog] = useState<'plan' | 'failed' | 'cancel' | 'owed' | null>(null);
  const close = () => setDialog(null);
  const money = useMoneySave(close);
  const { kind, status } = trip;
  const order = trip.orderId ? findOrder(trip.orderId) : undefined;
  const booking = trip.bookingId ? bookings.find((b) => b.id === trip.bookingId) : undefined;
  const due = kind === 'delivery' && order ? dueOf(order) : 0;
  const open = isOpenTrip(status);
  const today = dayOf(now, branch.timezone);
  const waits = kind === 'delivery' && open && order?.stage !== 'ready' && status !== 'on_way';
  const late = open && !!trip.day && trip.day < today;
  const send = (to: TripStatus, note?: string) => void move(trip, to, note).then((ok) => ok && onMoved?.(to));

  const starts = trip.day && trip.slot ? slotStart(trip.day, trip.slot, branch.timezone) - now.getTime() : 0;
  const lastNote = trip.events.findLast((e) => e.note)?.note;
  const when = trip.day === today && trip.slot ? f.slot(trip.slot) : (f.schedule(trip.day, trip.slot, now) ?? t.schedule.none);
  const line =
    status === 'on_way'
      ? t.trip.onWaySince(f.brief(trip.statusAt, now))
      : status === 'failed'
        ? [t.trip.statuses.failed, lastNote].filter(Boolean).join(' · ')
        : !open
          ? `${t.trip.statuses[status]} ${f.brief(trip.statusAt, now)}`
          : [when, trip.day === today && starts > 0 && t.trip.left(howLong(starts, t)), due > 0 && t.trip.collectShort(f.money(due))].filter(Boolean).join(' · ');

  const weigh = kind === 'pickup' && status === 'done' && booking && booking.status !== 'done' ? booking.id : null;
  const main: TripAction | null = weigh
    ? { label: t.booking.weigh, tip: t.booking.weighTip, to: 'weigh', run: () => go(`/new/booking/${weigh}`) }
    : status === 'asked'
      ? { label: t.trip.approve, tip: t.trip.approveTip, to: 'plan', run: () => setDialog('plan') }
      : status === 'on_way'
        ? { label: t.trip.go.done[kind], tip: t.trip.goTip.done[kind], to: 'done', run: () => (due > 0 ? setDialog('owed') : send('done')) }
        : open && !waits
          ? { label: t.trip.go.on_way[kind], tip: t.trip.goTip.on_way, to: 'on_way', run: () => send('on_way') }
          : null;

  const track = sharedTrackLink(order ? order.track : (booking?.track ?? null));
  const number = waNumber(trip.phone);
  const dialogs: ReactNode = (
    <>
      {dialog === 'plan' && <TripDialog trip={trip} onClose={close} />}
      {dialog === 'failed' && (
        <FailedSheet
          busy={busy}
          onClose={close}
          onSave={(note) => {
            send('failed', note);
            close();
          }}
        />
      )}
      <ConfirmDialog open={dialog === 'cancel'} title={t.trip.cancelTitle(trip.name)} confirmLabel={status === 'asked' ? t.trip.refuse : t.trip.cancel} stayLabel={status === 'asked' ? undefined : t.common.dontCancel} onClose={close} onConfirm={() => send('cancelled')}>
        {t.trip.cancelBody}
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog === 'owed'}
        danger={false}
        title={t.trip.owedTitle}
        confirmLabel={t.trip.owedCash}
        stayLabel={t.trip.owedLeave}
        onClose={close}
        onStay={() => send('done')}
        onConfirm={() => {
          if (!order) return;
          // Uangnya dicatat dulu; kalau ditolak, cuciannya belum ditandai diserahkan.
          void money.run({ orderId: order.id, id: newId(), op: { kind: 'pay', body: { method: 'cash', customerId: order.customerId, amount: due } } }, t.pay.recorded(f.money(due))).then((ok) => ok && send('done'));
        }}
      >
        {t.trip.owedBody(f.money(due))}
      </ConfirmDialog>
    </>
  );

  return {
    order,
    booking,
    due,
    open,
    late,
    line,
    lastNote,
    main,
    busy: busy || money.busy,
    /** Kenapa belum bisa berangkat. */
    hold: waits ? (order ? t.trip.notReady(stages.names[order.stage]) : t.trip.notWeighed) : null,
    canPlan: open && online && trip.waiting === 0,
    canCancel: open && kind === 'delivery' && status !== 'on_way',
    plan: () => setDialog('plan'),
    fail: () => setDialog('failed'),
    cancel: () => setDialog('cancel'),
    map: mapLink(trip.address, trip.pin),
    chat: number && waLink(number, tripText({ shopName: boot.shop.name, demo: boot.shop.demo, lang: boot.shop.noteLang, branch }, trip, track)),
    online,
    dialogs,
  };
}

/** Satu jemputan atau antaran. `bare` = di halaman pesanan atau permintaannya sendiri, jadi namanya tidak diulang. */
export function TripCard({ trip, bare }: { trip: TripView; bare?: boolean }) {
  const t = useT();
  const x = useTrip(trip, (to) => to === 'on_way' && !bare && go(`/trips/${trip.id}`));
  const tint = x.late || trip.check > 0 || trip.status === 'failed' ? 'row-icon tint-red' : trip.status === 'done' ? 'row-icon tint-green' : 'row-icon';
  return (
    <article className="trip">
      <a className="trip-head" href={`#/trips/${trip.id}`}>
        <span className={tint}>{trip.kind === 'pickup' ? <MoveToInbox /> : <LocalShipping />}</span>
        <span className="row-text">
          <span className="row-title">
            {t.trip.kinds[trip.kind]} · {bare ? t.trip.statuses[trip.status] : trip.name}
          </span>
          <span className={x.late || trip.status === 'failed' ? 'row-sub due-late' : 'row-sub'}>{x.line}</span>
        </span>
        {trip.waiting > 0 && <span className="pill">{t.tag.waiting}</span>}
        {trip.check > 0 && <span className="pill pill-late">{t.tag.check}</span>}
        <ChevronRight />
      </a>
      <Typography sx={{ fontSize: '0.8438rem', overflowWrap: 'anywhere' }}>{trip.address}</Typography>
      {trip.note && (
        <Typography color="textSecondary" sx={{ fontSize: '0.8125rem', whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>
          {trip.note}
        </Typography>
      )}
      {x.hold && <Alert severity="info">{x.hold}</Alert>}
      {(x.open || x.main) && (
        <div className="trip-actions">
          {x.open && (
            <Tip title={trip.pin ? t.trip.mapPinTip : t.trip.mapTip}>
              <Button variant="outlined" startIcon={<Map />} href={x.map} target="_blank" rel="noopener noreferrer">
                {t.trip.map}
              </Button>
            </Tip>
          )}
          {x.open && x.chat && (
            <Tip title={t.trip.chatTip}>
              <Button variant="outlined" startIcon={<Chat />} href={x.chat} target="_blank" rel="noopener noreferrer">
                {t.trip.chat}
              </Button>
            </Tip>
          )}
          {x.main && (
            <Tip title={x.main.tip}>
              <Button variant="contained" startIcon={TRIP_ICON[x.main.to]} loading={x.busy} loadingPosition="start" disabled={x.main.to === 'plan' && !x.canPlan} onClick={x.main.run}>
                {x.main.label}
              </Button>
            </Tip>
          )}
        </div>
      )}
      {x.dialogs}
    </article>
  );
}

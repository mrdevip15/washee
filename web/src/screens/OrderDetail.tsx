import BlockIcon from '@mui/icons-material/Block';
import CurrencyExchange from '@mui/icons-material/CurrencyExchange';
import Edit from '@mui/icons-material/Edit';
import History from '@mui/icons-material/History';
import Link from '@mui/icons-material/Link';
import LocalShipping from '@mui/icons-material/LocalShipping';
import Payments from '@mui/icons-material/Payments';
import PhotoCamera from '@mui/icons-material/PhotoCamera';
import ReceiptLong from '@mui/icons-material/ReceiptLong';
import ReportOutlined from '@mui/icons-material/ReportOutlined';
import Send from '@mui/icons-material/Send';
import ShoppingBag from '@mui/icons-material/ShoppingBag';
import Undo from '@mui/icons-material/Undo';
import WhatsApp from '@mui/icons-material/WhatsApp';
import { Alert, Box, Button, Stack, TextField, Typography, useMediaQuery } from '@mui/material';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cardTime } from '../../../shared/card';
import { calendarDays } from '../../../shared/days';
import { countPieces, isOpenTrip } from '../../../shared/domain';
import { dueOf, owedBackOf } from '../../../shared/money';
import { contentsRows, lastContact } from '../../../shared/nota';
import { tagText, tempCode } from '../../../shared/temp-code';
import { failedWith } from '../lib/api';
import { back as goBack, go } from '../lib/router';
import { tab } from '../lib/storage';
import type { OrderView } from '../offline/project';
import { useSession } from '../state/app';
import { useLanguage } from '../state/language';
import { useToast } from '../state/toast';
import { AdvanceButton, useAdvance, useMove } from '../ui/AdvanceButton';
import { workText } from '../ui/ClaimTag';
import { ConfirmDialog, Dock, Facts, IconAction, PageHead, roundAction, Row, Sheet, Tip } from '../ui/common';
import { useDisplay } from '../ui/display';
import { eventText, traceText } from '../ui/events';
import { orderFacts } from '../ui/orderFacts';
import { useOrderName } from '../ui/orderName';
import { PayDialog } from '../ui/PayDialog';
import { OrderPhotos } from '../ui/Photos';
import { useStages } from '../ui/stages';
import { Steps } from '../ui/Steps';
import { TrackLink } from '../ui/TrackLink';
import { TripCard } from '../ui/TripCard';
import { TripDialog } from '../ui/TripDialog';
import { MessageDialog, NotaDialog, RefundDialog } from './OrderDialogs';
import { OrderSaved } from './OrderSaved';

type Open = 'pay' | 'refund' | 'nota' | 'message' | 'cancel' | 'trip' | 'track' | 'photos' | 'history' | null;

const card = { bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderRadius: 2, p: 2 } as const;
function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box sx={card}>
      <Typography variant="h2" sx={{ mb: 1 }}>
        {title}
      </Typography>
      {children}
    </Box>
  );
}

export function OrderDetail({ order }: { order: OrderView }) {
  // Tepat setelah disimpan yang dibuka layar "tersimpan"; sekali saja, supaya membukanya lagi langsung ke rinciannya.
  const [saved, setSaved] = useState(() => tab.get('fresh') === order.id);
  useEffect(() => {
    if (saved) tab.set('fresh', null);
  }, [saved]);
  return saved && !order.cancelledAt ? <OrderSaved order={order} onOpen={() => setSaved(false)} /> : <Detail order={order} />;
}

function Detail({ order }: { order: OrderView }) {
  const { customer: findCustomer, branch, trips, f, now, ops, online, save, refresh } = useSession();
  const { t, lang } = useLanguage();
  const { tags } = useDisplay();
  const wide = useMediaQuery('(min-width:900px)');
  const stages = useStages();
  const nameOf = useOrderName();
  const { notify, notifyError } = useToast();
  const { move, busy } = useMove();
  const { advance, dialog: advancing } = useAdvance(order);
  const [open, setOpen] = useState<Open>(null);
  const [reason, setReason] = useState('');
  const close = () => setOpen(null);

  // Cap hanya beranimasi saat tahap baru saja berubah.
  const previous = useRef(order.stage);
  const [justMoved, setJustMoved] = useState(false);
  useEffect(() => {
    if (previous.current !== order.stage) setJustMoved(true);
    previous.current = order.stage;
  }, [order.stage]);

  const customer = findCustomer(order.customerId);
  const active = !order.cancelledAt;
  const picked = order.stage === 'picked_up';
  const ready = order.stage === 'ready';
  const due = dueOf(order);
  const back = owedBackOf(order);
  const time = cardTime(order, t, f, now, branch.timezone);
  const index = stages.list.indexOf(stages.shown(order.stage));
  const previousStage = stages.previous(order.stage);
  const contacted = ready ? lastContact(order) : undefined;
  const lastNote = order.events.findLast((e) => e.kind === 'contacted' && e.data.about === 'nota');
  const pieces = countPieces(order.contents);
  const work = workText(order, t, f, lang);
  const rides = trips.filter((x) => x.orderId === order.id && (x.status !== 'cancelled' || x.waiting + x.check > 0));
  const canDeliver = active && !picked && order.tagNo !== null && !rides.some((x) => x.kind === 'delivery' && isOpenTrip(x.status));
  const editWaits = ops.some((op) => op.orderId === order.id && op.state === 'check' && (op.kind === 'update' || op.kind === 'create'));
  // Tag kertasnya ditulisi kode sementara, jadi kodenya tetap disebut setelah nomor resminya keluar.
  const bornOffline = tags && order.tagNo !== null && order.events.some((e) => e.kind === 'created' && e.recordedAt);
  // Satu tombol utama: siap berarti kabari dulu, sesudahnya baru diserahkan.
  const callFirst = active && ready && !contacted;

  const stageAt = (stage: OrderView['stage']) => {
    if (stage === 'received') return order.receivedAt;
    if (stage === stages.shown(order.stage)) return order.stageAt;
    return order.events.findLast((e) => e.kind === 'stage_changed' && e.data.to === stage)?.at;
  };
  const steps = stages.list.map((stage, i) => {
    const at = i <= index ? stageAt(stage) : undefined;
    return { stage, name: !stages.detail && stage === 'received' ? t.flow.stageIn : t.order.steps[stage], time: at && f.brief(at, now) };
  });

  const state =
    picked && active
      ? { tone: 'pill', text: due === 0 ? t.order.pickedPaid(time.line) : time.line }
      : ready
        ? { tone: 'pill pill-ready', text: t.order.readySince(f.brief(order.stageAt, now)) }
        : time.tone === 'late'
          ? { tone: 'pill pill-late', text: t.order.lateTarget(time.line, f.brief(order.dueAt, now)) }
          : { tone: time.tone === 'today' ? 'pill pill-today' : 'pill', text: t.order.dueWhen(f.mid(f.when(order.dueAt, now))) };

  const facts = orderFacts(order, t, f, lang);

  const events = [...order.events].reverse();
  const eventRow = (e: (typeof events)[number]) => (
    <Box key={e.id} sx={{ mb: 1.25 }}>
      <Typography variant="body2" sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>
        {eventText(e, t, f, stages.detail ? undefined : { ...t.stages, received: t.flow.stageIn })}
      </Typography>
      <Typography variant="caption" color="textSecondary">
        {traceText(e, t, f, now)}
      </Typography>
    </Box>
  );
  const history = (
    <>
      {events.slice(0, 2).map(eventRow)}
      {events.length > 2 && (
        <details className="more">
          <summary>{t.flow.older(events.length - 2)}</summary>
          {events.slice(2).map(eventRow)}
        </details>
      )}
    </>
  );

  const cancel = async () => {
    try {
      const { queued } = await save({ orderId: order.id, op: { kind: 'cancel', body: { reason: reason.trim() } } });
      if (queued) notify(t.sync.savedHere);
    } catch (error) {
      notifyError(error);
      if (failedWith(error, 'ORDER_CLOSED')) await refresh().catch(() => {});
    }
  };

  const main = !active ? (
    back > 0 && (
      <Dock>
        <Tip title={t.refund.tip}>
          <Button fullWidth variant="contained" color="error" size="large" startIcon={<CurrencyExchange />} onClick={() => setOpen('refund')}>
            {t.refund.action(f.money(back))}
          </Button>
        </Tip>
      </Dock>
    )
  ) : callFirst ? (
    <Dock note={<span style={{ margin: '0 auto' }}>{t.contact.never(calendarDays(new Date(order.stageAt), now, branch.timezone))}</span>}>
      <Tip title={t.contact.tip}>
        <Button fullWidth variant="contained" color="success" size="large" startIcon={<WhatsApp />} onClick={() => setOpen('message')}>
          {t.contact.byWhatsApp}
        </Button>
      </Tip>
    </Dock>
  ) : picked ? (
    due > 0 && (
      <Dock note={<span style={{ margin: '0 auto' }}>{t.flow.unpaid}</span>}>
        <Tip title={t.order.payTip}>
          <Button fullWidth variant="contained" size="large" startIcon={<Payments />} onClick={() => setOpen('pay')}>
            {t.order.pay(f.money(due))}
          </Button>
        </Tip>
      </Dock>
    )
  ) : (
    <Dock>
      <AdvanceButton order={order} variant="contained" size="large" fullWidth />
    </Dock>
  );

  return (
    <Box sx={{ maxWidth: 1080, mx: 'auto' }}>
      <PageHead
        title={nameOf(order)}
        sub={tags ? [customer?.name, customer?.phone, ...(order.speed === 'express' ? [t.speeds.express] : [])].filter(Boolean).join(' · ') : t.order.receivedAt(f.brief(order.receivedAt, now), work)}
        href={customer && `#/customers/${customer.id}`}
        onBack={() => goBack('/')}
        actions={
          active &&
          !picked && (
            <IconAction label={t.order.edit} onClick={() => go(editWaits ? '/sync' : `/edit/${order.id}`)} sx={roundAction}>
              <Edit fontSize="small" />
            </IconAction>
          )
        }
      />

      <Box sx={{ display: 'grid', gridTemplateColumns: wide ? 'minmax(0, 6fr) minmax(0, 5fr)' : 'minmax(0, 1fr)', columnGap: 3, alignItems: 'start' }}>
        <Box sx={{ minWidth: 0 }}>
          {active ? (
            <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1.5, minHeight: 32, mb: 1.5 }}>
              <span className={state.tone}>{state.text}</span>
              {(ready || picked) && <span className={justMoved ? 'stamp stamp-in' : 'stamp'}>{ready ? t.order.stampReady : t.order.stampPickedUp}</span>}
            </Stack>
          ) : (
            <Alert severity="error" sx={{ mb: 2 }}>
              {t.order.cancelledAt(f.mid(f.when(order.cancelledAt!, now)))}
              {order.cancelReason ? `: ${order.cancelReason}` : ''}
            </Alert>
          )}
          {order.check > 0 && (
            <Alert severity="error" icon={<ReportOutlined />} sx={{ mb: 2 }} action={<Button color="inherit" onClick={() => go('/sync')}>{t.sync.review}</Button>}>
              {t.sync.orderCheck(order.check)}
            </Alert>
          )}
          {tags && order.tagNo === null && order.check === 0 && (
            <Alert severity="info" sx={{ mb: 2 }}>
              {t.sync.tempTag(tagText(order))}
            </Alert>
          )}
          {bornOffline && (
            <Typography variant="body2" sx={{ mb: 1.5 }}>
              {t.sync.tempWas(tempCode(order.id))}
            </Typography>
          )}

          <Steps steps={steps} now={index} label={t.order.stageList} />

          <Box sx={{ mt: 2 }}>
            <Facts rows={facts} />
          </Box>
          {order.note && (
            <Alert severity="warning" sx={{ mt: 1.25, whiteSpace: 'pre-line' }}>
              {order.note}
            </Alert>
          )}
          {pieces > 0 && (
            <Box sx={{ mt: 1.25 }}>
              <Facts rows={[{ label: t.order.contents, value: t.pieces(pieces), strong: true }, ...contentsRows(order.contents, lang).map((c) => ({ label: c.label, value: c.qty }))]} />
            </Box>
          )}

          <Box className="rows" sx={{ mt: 1.25 }}>
            {active && due > 0 && !picked && <Row icon={<Payments />} title={t.order.pay(f.money(due))} sub={t.order.payTip} onClick={() => setOpen('pay')} />}
            {callFirst && <Row icon={<ShoppingBag />} title={t.order.mark.picked_up} sub={t.order.taken} onClick={advance} />}
            {active && ready && contacted && <Row icon={<WhatsApp />} tint="green" title={t.contact.remind} sub={t.contact.last(f.brief(contacted.at, now))} onClick={() => setOpen('message')} />}
            {active && picked && <Row icon={<ReceiptLong />} title={t.order.note} sub={t.order.noteAgain} onClick={() => setOpen('nota')} />}
            {active && !picked && <Row icon={<Send />} title={t.order.sendNote} sub={lastNote ? t.order.noteSent(f.brief(lastNote.at, now)) : t.order.noteUnsent} onClick={() => setOpen('nota')} />}
            {!wide && (
              <>
                {canDeliver && <Row icon={<LocalShipping />} title={t.order.deliver} sub={online ? t.order.deliverHint : t.trip.planOffline} onClick={online ? () => setOpen('trip') : undefined} />}
                <Row icon={<Link />} title={t.track.title} sub={t.order.trackHint} onClick={() => setOpen('track')} />
                {!tags && <Row icon={<PhotoCamera />} title={t.photos.title} sub={t.order.photosHint} onClick={() => setOpen('photos')} />}
                <Row icon={<History />} title={tags ? t.order.historyPhotos : t.order.history} sub={t.order.notes(events.length)} onClick={() => setOpen('history')} />
              </>
            )}
          </Box>
        </Box>

        <Stack spacing={1.5} sx={{ minWidth: 0, mt: wide ? 0 : 1.25 }}>
          {rides.map((x) => (
            <TripCard key={x.id} trip={x} bare />
          ))}
          {wide && (
            <>
              {canDeliver && <Row icon={<LocalShipping />} title={t.order.deliver} sub={online ? t.order.deliverHint : t.trip.planOffline} onClick={online ? () => setOpen('trip') : undefined} />}
              <Card title={t.track.title}>
                <TrackLink order={order} customer={customer} />
              </Card>
              <Card title={t.photos.title}>
                <OrderPhotos order={order} />
              </Card>
              <Card title={t.order.history}>{history}</Card>
            </>
          )}
          <Stack>
            {active && previousStage && (
              <Tip title={t.order.backTo(stages.names[previousStage])}>
                <Button startIcon={<Undo />} disabled={busy} onClick={() => void move(order, previousStage)}>
                  {t.order.backTo(stages.names[previousStage])}
                </Button>
              </Tip>
            )}
            {order.paid > 0 && (active || back === 0) && (
              <Tip title={t.refund.tip}>
                <Button color={back > 0 ? 'error' : 'primary'} startIcon={<CurrencyExchange />} onClick={() => setOpen('refund')}>
                  {back > 0 ? t.refund.action(f.money(back)) : t.refund.open}
                </Button>
              </Tip>
            )}
            {active && !picked && (
              <Tip title={t.order.cancelTip}>
                <Button color="error" startIcon={<BlockIcon />} onClick={() => setOpen('cancel')}>
                  {t.order.cancel}
                </Button>
              </Tip>
            )}
          </Stack>
        </Stack>
      </Box>
      {main}

      {advancing}
      {open === 'pay' && <PayDialog order={order} balance={customer?.balance ?? 0} onClose={close} />}
      {open === 'refund' && <RefundDialog order={order} onClose={close} />}
      {open === 'message' && customer && <MessageDialog order={order} customer={customer} onClose={close} />}
      {open === 'nota' && customer && <NotaDialog order={order} customer={customer} onClose={close} />}
      {open === 'trip' && <TripDialog order={order} address={customer?.address} onClose={close} />}
      {open === 'track' && !wide && (
        <Sheet title={t.track.title} onClose={close}>
          <TrackLink order={order} customer={customer} />
        </Sheet>
      )}
      {(open === 'photos' || open === 'history') && !wide && (
        <Sheet title={open === 'photos' ? t.photos.title : tags ? t.order.historyPhotos : t.order.history} onClose={close}>
          {(open === 'photos' || tags) && <OrderPhotos order={order} />}
          {open === 'history' && <Box sx={{ mt: tags ? 2.5 : 0 }}>{history}</Box>}
        </Sheet>
      )}
      <ConfirmDialog open={open === 'cancel'} title={t.order.cancelTitle(nameOf(order))} confirmLabel={t.order.cancel} stayLabel={t.common.dontCancel} onClose={close} onConfirm={() => void cancel()}>
        <Typography sx={{ mb: 2, fontSize: 'inherit' }}>
          {t.order.cancelBody}
          {order.paid > order.paidByBalance && ` ${t.order.cancelRefund(f.money(order.paid - order.paidByBalance))}`}
          {(order.paidByBalance > 0 || order.cover.length > 0 || order.promoCode) && ` ${t.order.cancelReturns}`}
        </Typography>
        <TextField label={t.order.cancelReason} value={reason} onChange={(e) => setReason(e.target.value)} fullWidth slotProps={{ htmlInput: { maxLength: 200 } }} />
      </ConfirmDialog>
    </Box>
  );
}

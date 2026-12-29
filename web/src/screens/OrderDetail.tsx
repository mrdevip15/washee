import ArrowBack from '@mui/icons-material/ArrowBack';
import { tab } from '../lib/storage';
import BlockIcon from '@mui/icons-material/Block';
import Check from '@mui/icons-material/Check';
import CurrencyExchange from '@mui/icons-material/CurrencyExchange';
import EditOutlined from '@mui/icons-material/EditOutlined';
import LocalShippingOutlined from '@mui/icons-material/LocalShippingOutlined';
import PaymentsOutlined from '@mui/icons-material/PaymentsOutlined';
import ReceiptLongOutlined from '@mui/icons-material/ReceiptLongOutlined';
import ReportOutlined from '@mui/icons-material/ReportOutlined';
import Undo from '@mui/icons-material/Undo';
import WhatsApp from '@mui/icons-material/WhatsApp';
import { Alert, Box, Button, Stack, TextField, Typography } from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import { calendarDays } from '../../../shared/days';
import { countPieces, isOpenTrip } from '../../../shared/domain';
import { localName } from '../../../shared/i18n';
import { dueOf, owedBackOf } from '../../../shared/money';
import { contentsRows, isLate, lastContact } from '../../../shared/nota';
import { tagText, tempCode } from '../../../shared/temp-code';
import { failedWith } from '../lib/api';
import type { OrderView } from '../offline/project';
import { go } from '../lib/router';
import { useSession } from '../state/app';
import { useLanguage } from '../state/language';
import { useToast } from '../state/toast';
import { AdvanceButton, useMove } from '../ui/AdvanceButton';
import { QrisCode } from '../ui/QrisCode';
import { TagStub } from '../ui/TagStub';
import { ChargeRows } from '../ui/ChargeRows';
import { ConfirmDialog, IconAction, Tip } from '../ui/common';
import { eventText, traceText } from '../ui/events';
import { OrderPhotos } from '../ui/Photos';
import { TrackLink } from '../ui/TrackLink';
import { TripCard } from '../ui/TripCard';
import { TripDialog } from '../ui/TripDialog';
import { MessageDialog, NotaDialog, PayDialog, RefundDialog } from './OrderDialogs';
import { useStages } from '../ui/stages';

const card = { bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderRadius: 2, p: 2 } as const;
const dashed = { borderTop: '2px dashed', borderColor: 'divider', pt: 1, mt: 1 } as const;

export function OrderDetail({ order }: { order: OrderView }) {
  const { customer: findCustomer, branch, trips, f, now, ops, online, save, refresh } = useSession();
  const { t, lang } = useLanguage();
  const stages = useStages();
  const { notify, notifyError } = useToast();
  const { move, busy } = useMove();
  const [dialog, setDialog] = useState<'pay' | 'refund' | 'nota' | 'message' | 'cancel' | 'trip' | null>(null);
  const [reason, setReason] = useState('');

  // Cap hanya beranimasi saat tahap baru saja berubah menjadi "siap".
  const previous = useRef(order.stage);
  const [justReady, setJustReady] = useState(false);
  useEffect(() => {
    if (previous.current !== order.stage) setJustReady(order.stage === 'ready');
    previous.current = order.stage;
  }, [order.stage]);

  const customer = findCustomer(order.customerId);
  const index = stages.list.indexOf(stages.shown(order.stage));
  const previousStage = stages.previous(order.stage);
  const due = dueOf(order);
  const back = owedBackOf(order);
  const active = !order.cancelledAt;
  const finished = order.stage === 'ready' || order.stage === 'picked_up';
  const pieces = countPieces(order.contents);
  const late = isLate(order, now);
  const tag = tagText(order);
  const contacted = order.stage === 'ready' ? lastContact(order) : undefined;
  const noteSent = order.events.some((e) => e.kind === 'contacted' && e.data.about === 'nota');
  // Pesanan yang baru disimpan: langkah berikutnya disebut sekali, lalu hilang saat halaman dibuka lagi.
  const [fresh] = useState(() => tab.get('fresh') === order.id);
  useEffect(() => {
    if (fresh) tab.set('fresh', null);
  }, [fresh]);
  const callFirst = active && order.stage === 'ready' && !contacted;
  // Satu tombol utama: baru disimpan berarti kirim nota, siap berarti kabari, selebihnya maju tahap.
  const noteFirst = fresh && !noteSent && order.stage === 'received';
  const nextStep = !active
    ? null
    : stages.next(order.stage) === 'ready'
      ? t.flow.afterReady
      : order.stage === 'ready' && contacted
        ? due > 0
          ? t.flow.collect
          : t.flow.handOver
        : order.stage === 'picked_up' && due > 0
          ? t.flow.unpaid
          : null;
  const events = [...order.events].reverse();
  const eventRow = (e: (typeof events)[number]) => (
    <Box key={e.id} sx={{ mb: 1 }}>
      <Typography variant="body2" sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>
        {eventText(e, t, f, stages.detail ? undefined : { ...t.stages, received: t.flow.stageIn })}
      </Typography>
      <Typography variant="caption" color="text.secondary">
        {traceText(e, t, f, now)}
      </Typography>
    </Box>
  );
  // Tag kertasnya ditulisi kode sementara, jadi kodenya tetap disebut setelah nomor resminya keluar.
  const bornOffline = order.tagNo !== null && order.events.some((e) => e.kind === 'created' && e.recordedAt);
  const rides = trips.filter((x) => x.orderId === order.id && (x.status !== 'cancelled' || x.waiting + x.check > 0));
  const canDeliver = active && order.stage !== 'picked_up' && order.tagNo !== null && !rides.some((x) => x.kind === 'delivery' && isOpenTrip(x.status));
  const editWaits = ops.some((op) => op.orderId === order.id && op.state === 'check' && (op.kind === 'update' || op.kind === 'create'));

  const cancel = async () => {
    try {
      const { queued } = await save({ orderId: order.id, op: { kind: 'cancel', body: { reason: reason.trim() } } });
      if (queued) notify(t.sync.savedHere);
    } catch (error) {
      notifyError(error);
      if (failedWith(error, 'ORDER_CLOSED')) await refresh().catch(() => {});
    }
  };

  return (
    <Box sx={{ maxWidth: 1080, mx: 'auto' }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1.5 }}>
        <IconAction label={t.common.back} onClick={() => (history.length > 1 ? history.back() : go('/'))}>
          <ArrowBack />
        </IconAction>
        <Typography variant="h1" sx={{ flex: 1 }}>
          {t.order.title(tag)}
        </Typography>
        {active && order.stage !== 'picked_up' && (
          <Tip title={t.order.edit}>
            <Button startIcon={<EditOutlined />} aria-label={t.order.edit} onClick={() => (editWaits ? go('/sync') : go(`/edit/${order.id}`))}>
              {t.flow.edit}
            </Button>
          </Tip>
        )}
      </Stack>

      {fresh && active && order.stage === 'received' && (
        <Alert severity="success" sx={{ mb: 2 }}>
          {t.flow.saved(tag)}
        </Alert>
      )}

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 6fr) minmax(0, 5fr)' }, columnGap: 3, alignItems: 'start' }}>
        <Box sx={{ minWidth: 0 }}>

      <div className="tag">
        <TagStub order={order} />
        <Box sx={{ p: 1.5, minWidth: 0 }}>
          {customer ? (
            <a className="text-link" href={`#/customers/${customer.id}`} style={{ fontWeight: 800, fontSize: '1.15rem' }}>
              {customer.name}
            </a>
          ) : null}
          <Typography variant="body2" color="text.secondary">
            {customer?.phone} · {t.speeds[order.speed]}
          </Typography>
          {!finished && active && (
            <Typography sx={{ fontWeight: 700, color: late ? 'error.main' : 'text.primary', mt: 0.5 }}>{(late ? t.tag.late : t.order.readyBy)(f.when(order.dueAt, now))}</Typography>
          )}
          {due > 0 && (
            <Typography sx={{ fontWeight: 800, fontSize: '1.35rem', lineHeight: 1.2, mt: 0.5 }}>
              {t.order.remaining} {f.money(due)}
            </Typography>
          )}
          {due === 0 && back === 0 && active && (
            <Typography sx={{ fontWeight: 800, color: 'success.main', mt: 0.5 }}>{t.order.fullyPaid}</Typography>
          )}
          {active && finished && (
            <Box sx={{ mt: 1 }}>
              <span className={justReady ? 'stamp stamp-in' : 'stamp'}>{order.stage === 'ready' ? t.order.stampReady : t.order.stampPickedUp}</span>
            </Box>
          )}
        </Box>
      </div>

      {active && due > 0 && order.payMethod === 'qris' && order.qrisWhen === 'now' && (
        <Box sx={{ mt: 2 }}>
          <QrisCode amount={due} />
        </Box>
      )}

      {order.check > 0 && (
        <Alert severity="error" icon={<ReportOutlined />} sx={{ mt: 2 }} action={<Button color="inherit" onClick={() => go('/sync')}>{t.sync.review}</Button>}>
          {t.sync.orderCheck(order.check)}
        </Alert>
      )}
      {order.tagNo === null && order.check === 0 && (
        <Alert severity="info" sx={{ mt: 2 }}>
          {t.sync.tempTag(tag)}
        </Alert>
      )}
      {bornOffline && (
        <Typography variant="body2" sx={{ mt: 1 }}>
          {t.sync.tempWas(tempCode(order.id))}
        </Typography>
      )}

      {order.cancelledAt && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {t.order.cancelledAt(f.when(order.cancelledAt, now))}
          {order.cancelReason ? `: ${order.cancelReason}` : ''}
        </Alert>
      )}

      <Box component="ol" aria-label={t.order.stageList} sx={{ display: 'grid', gridTemplateColumns: `repeat(${stages.list.length}, minmax(0, 1fr))`, gap: 0.5, p: 0, my: 2, listStyle: 'none' }}>
        {stages.list.map((s, i) => (
          <Box component="li" key={s} aria-current={i === index ? 'step' : undefined} sx={{ textAlign: 'center' }}>
            <Box sx={{ height: i === index ? 10 : 6, mt: i === index ? 0 : '2px', borderRadius: 5, bgcolor: i > index ? 'divider' : order.stage === 'ready' || order.stage === 'picked_up' ? 'success.main' : 'primary.main', opacity: i < index ? 0.4 : 1 }} />
            <Typography sx={{ fontSize: '0.72rem', lineHeight: 1.25, mt: 0.25, fontWeight: i === index ? 800 : 500 }}>{stages.names[s]}</Typography>
          </Box>
        ))}
      </Box>

      {active && (
        <Stack direction="row" spacing={1}>
          {previousStage && (
            <Tip title={t.order.backTo(stages.names[previousStage])}>
              <Button variant="outlined" startIcon={<Undo />} aria-label={t.order.backTo(stages.names[previousStage])} onClick={() => void move(order, previousStage)} disabled={busy} sx={{ flex: '0 0 auto', minHeight: 56, borderColor: 'divider', color: 'text.secondary' }}>
                {t.flow.back}
              </Button>
            </Tip>
          )}
          <AdvanceButton order={order} variant={callFirst || noteFirst ? 'outlined' : 'contained'} size="large" fullWidth sx={{ minHeight: 56 }} />
        </Stack>
      )}

      {active && (
        <Stack spacing={1} sx={{ mt: 1 }}>
          <Stack direction="row" spacing={1}>
            {due > 0 && (
              <Tip title={t.order.payTip}>
                <Button fullWidth variant="outlined" startIcon={<PaymentsOutlined />} aria-label={t.order.pay(f.money(due))} onClick={() => setDialog('pay')}>
                  {t.order.payShort}
                </Button>
              </Tip>
            )}
            <Tip title={t.order.sendNoteTip}>
              <Button fullWidth variant={noteFirst ? 'contained' : 'outlined'} startIcon={noteSent ? <Check /> : <ReceiptLongOutlined />} onClick={() => setDialog('nota')}>
                {noteSent ? t.order.sendNoteAgain : t.order.sendNote}
              </Button>
            </Tip>
          </Stack>
          {order.stage === 'ready' && (
            <>
              <Tip title={t.contact.tip}>
                <Button variant={callFirst ? 'contained' : 'outlined'} startIcon={<WhatsApp />} onClick={() => setDialog('message')}>
                  {contacted ? t.contact.remind : t.contact.ready}
                </Button>
              </Tip>
              <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center' }}>
                {contacted ? t.contact.last(f.when(contacted.at, now)) : t.contact.never(calendarDays(new Date(order.stageAt), now, branch.timezone))}
              </Typography>
            </>
          )}
        </Stack>
      )}

      {nextStep && (
        <Typography variant="body2" role="status" sx={{ mt: 1, fontWeight: 700, textAlign: 'center' }}>
          {nextStep}
        </Typography>
      )}

        <Box sx={{ ...card, mt: 2 }}>
          <Typography variant="h2" sx={{ mb: 1 }}>
            {t.order.details}
          </Typography>
          {order.lines.map((l) => (
            <div className="receipt-row" key={l.serviceId} style={{ marginBottom: 6 }}>
              <span>
                <b>{localName(l, lang)}</b>
                <br />
                <small>
                  {f.qty(l.qtyCenti)} {t.units[l.unit]} × {f.money(l.price)}
                </small>
              </span>
              <span>{f.money(l.amount)}</span>
            </div>
          ))}
          <Box sx={dashed}>
            {back > 0 && (
              <Box className="receipt-row" sx={{ color: 'error.main', fontWeight: 800 }}>
                <span>{t.order.owedBack}</span>
                <span>{f.money(back)}</span>
              </Box>
            )}
            <ChargeRows of={order} f={f} />
            <div className="receipt-row">
              <Typography component="span" variant="body2" color="text.secondary">
                {t.order.total}
              </Typography>
              <Typography component="span" variant="body2">
                {f.money(order.total)}
              </Typography>
            </div>
            {order.paid + order.refunded > 0 && (
              <div className="receipt-row">
                <Typography component="span" variant="body2" color="text.secondary">
                  {t.order.paid}
                </Typography>
                <Typography component="span" variant="body2">
                  {f.money(order.paid + order.refunded)}
                </Typography>
              </div>
            )}
            {order.paidByBalance > 0 && (
              <div className="receipt-row">
                <small>{t.order.fromBalance}</small>
                <small>{f.money(order.paidByBalance)}</small>
              </div>
            )}
            {order.refunded > 0 && (
              <div className="receipt-row">
                <Typography component="span" variant="body2" color="text.secondary">
                  {t.order.refunded}
                </Typography>
                <Typography component="span" variant="body2">
                  {f.money(order.refunded)}
                </Typography>
              </div>
            )}
          </Box>
          <Box sx={dashed}>
            <div className="receipt-row">
              <b>{t.order.contents}</b>
              {pieces ? (
                <b>{t.pieces(pieces)}</b>
              ) : (
                <Typography component="span" color="text.secondary">
                  {t.order.notCounted}
                </Typography>
              )}
            </div>
            {contentsRows(order.contents, lang).map((c) => (
              <div className="receipt-row" key={c.garment}>
                <span>{c.label}</span>
                <span>{c.qty}</span>
              </div>
            ))}
          </Box>
          {order.note && (
            <Alert severity="warning" sx={{ mt: 1.5, whiteSpace: 'pre-line' }}>
              {order.note}
            </Alert>
          )}
        </Box>

        </Box>
        <Stack spacing={1} sx={{ minWidth: 0, mt: { xs: 2, md: 0 } }}>
          {back > 0 && (
            <Tip title={t.refund.tip}>
              <Button variant="outlined" color="error" size="large" startIcon={<CurrencyExchange />} onClick={() => setDialog('refund')}>
                {t.refund.action(f.money(back))}
              </Button>
            </Tip>
          )}
          {(rides.length > 0 || canDeliver) && (
            <Box sx={{ ...card, mt: 1 }}>
              <Typography variant="h2" sx={{ mb: 1 }}>
                {t.trip.tab}
              </Typography>
              <Stack spacing={1}>
                {rides.map((x) => (
                  <TripCard key={x.id} trip={x} bare />
                ))}
                {canDeliver && (
                  <Tip title={t.trip.addTip}>
                    <Button variant="outlined" startIcon={<LocalShippingOutlined />} disabled={!online} onClick={() => setDialog('trip')}>
                      {t.trip.add}
                    </Button>
                  </Tip>
                )}
              </Stack>
            </Box>
          )}
          <Box sx={{ ...card, mt: 1 }}>
            <Typography variant="h2" sx={{ mb: 1 }}>
              {t.track.title}
            </Typography>
            <TrackLink order={order} customer={customer} />
          </Box>
          <Box sx={{ ...card, mt: 1 }}>
            <Typography variant="h2" sx={{ mb: 1 }}>
              {t.photos.title}
            </Typography>
            <OrderPhotos order={order} />
          </Box>
          <Box sx={{ ...card, mt: 1 }}>
            <Typography variant="h2" sx={{ mb: 1 }}>
              {t.order.history}
            </Typography>
            {events.slice(0, 2).map(eventRow)}
            {events.length > 2 && (
              <details className="more">
                <summary>{t.flow.older(events.length - 2)}</summary>
                {events.slice(2).map(eventRow)}
              </details>
            )}
          </Box>
          {order.paid > 0 && !back && (
            <Tip title={t.refund.tip}>
              <Button startIcon={<CurrencyExchange />} onClick={() => setDialog('refund')}>
                {t.refund.open}
              </Button>
            </Tip>
          )}
          {active && order.stage !== 'picked_up' && (
            <Tip title={t.order.cancelTip}>
              <Button color="error" startIcon={<BlockIcon />} onClick={() => setDialog('cancel')}>
                {t.order.cancel}
              </Button>
            </Tip>
          )}
        </Stack>
      </Box>

      {dialog === 'pay' && <PayDialog order={order} balance={customer?.balance ?? 0} onClose={() => setDialog(null)} />}
      {dialog === 'refund' && <RefundDialog order={order} onClose={() => setDialog(null)} />}
      {dialog === 'message' && customer && <MessageDialog order={order} customer={customer} onClose={() => setDialog(null)} />}
      {dialog === 'nota' && customer && <NotaDialog order={order} customer={customer} onClose={() => setDialog(null)} />}
      {dialog === 'trip' && <TripDialog order={order} address={customer?.address} onClose={() => setDialog(null)} />}
      <ConfirmDialog open={dialog === 'cancel'} title={t.order.cancelTitle(tag)} confirmLabel={t.order.cancel} stayLabel={t.common.dontCancel} onClose={() => setDialog(null)} onConfirm={() => void cancel()}>
        <Typography sx={{ mb: 2 }}>
          {t.order.cancelBody}
          {order.paid > order.paidByBalance && ` ${t.order.cancelRefund(f.money(order.paid - order.paidByBalance))}`}
          {(order.paidByBalance > 0 || order.cover.length > 0 || order.promoCode) && ` ${t.order.cancelReturns}`}
        </Typography>
        <TextField label={t.order.cancelReason} value={reason} onChange={(e) => setReason(e.target.value)} fullWidth slotProps={{ htmlInput: { maxLength: 200 } }} />
      </ConfirmDialog>
    </Box>
  );
}

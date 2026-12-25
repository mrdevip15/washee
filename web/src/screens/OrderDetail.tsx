import ArrowBack from '@mui/icons-material/ArrowBack';
import BlockIcon from '@mui/icons-material/Block';
import EditOutlined from '@mui/icons-material/EditOutlined';
import PaymentsOutlined from '@mui/icons-material/PaymentsOutlined';
import ReceiptLongOutlined from '@mui/icons-material/ReceiptLongOutlined';
import Undo from '@mui/icons-material/Undo';
import { Alert, Box, Button, Stack, TextField, Typography } from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import type { OrderDto, OrderEventDto } from '../../../shared/api';
import { countPieces, GARMENTS, STAGES } from '../../../shared/domain';
import { localName, tagNumber, type Dictionary, type Formatters } from '../../../shared/i18n';
import { contentsRows, isLate } from '../../../shared/nota';
import { failedWith } from '../lib/api';
import { go } from '../lib/router';
import { useSession } from '../state/app';
import { useLanguage } from '../state/language';
import { useToast } from '../state/toast';
import { AdvanceButton, useMove } from '../ui/AdvanceButton';
import { TagStub } from '../ui/ClaimTag';
import { ConfirmDialog, IconAction, Tip } from '../ui/common';
import { stageColor } from '../ui/theme';
import { NotaDialog, PayDialog } from './OrderDialogs';

const card = { bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderRadius: 2, p: 2 } as const;
const dashed = { borderTop: '2px dashed', borderColor: 'divider', pt: 1, mt: 1 } as const;

/** Kejadian disimpan sebagai data, lalu ditulis sebagai kalimat dalam bahasa pembacanya. */
export function eventText(e: OrderEventDto, t: Dictionary, f: Formatters): string {
  switch (e.kind) {
    case 'created':
      return e.data.pieces ? t.events.createdPieces(t.pieces(e.data.pieces)) : t.events.created;
    case 'details_edited': {
      const [before, after] = e.data.total;
      return before === after ? t.events.detailsEdited : t.events.totalChanged(f.money(before), f.money(after));
    }
    case 'contents_edited': {
      const counts = GARMENTS.flatMap((g) => {
        const change = e.data[g];
        return change ? [`${t.garments[g]} ${change[0]} → ${change[1]}`] : [];
      });
      const { othersNote } = e.data;
      return t.events.contentsEdited([...counts, ...(othersNote ? [t.events.othersNoteChanged(...othersNote)] : [])].join(', '));
    }
    case 'stage_changed':
      return t.events.stageChanged(t.stages[e.data.to]);
    case 'paid':
      return t.events.paid(t.payMethods[e.data.method], f.money(e.data.amount));
    case 'cancelled':
      return e.data.reason ? t.events.cancelledReason(e.data.reason) : t.events.cancelled;
  }
}

export function OrderDetail({ order }: { order: OrderDto }) {
  const { customer: findCustomer, f, now, cancelOrder, refresh } = useSession();
  const { t, lang } = useLanguage();
  const { notifyError } = useToast();
  const { move, busy } = useMove();
  const [dialog, setDialog] = useState<'pay' | 'nota' | 'cancel' | null>(null);
  const [reason, setReason] = useState('');

  // Cap hanya beranimasi saat tahap baru saja berubah menjadi "siap".
  const previous = useRef(order.stage);
  const [justReady, setJustReady] = useState(false);
  useEffect(() => {
    if (previous.current !== order.stage) setJustReady(order.stage === 'ready');
    previous.current = order.stage;
  }, [order.stage]);

  const customer = findCustomer(order.customerId);
  const index = STAGES.indexOf(order.stage);
  const previousStage = STAGES[index - 1];
  const due = order.total - order.paid;
  const active = !order.cancelledAt;
  const finished = order.stage === 'ready' || order.stage === 'picked_up';
  const pieces = countPieces(order.contents);
  const late = isLate(order, now);
  const tag = tagNumber(order.tagNo);

  const cancel = async () => {
    try {
      await cancelOrder(order, reason.trim());
    } catch (error) {
      notifyError(error);
      if (failedWith(error, 'ORDER_CLOSED')) await refresh().catch(() => {});
    }
  };

  return (
    <Box sx={{ maxWidth: 960, mx: 'auto' }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1.5 }}>
        <IconAction label={t.common.back} onClick={() => (history.length > 1 ? history.back() : go('/'))}>
          <ArrowBack />
        </IconAction>
        <Typography variant="h1" sx={{ flex: 1 }}>
          {t.order.title(tag)}
        </Typography>
        {active && order.stage !== 'picked_up' && (
          <IconAction label={t.order.edit} onClick={() => go(`/edit/${order.id}`)}>
            <EditOutlined />
          </IconAction>
        )}
      </Stack>

      <div className="tag">
        <TagStub order={order} />
        <Box sx={{ p: 1.5, minWidth: 0 }}>
          <Typography sx={{ fontWeight: 800, fontSize: '1.15rem' }}>{customer?.name}</Typography>
          <Typography variant="body2" color="text.secondary">
            {customer?.phone} · {t.speeds[order.speed]}
          </Typography>
          {!finished && active && (
            <Typography sx={{ fontWeight: 700, color: late ? 'error.main' : 'text.primary', mt: 0.5 }}>{(late ? t.tag.late : t.order.readyBy)(f.when(order.dueAt, now))}</Typography>
          )}
          {active && finished && (
            <Box sx={{ mt: 1 }}>
              <span className={justReady ? 'stamp stamp-in' : 'stamp'}>{order.stage === 'ready' ? t.order.stampReady : t.order.stampPickedUp}</span>
            </Box>
          )}
        </Box>
      </div>

      {order.cancelledAt && (
        <Alert severity="error" sx={{ mt: 2 }}>
          {t.order.cancelledAt(f.when(order.cancelledAt, now))}
          {order.cancelReason ? `: ${order.cancelReason}` : ''}
        </Alert>
      )}

      <Box component="ol" aria-label={t.order.stageList} sx={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 0.5, p: 0, my: 2, listStyle: 'none' }}>
        {STAGES.map((s, i) => (
          <Box component="li" key={s} aria-current={i === index ? 'step' : undefined} sx={{ textAlign: 'center' }}>
            <Box sx={{ height: 10, borderRadius: 5, bgcolor: i <= index ? stageColor[s] : 'divider', border: i === index ? '2px solid' : 0, borderColor: 'text.primary' }} />
            <Typography sx={{ fontSize: '0.72rem', lineHeight: 1.25, mt: 0.25, fontWeight: i === index ? 800 : 500 }}>{t.stages[s]}</Typography>
          </Box>
        ))}
      </Box>

      {active && (
        <Stack direction="row" spacing={1}>
          {previousStage && (
            <IconAction label={t.order.backTo(t.stages[previousStage])} onClick={() => void move(order, previousStage)} disabled={busy} sx={{ border: 1, borderColor: 'divider', flex: '0 0 auto', width: 56, height: 56 }}>
              <Undo />
            </IconAction>
          )}
          <AdvanceButton order={order} variant="contained" size="large" fullWidth sx={{ minHeight: 56 }} />
        </Stack>
      )}

      <Box sx={{ display: 'grid', gap: 2, mt: 2, gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) minmax(0, 1fr)' }, alignItems: 'start' }}>
        <Box sx={card}>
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
            <div className="receipt-row">
              <span>{t.order.total}</span>
              <b>{f.money(order.total)}</b>
            </div>
            <div className="receipt-row">
              <span>{t.order.paid}</span>
              <span>{f.money(order.paid)}</span>
            </div>
            <Box className="receipt-row" sx={{ color: due ? 'error.main' : 'success.main', fontWeight: 800 }}>
              <span>{due ? t.order.remaining : t.order.status}</span>
              <span>{due ? f.money(due) : t.order.fullyPaid}</span>
            </Box>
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

        <Stack spacing={1}>
          {active && due > 0 && (
            <Tip title={t.order.payTip}>
              <Button variant="contained" size="large" startIcon={<PaymentsOutlined />} onClick={() => setDialog('pay')} sx={{ minHeight: 56 }}>
                {t.order.pay(f.money(due))}
              </Button>
            </Tip>
          )}
          {active && (
            <Tip title={t.order.sendNoteTip}>
              <Button variant="outlined" size="large" startIcon={<ReceiptLongOutlined />} onClick={() => setDialog('nota')} sx={{ minHeight: 56 }}>
                {t.order.sendNote}
              </Button>
            </Tip>
          )}
          <Box sx={{ ...card, mt: 1 }}>
            <Typography variant="h2" sx={{ mb: 1 }}>
              {t.order.history}
            </Typography>
            {[...order.events].reverse().map((e) => (
              <Box key={e.id} sx={{ mb: 1 }}>
                <Typography variant="body2" sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>
                  {eventText(e, t, f)}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {e.by} · {f.when(e.at, now)}
                </Typography>
              </Box>
            ))}
          </Box>
          {active && order.stage !== 'picked_up' && (
            <Tip title={t.order.cancelTip}>
              <Button color="error" startIcon={<BlockIcon />} onClick={() => setDialog('cancel')}>
                {t.order.cancel}
              </Button>
            </Tip>
          )}
        </Stack>
      </Box>

      {dialog === 'pay' && due > 0 && <PayDialog order={order} onClose={() => setDialog(null)} />}
      {dialog === 'nota' && customer && <NotaDialog order={order} customer={customer} onClose={() => setDialog(null)} />}
      <ConfirmDialog open={dialog === 'cancel'} title={t.order.cancelTitle(tag)} confirmLabel={t.order.cancel} onClose={() => setDialog(null)} onConfirm={() => void cancel()}>
        <Typography sx={{ mb: 2 }}>
          {t.order.cancelBody}
          {order.paid > 0 && ` ${t.order.cancelRefund(f.money(order.paid))}`}
        </Typography>
        <TextField label={t.order.cancelReason} value={reason} onChange={(e) => setReason(e.target.value)} fullWidth slotProps={{ htmlInput: { maxLength: 200 } }} />
      </ConfirmDialog>
    </Box>
  );
}

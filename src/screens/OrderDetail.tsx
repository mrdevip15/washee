import ArrowBack from '@mui/icons-material/ArrowBack';
import ArrowForward from '@mui/icons-material/ArrowForward';
import Block from '@mui/icons-material/Block';
import EditOutlined from '@mui/icons-material/EditOutlined';
import PaymentsOutlined from '@mui/icons-material/PaymentsOutlined';
import ReceiptLongOutlined from '@mui/icons-material/ReceiptLongOutlined';
import Undo from '@mui/icons-material/Undo';
import { Alert, Box, Button, Stack, TextField, Typography } from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import { contentsLines, contentsTotal, isLate, num, orderDue, orderPaid, orderTotal, rp, stageColor, stageLabel, tagNumber, unitLabel, when } from '../model/format';
import { staffName, useStore } from '../model/store';
import { STAGES } from '../model/types';
import { TagStub } from '../ui/ClaimTag';
import { ConfirmDialog, IconAction, Tip } from '../ui/common';
import { go } from '../ui/router';
import { NotaDialog, PayDialog } from './OrderDialogs';

const card = { bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderRadius: 2, p: 2 } as const;

export function OrderDetail({ orderId }: { orderId: string }) {
  const { orders, customers, advance, setStage, cancel } = useStore();
  const order = orders.find((o) => o.id === orderId);
  const [dialog, setDialog] = useState<'pay' | 'nota' | 'cancel' | null>(null);
  const [reason, setReason] = useState('');

  // Cap hanya beranimasi saat tahap baru saja berubah menjadi "siap".
  const previous = useRef(order?.stage);
  const [justReady, setJustReady] = useState(false);
  useEffect(() => {
    if (order && previous.current !== order.stage) setJustReady(order.stage === 'siap');
    previous.current = order?.stage;
  }, [order]);

  if (!order) {
    return (
      <Alert severity="warning" action={<Button onClick={() => go('/')}>Ke Hari Ini</Button>}>
        Pesanan tidak ditemukan.
      </Alert>
    );
  }

  const customer = customers.find((c) => c.id === order.customerId);
  const index = STAGES.indexOf(order.stage);
  const next = STAGES[index + 1];
  const previousStage = STAGES[index - 1];
  const due = orderDue(order);
  const active = !order.cancelledAt;
  const pieces = contentsTotal(order.contents);

  return (
    <Box sx={{ maxWidth: 960, mx: 'auto' }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1.5 }}>
        <IconAction label="Kembali" onClick={() => history.back()}>
          <ArrowBack />
        </IconAction>
        <Typography variant="h1" sx={{ flex: 1 }}>
          Tag {tagNumber(order.tagNo)}
        </Typography>
        {active && order.stage !== 'diambil' && (
          <IconAction label="Ubah pesanan" onClick={() => go(`/ubah/${order.id}`)}>
            <EditOutlined />
          </IconAction>
        )}
      </Stack>

      <div className="tag">
        <TagStub order={order} />
        <Box sx={{ p: 1.5, minWidth: 0 }}>
          <Typography sx={{ fontWeight: 800, fontSize: '1.15rem' }}>{customer?.name}</Typography>
          <Typography variant="body2" color="text.secondary">
            {customer?.phone} · {order.speed === 'express' ? 'Express' : 'Reguler'}
          </Typography>
          <Typography sx={{ fontWeight: 700, color: isLate(order) ? 'error.main' : 'text.primary', mt: 0.5 }}>
            {isLate(order) ? 'Terlambat · ' : 'Selesai '}
            {when(order.dueAt)}
          </Typography>
          {active && (order.stage === 'siap' || order.stage === 'diambil') && (
            <Box sx={{ mt: 1 }}>
              <span className={justReady ? 'stamp stamp-in' : 'stamp'}>{order.stage === 'siap' ? 'SIAP' : 'DIAMBIL'}</span>
            </Box>
          )}
        </Box>
      </div>

      {!active && (
        <Alert severity="error" sx={{ mt: 2 }}>
          Dibatalkan {when(order.cancelledAt!)}
          {order.cancelReason ? `: ${order.cancelReason}` : ''}
        </Alert>
      )}

      <Box component="ol" aria-label="Tahap cucian" sx={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 0.5, p: 0, my: 2, listStyle: 'none' }}>
        {STAGES.map((s, i) => (
          <Box component="li" key={s} aria-current={i === index ? 'step' : undefined} sx={{ textAlign: 'center' }}>
            <Box sx={{ height: 10, borderRadius: 5, bgcolor: i <= index ? stageColor[s] : 'divider', border: i === index ? '2px solid' : 0, borderColor: 'text.primary' }} />
            <Typography sx={{ fontSize: '0.72rem', fontWeight: i === index ? 800 : 500 }}>{stageLabel[s]}</Typography>
          </Box>
        ))}
      </Box>

      {active && (
        <Stack direction="row" spacing={1}>
          {previousStage && (
            <IconAction label={`Mundurkan ke ${stageLabel[previousStage]}`} onClick={() => setStage(order.id, previousStage)} sx={{ border: 1, borderColor: 'divider', flex: '0 0 auto' }}>
              <Undo />
            </IconAction>
          )}
          {next && (
            <Tip title={`Pindahkan ke ${stageLabel[next]}`}>
              <Button fullWidth variant="contained" size="large" endIcon={<ArrowForward />} onClick={() => advance(order)} sx={{ minHeight: 56 }}>
                Tandai {stageLabel[next]}
              </Button>
            </Tip>
          )}
        </Stack>
      )}

      <Box sx={{ display: 'grid', gap: 2, mt: 2, gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) minmax(0, 1fr)' }, alignItems: 'start' }}>
        <Box sx={card}>
          <Typography variant="h2" sx={{ mb: 1 }}>
            Rincian
          </Typography>
          {order.lines.map((l) => (
            <div className="receipt-row" key={l.serviceId} style={{ marginBottom: 6 }}>
              <span>
                <b>{l.name}</b>
                <br />
                <small>
                  {num(l.qty)} {unitLabel[l.unit]} × {rp(l.price)}
                </small>
              </span>
              <span>{rp(Math.round(l.qty * l.price))}</span>
            </div>
          ))}
          <Box sx={{ borderTop: '2px dashed', borderColor: 'divider', pt: 1, mt: 1 }}>
            <div className="receipt-row">
              <span>Total</span>
              <b>{rp(orderTotal(order))}</b>
            </div>
            <div className="receipt-row">
              <span>Dibayar</span>
              <span>{rp(orderPaid(order))}</span>
            </div>
            <Box className="receipt-row" sx={{ color: due ? 'error.main' : 'success.main', fontWeight: 800 }}>
              <span>{due ? 'Sisa' : 'Status'}</span>
              <span>{due ? rp(due) : 'Lunas'}</span>
            </Box>
          </Box>
          <Box sx={{ borderTop: '2px dashed', borderColor: 'divider', pt: 1, mt: 1 }}>
            <div className="receipt-row">
              <b>Isi cucian</b>
              {pieces ? <b>{pieces} potong</b> : <Typography component="span" color="text.secondary">Belum dihitung</Typography>}
            </div>
            {contentsLines(order.contents).map((c) => (
              <div className="receipt-row" key={c.label}>
                <span>{c.label}</span>
                <span>{c.qty}</span>
              </div>
            ))}
          </Box>
          {order.note && (
            <Alert severity="warning" sx={{ mt: 1.5 }}>
              {order.note}
            </Alert>
          )}
          {order.photo && <Box component="img" src={order.photo} alt="Foto cucian saat diterima" sx={{ mt: 1.5, maxWidth: '100%', maxHeight: 220, borderRadius: 1 }} />}
        </Box>

        <Stack spacing={1}>
          {active && due > 0 && (
            <Tip title="Catat pembayaran">
              <Button variant="contained" size="large" startIcon={<PaymentsOutlined />} onClick={() => setDialog('pay')} sx={{ minHeight: 56 }}>
                Bayar {rp(due)}
              </Button>
            </Tip>
          )}
          {active && (
            <Tip title="Lihat nota, lalu kirim lewat WhatsApp">
              <Button variant="outlined" size="large" startIcon={<ReceiptLongOutlined />} onClick={() => setDialog('nota')} sx={{ minHeight: 56 }}>
                Kirim Nota
              </Button>
            </Tip>
          )}
          <Box sx={{ ...card, mt: 1 }}>
            <Typography variant="h2" sx={{ mb: 1 }}>
              Jejak perubahan
            </Typography>
            {[...order.history].reverse().map((h) => (
              <Box key={h.id} sx={{ mb: 1 }}>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>
                  {h.text}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {staffName(h.byStaffId)} · {when(h.at)}
                </Typography>
              </Box>
            ))}
          </Box>
          {active && order.stage !== 'diambil' && (
            <Tip title="Batalkan pesanan ini">
              <Button color="error" startIcon={<Block />} onClick={() => setDialog('cancel')}>
                Batalkan pesanan
              </Button>
            </Tip>
          )}
        </Stack>
      </Box>

      {dialog === 'pay' && <PayDialog order={order} onClose={() => setDialog(null)} />}
      {dialog === 'nota' && customer && <NotaDialog order={order} customer={customer} onClose={() => setDialog(null)} />}
      <ConfirmDialog
        open={dialog === 'cancel'}
        title={`Batalkan tag ${tagNumber(order.tagNo)}?`}
        confirmLabel="Batalkan pesanan"
        onClose={() => setDialog(null)}
        onConfirm={() => cancel(order.id, reason.trim())}
      >
        <Typography sx={{ mb: 2 }}>
          Pesanan keluar dari papan. Pembatalan tercatat atas nama Anda.
          {orderPaid(order) > 0 && ` Uang ${rp(orderPaid(order))} yang sudah diterima perlu dikembalikan.`}
        </Typography>
        <TextField label="Alasan (opsional)" value={reason} onChange={(e) => setReason(e.target.value)} fullWidth />
      </ConfirmDialog>
    </Box>
  );
}

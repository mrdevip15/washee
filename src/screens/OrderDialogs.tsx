import Close from '@mui/icons-material/Close';
import WhatsApp from '@mui/icons-material/WhatsApp';
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, ToggleButton, ToggleButtonGroup, Typography, useMediaQuery } from '@mui/material';
import { useState, type ReactNode } from 'react';
import { contentsLines, contentsTotal, dateTime, num, orderDue, orderPaid, orderTotal, rp, tagNumber, unitLabel } from '../model/format';
import { notaText, SAMPLE_MARK, SHOP, statusSentence, THANKS, waLink, waNumber } from '../model/nota';
import { BRANCH } from '../model/sample';
import { useStore } from '../model/store';
import type { Customer, Order, PayMethod } from '../model/types';
import { IconAction, Tip } from '../ui/common';
import { MoneyField } from '../ui/MoneyField';

function Sheet({ title, onClose, footer, children }: { title: string; onClose: () => void; footer?: ReactNode; children: ReactNode }) {
  const phone = useMediaQuery('(max-width:599px)');
  return (
    <Dialog open onClose={onClose} fullScreen={phone} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ px: { xs: 2, sm: 3 }, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
        {title}
        <IconAction label="Tutup" onClick={onClose}>
          <Close />
        </IconAction>
      </DialogTitle>
      <DialogContent sx={{ bgcolor: 'background.default', px: { xs: 2, sm: 3 }, pt: '16px !important' }}>{children}</DialogContent>
      {footer && <DialogActions sx={{ display: 'block', p: 2, borderTop: 2, borderColor: 'divider' }}>{footer}</DialogActions>}
    </Dialog>
  );
}

/** Pola kotak-kotak palsu: bukan QRIS sungguhan dan tidak bisa dipindai. */
function FakeQr() {
  const cells = Array.from({ length: 121 }, (_, i) => (i * 7 + Math.floor(i / 11) * 5) % 3 === 0);
  return (
    <svg viewBox="0 0 11 11" width="168" height="168" role="img" aria-label="Gambar contoh, bukan QRIS asli" shapeRendering="crispEdges">
      <rect width="11" height="11" fill="#fff" />
      {cells.map((on, i) => on && <rect key={i} x={i % 11} y={Math.floor(i / 11)} width="1" height="1" fill="#221d2e" />)}
      <rect x="1" y="4" width="9" height="3" fill="#fff" />
      <text x="5.5" y="6.1" textAnchor="middle" fontSize="1.7" fontWeight="700" fill="#b3261e">
        CONTOH
      </text>
    </svg>
  );
}

export function PayDialog({ order, onClose }: { order: Order; onClose: () => void }) {
  const { pay } = useStore();
  const due = orderDue(order);
  const [method, setMethod] = useState<PayMethod>('tunai');
  const [amount, setAmount] = useState(String(due));
  const [cash, setCash] = useState('');
  const value = Number(amount) || 0;
  const received = Number(cash) || 0;
  const valid = value > 0 && value <= due && (method !== 'tunai' || !cash || received >= value);
  const quick = [...new Set([value, Math.ceil(value / 50000) * 50000, Math.ceil(value / 100000) * 100000])].filter(Boolean);

  return (
    <Sheet title={`Bayar tag ${tagNumber(order.tagNo)}`} onClose={onClose}>
      <Stack spacing={2}>
        <Typography>
          Sisa tagihan <b>{rp(due)}</b>
        </Typography>
        <ToggleButtonGroup exclusive fullWidth color="primary" value={method} onChange={(_, v: PayMethod | null) => v && setMethod(v)} aria-label="Metode bayar">
          <ToggleButton value="tunai">Tunai</ToggleButton>
          <ToggleButton value="transfer">Transfer</ToggleButton>
          <ToggleButton value="qris">QRIS</ToggleButton>
        </ToggleButtonGroup>
        <MoneyField
          label="Jumlah dibayar (boleh sebagian / DP)"
          value={amount}
          onValue={setAmount}
          error={value > due}
          helperText={value > due ? 'Melebihi sisa tagihan.' : ' '}
        />
        {method === 'tunai' && (
          <>
            <MoneyField label="Uang diterima" value={cash} onValue={setCash} />
            <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
              {quick.map((q) => (
                <Button key={q} variant="outlined" onClick={() => setCash(String(q))}>
                  {rp(q)}
                </Button>
              ))}
            </Stack>
            {received > value && (
              <Alert severity="success">
                Kembalian <b>{rp(received - value)}</b>
              </Alert>
            )}
          </>
        )}
        {method === 'qris' && (
          <Box sx={{ textAlign: 'center' }}>
            <FakeQr />
            <Typography variant="body2" color="text.secondary">
              Kasir mengecek dana masuk, lalu menekan tombol catat. Konfirmasi otomatis belum ada.
            </Typography>
          </Box>
        )}
        {method === 'transfer' && <Alert severity="info">Cek dana masuk di rekening usaha sebelum mencatat.</Alert>}
        <Button
          variant="contained"
          size="large"
          disabled={!valid}
          sx={{ minHeight: 56 }}
          onClick={() => {
            pay(order.id, method, value);
            onClose();
          }}
        >
          Catat pembayaran {rp(value)}
        </Button>
      </Stack>
    </Sheet>
  );
}

function Row({ label, value, strong }: { label: ReactNode; value: ReactNode; strong?: boolean }) {
  return (
    <div className="receipt-row" style={strong ? { fontWeight: 800 } : undefined}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}

/** Satu pintu untuk nota: lihat isinya, lalu buka WhatsApp dengan teks yang sama. Staf sendiri yang menekan kirim. */
export function NotaDialog({ order, customer, onClose }: { order: Order; customer: Customer; onClose: () => void }) {
  const due = orderDue(order);
  const pieces = contentsTotal(order.contents);
  const number = waNumber(customer.phone);

  return (
    <Sheet
      title="Kirim Nota"
      onClose={onClose}
      footer={
        number ? (
          <>
            <Tip title="Buka WhatsApp dengan nota sudah terisi">
              <Button
                fullWidth
                variant="contained"
                size="large"
                startIcon={<WhatsApp />}
                href={waLink(number, notaText(order, customer))}
                target="_blank"
                rel="noopener noreferrer"
                sx={{ minHeight: 56 }}
              >
                Kirim ke WhatsApp
              </Button>
            </Tip>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1, textAlign: 'center' }}>
              Ke +{number}. Pesan baru terkirim setelah Anda menekan kirim di WhatsApp.
            </Typography>
          </>
        ) : (
          <Alert severity="error">
            Nomor <b>{customer.phone || '(kosong)'}</b> bukan nomor HP Indonesia yang lengkap, jadi WhatsApp tidak dibuka. Contoh yang benar: 0812 3456 7890.
            {order.stage !== 'diambil' && ' Perbaiki lewat Ubah pesanan, lalu Pelanggan baru.'}
          </Alert>
        )
      }
    >
      <div className="receipt">
        <Box sx={{ textAlign: 'center' }}>
          <Typography variant="h2">{SHOP.toUpperCase()}</Typography>
          <Typography variant="body2">
            {BRANCH.name}, {BRANCH.address}
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: 800, color: 'error.main' }}>
            {SAMPLE_MARK}
          </Typography>
          <Typography sx={{ fontFamily: '"Barlow Condensed"', fontWeight: 700, fontSize: '3.2rem', lineHeight: 1.1, mt: 0.5 }}>{tagNumber(order.tagNo)}</Typography>
        </Box>
        <Typography sx={{ textAlign: 'center', fontWeight: 700, overflowWrap: 'anywhere' }}>{statusSentence(order, customer.name)}</Typography>
        <hr />
        <Box sx={{ fontSize: '0.875rem' }}>
          <Row label="Diterima" value={dateTime(order.createdAt)} />
          <Row label="Perkiraan selesai" value={dateTime(order.dueAt)} />
        </Box>
        <hr />
        <b>Layanan ({order.speed === 'express' ? 'Express' : 'Reguler'})</b>
        {order.lines.map((l) => (
          <Row
            key={l.serviceId}
            label={
              <>
                {l.name}
                <br />
                <small>
                  {num(l.qty)} {unitLabel[l.unit]} × {rp(l.price)}
                </small>
              </>
            }
            value={rp(Math.round(l.qty * l.price))}
          />
        ))}
        {pieces > 0 && (
          <>
            <hr />
            <Row strong label="Isi cucian" value={`${pieces} potong`} />
            {contentsLines(order.contents).map((c) => (
              <Row key={c.label} label={c.label} value={c.qty} />
            ))}
          </>
        )}
        <hr />
        <Row strong label="Total" value={rp(orderTotal(order))} />
        <Row label="Dibayar" value={rp(orderPaid(order))} />
        <Row strong label={due ? 'Sisa' : 'Status'} value={due ? rp(due) : 'LUNAS'} />
        <hr />
        <Typography variant="body2" sx={{ textAlign: 'center' }}>
          {THANKS}
        </Typography>
      </div>
      {pieces === 0 && (
        <Alert severity="info" sx={{ mt: 2 }}>
          Isi cucian belum dihitung, jadi tidak tertulis di nota.
        </Alert>
      )}
    </Sheet>
  );
}

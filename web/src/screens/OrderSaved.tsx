import Add from '@mui/icons-material/Add';
import Check from '@mui/icons-material/Check';
import CheckCircle from '@mui/icons-material/CheckCircle';
import PhotoCamera from '@mui/icons-material/PhotoCamera';
import PrintOutlined from '@mui/icons-material/PrintOutlined';
import Schedule from '@mui/icons-material/Schedule';
import Send from '@mui/icons-material/Send';
import { Alert, Box, Button, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import type { OrderIntent } from '../../../shared/domain';
import { dueOf } from '../../../shared/money';
import { tempCode } from '../../../shared/temp-code';
import { newId } from '../lib/id';
import { go } from '../lib/router';
import { tab } from '../lib/storage';
import type { OrderView } from '../offline/project';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { Empty, Facts, PageHead, Row, Sheet, Tip } from '../ui/common';
import { useDisplay } from '../ui/display';
import { useOrderName } from '../ui/orderName';
import { PayDialog, useMoneySave } from '../ui/PayDialog';
import { OrderPhotos } from '../ui/Photos';
import { QrisCode } from '../ui/QrisCode';
import { soft } from '../ui/theme';
import { NotaDialog } from './OrderDialogs';

/** QR di layar segera setelah pesanan QRIS disimpan. Uangnya tetap dicek dan dicatat oleh kasir. */
function ScanToPay({ order, onDone }: { order: OrderView; onDone: () => void }) {
  const { customer, f } = useSession();
  const t = useT();
  const nameOf = useOrderName();
  const { tags } = useDisplay();
  const { run, busy } = useMoneySave(onDone);
  const [id] = useState(newId);
  // Angkanya tidak ikut berubah selagi pembayarannya dikirim.
  const [due] = useState(() => dueOf(order));
  return (
    <>
      <PageHead title={t.saved.scan} sub={[nameOf(order), ...(tags ? [customer(order.customerId)?.name] : [])].filter(Boolean).join(' · ')} onBack={onDone} />
      <Typography sx={{ mt: 1, mb: 2, textAlign: 'center', fontSize: '1.9rem', fontWeight: 900, lineHeight: 1.1 }}>{f.money(due)}</Typography>
      <QrisCode amount={due} />
      <Box className="rows" sx={{ mt: 2.5 }}>
        <Tip title={t.saved.moneyInTip}>
          <Button fullWidth variant="contained" size="large" startIcon={<CheckCircle />} loading={busy} onClick={() => void run({ orderId: order.id, id, op: { kind: 'pay', body: { method: 'qris', customerId: order.customerId, amount: due } } }, t.pay.recorded(f.money(due)))}>
            {t.saved.moneyIn}
          </Button>
        </Tip>
        <Tip title={t.saved.laterTip}>
          <Button fullWidth variant="outlined" size="large" startIcon={<Schedule />} disabled={busy} onClick={onDone}>
            {t.saved.later}
          </Button>
        </Tip>
      </Box>
    </>
  );
}

/** Tampil sekali, tepat setelah pesanan baru disimpan: nomor tag untuk ditempel, lalu kirim atau cetak notanya. */
export function OrderSaved({ order, onOpen }: { order: OrderView; onOpen: () => void }) {
  const { customer: find, f, now } = useSession();
  const t = useT();
  const { tags } = useDisplay();
  const customer = find(order.customerId);
  const due = dueOf(order);
  const [scanning, setScanning] = useState(due > 0 && order.payMethod === 'qris' && order.qrisWhen === 'now');
  // "Bayar sekarang" dengan tunai atau saldo: lembar bayarnya langsung terbuka, sekali.
  const [paying, setPaying] = useState<OrderIntent | null>(() => {
    const method = tab.get('fresh-pay');
    return due > 0 && (method === 'cash' || method === 'balance') ? method : null;
  });
  useEffect(() => tab.set('fresh-pay', null), []);
  const [open, setOpen] = useState<'nota' | 'print' | 'photos' | null>(null);
  const here = order.tagNo === null;
  const nameOf = useOrderName();

  if (scanning)
    return (
      <Box sx={{ maxWidth: 440, mx: 'auto' }}>
        <ScanToPay order={order} onDone={() => setScanning(false)} />
      </Box>
    );
  const lastPaid = order.payments.at(-1);
  return (
    <Box sx={{ maxWidth: 440, mx: 'auto' }}>
      {order.check > 0 && (
        <Alert severity="error" action={<Button color="inherit" onClick={() => go('/sync')}>{t.sync.review}</Button>}>
          {t.sync.orderCheck(order.check)}
        </Alert>
      )}
      {here ? (
        <Empty art="offline" level="h1" title={t.saved.here} body={tags ? t.saved.hereTag(tempCode(order.id)) : t.saved.herePlain} />
      ) : (
        <Box className="empty saved-ok">
          <span className="empty-art empty-ok">
            <Check />
          </span>
          <Typography variant="h1" sx={{ fontSize: '1.9rem !important', fontWeight: '900 !important' }}>
            {tags ? nameOf(order) : t.saved.plain}
          </Typography>
          <Typography color="textSecondary" sx={{ mt: 0.75 }}>
            {tags ? t.saved.tagBody : t.saved.forWhom(customer?.name ?? '')}
          </Typography>
        </Box>
      )}
      <Box sx={{ mt: 1, mb: 2.5 }}>
        <Facts
          rows={[
            { label: t.saved.due, value: f.when(order.dueAt, now) },
            due > 0 ? { label: t.saved.payment, value: t.saved.unpaid(f.money(due)), color: '#b3261e' } : { label: t.saved.payment, value: lastPaid ? t.saved.paidWith(t.payMethods[lastPaid.method]) : t.order.fullyPaid, color: '#1f6b35' },
          ]}
        />
      </Box>
      {!tags && (
        <Box sx={{ mb: 2.5 }}>
          <Row icon={<PhotoCamera />} title={t.photos.title} sub={t.saved.photo} onClick={() => setOpen('photos')} />
        </Box>
      )}
      <Box className="rows">
        {!here && (
          <Tip title={t.order.sendNoteTip}>
            <Button fullWidth variant="contained" size="large" startIcon={<Send />} onClick={() => setOpen('nota')}>
              {t.saved.send}
            </Button>
          </Tip>
        )}
        <Tip title={t.print.tip}>
          <Button fullWidth variant={here ? 'contained' : 'outlined'} size="large" startIcon={<PrintOutlined />} onClick={() => setOpen('print')}>
            {here ? t.saved.printHere : t.saved.print}
          </Button>
        </Tip>
        <Tip title={t.saved.nextTip}>
          <Button fullWidth size="large" startIcon={<Add />} sx={soft} onClick={() => go('/new')}>
            {t.saved.next}
          </Button>
        </Tip>
        <Button fullWidth onClick={onOpen}>
          {t.saved.open}
        </Button>
      </Box>
      {paying && <PayDialog order={order} balance={customer?.balance ?? 0} start={paying} onClose={() => setPaying(null)} />}
      {(open === 'nota' || open === 'print') && customer && <NotaDialog order={order} customer={customer} printing={open === 'print'} onClose={() => setOpen(null)} />}
      {open === 'photos' && (
        <Sheet title={t.photos.title} onClose={() => setOpen(null)}>
          <Typography color="textSecondary" sx={{ mb: 1.5, fontSize: '0.8125rem' }}>
            {t.photos.hint}
          </Typography>
          <OrderPhotos order={order} />
        </Sheet>
      )}
    </Box>
  );
}

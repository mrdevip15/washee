import LinkOff from '@mui/icons-material/LinkOff';
import OpenInNew from '@mui/icons-material/OpenInNew';
import PrintOutlined from '@mui/icons-material/PrintOutlined';
import WhatsApp from '@mui/icons-material/WhatsApp';
import { Alert, Box, Button, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import type { CustomerDto, NotaSendDto, OrderDto } from '../../../shared/api';
import type { Lang, OrderPayMethod, PayMethod } from '../../../shared/domain';
import { dueOf, owedBackOf } from '../../../shared/money';
import { buildNota, contactKind, notaText, readyText } from '../../../shared/nota';
import { dynamicQris, isStaticQris } from '../../../shared/qris';
import { waLink, waNumber } from '../../../shared/phone';
import { failedWith } from '../lib/api';
import { newId } from '../lib/id';
import { device } from '../lib/storage';
import { linksAreLocal, sharedTrackLink } from '../lib/links';
import { useSession } from '../state/app';
import { useLanguage, useT } from '../state/language';
import { useToast } from '../state/toast';
import { ConfirmDialog, Empty, LanguagePicker, Sheet, Tip } from '../ui/common';
import { useDisplay } from '../ui/display';
import { MoneyField } from '../ui/MoneyField';
import { useOrderName } from '../ui/orderName';
import { MethodPicker, useCloseWhen, useHeld, useMoneySave } from '../ui/PayDialog';
import { PAPER_WIDTHS, usePrintNota, type PaperWidth } from '../ui/PrintNota';
import { QrisPicture, useQrisSvg } from '../ui/QrisPicture';
import { Receipt } from '../ui/Receipt';

/** Pengembalian uang: catatan baru, pembayaran lamanya tidak disentuh. */
export function RefundDialog({ order: live, onClose }: { order: OrderDto; onClose: () => void }) {
  const { f } = useSession();
  const nameOf = useOrderName();
  const t = useT();
  const { run, busy } = useMoneySave(onClose);
  const order = useHeld(live, busy);
  useCloseWhen(order.paid === 0, onClose);
  const back = owedBackOf(order);
  const [id] = useState(newId);
  // Yang tadinya dibayar dari saldo paling wajar kembali ke saldo.
  const [method, setMethod] = useState<OrderPayMethod>(order.paidByBalance > 0 ? 'balance' : 'cash');
  const [amount, setAmount] = useState(back ? String(back) : '');
  const [reason, setReason] = useState('');
  const value = Number(amount) || 0;
  const tooMuch = value > order.paid;

  return (
    <Sheet
      form
      title={t.refund.title(nameOf(order))}
      onClose={onClose}
      footer={
        <Button
          fullWidth
          variant="contained"
          size="large"
          disabled={!value || tooMuch}
          loading={busy}
          onClick={() => void run({ orderId: order.id, id, op: { kind: 'refund', body: { method, customerId: order.customerId, amount: value, reason: reason.trim() } } }, t.refund.recorded(f.money(value)))}
        >
          {t.refund.record(f.money(value))}
        </Button>
      }
    >
      <Stack spacing={2}>
        <Typography>
          {t.refund.held} <b>{f.money(order.paid)}</b>
          {back > 0 && (
            <>
              <br />
              {t.refund.mustReturn} <b>{f.money(back)}</b>
            </>
          )}
        </Typography>
        <MethodPicker value={method} onChange={setMethod} label={t.refund.method} extra={['balance']} />
        <MoneyField label={t.refund.amount} value={amount} onValue={setAmount} error={tooMuch} helperText={tooMuch ? t.errors.REFUND_TOO_LARGE : undefined} />
        <TextField label={t.refund.reason} value={reason} onChange={(e) => setReason(e.target.value)} fullWidth slotProps={{ htmlInput: { maxLength: 200 } }} />
        {method === 'balance' && <Alert severity="info">{t.refund.toBalance}</Alert>}
        {!back && value > 0 && !tooMuch && <Alert severity="info">{t.refund.reopens(f.money(value))}</Alert>}
      </Stack>
    </Sheet>
  );
}

/** Tombol yang membuka chat WhatsApp dengan teks sudah terisi. Staf sendiri yang menekan kirim. */
function WhatsAppButton({ customer, text, tip, onOpen, canFix }: { customer: CustomerDto; text: string; tip: string; onOpen: () => void; canFix: boolean }) {
  const t = useT();
  const number = waNumber(customer.phone);
  if (!number)
    return (
      <Alert severity="error">
        {t.nota.badNumber(customer.phone)}
        {canFix && ` ${t.nota.badNumberFix}`}
      </Alert>
    );
  return (
    <>
      <Typography color="textSecondary" sx={{ mb: 1, textAlign: 'center', fontSize: '0.8125rem' }}>
        {t.nota.sendHint(number)}
      </Typography>
      <Tip title={tip}>
        <Button fullWidth variant="contained" color="success" size="large" startIcon={<WhatsApp />} href={waLink(number, text)} target="_blank" rel="noopener noreferrer" onClick={onOpen}>
          {t.nota.send}
        </Button>
      </Tip>
    </>
  );
}

function LanguageChoice({ lang, onChange, label }: { lang: Lang; onChange: (lang: Lang) => void; label: string }) {
  return (
    <>
      <Typography variant="body2" sx={{ fontWeight: 700, mb: 0.5 }}>
        {label}
      </Typography>
      <Box sx={{ mb: 2 }}>
        <LanguagePicker value={lang} onChange={onChange} label={label} />
      </Box>
    </>
  );
}

/** Pesan pendek: cucian siap, atau belum diambil. */
export function MessageDialog({ order, customer, onClose }: { order: OrderDto; customer: CustomerDto; onClose: () => void }) {
  const { boot, branch, contacted } = useSession();
  const { tags } = useDisplay();
  const t = useT();
  const [lang, setLang] = useState<Lang>(boot.shop.noteLang);
  // Jenis pesannya tidak berganti di tengah jalan hanya karena chat-nya baru dibuka.
  const [about] = useState(() => contactKind(order));
  const text = readyText({ order, customer, branch, shopName: boot.shop.name, demo: boot.shop.demo, lang, track: sharedTrackLink(order.track), tags }, about);
  return (
    <Sheet
      title={t.contact.title[about]}
      onClose={onClose}
      footer={<WhatsAppButton customer={customer} text={text} tip={t.contact.openTip} onOpen={() => contacted(order, about)} canFix={order.stage !== 'picked_up'} />}
    >
      <LanguageChoice lang={lang} onChange={setLang} label={t.contact.language} />
      <Box lang={lang} sx={{ bgcolor: 'background.paper', border: 1, borderColor: 'divider', borderRadius: 2, p: 2, whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>
        {text.replace(/[*_]/g, '')}
      </Box>
    </Sheet>
  );
}

/** Satu pintu untuk nota: lihat isinya, lalu buka WhatsApp dengan teks yang sama, atau cetak. */
export function NotaDialog({ order, customer, printing, onClose }: { order: OrderDto; customer: CustomerDto; printing?: boolean; onClose: () => void }) {
  const { boot, branch, now, contacted, f, call, keep, online } = useSession();
  const { tags } = useDisplay();
  const { t } = useLanguage();
  const { notifyError } = useToast();
  const [lang, setLang] = useState<Lang>(boot.shop.noteLang);
  const [paper, setPaper] = useState<PaperWidth>(() => PAPER_WIDTHS.find((w) => w === device.get('paper')) ?? 58);
  const [method, setMethod] = useState<PayMethod>('cash');
  const [busy, setBusy] = useState(false);
  const [sentNote, setSentNote] = useState<string | null>(null);
  const [askAgain, setAskAgain] = useState(false);
  const eventId = useRef(newId());
  const openedOffline = useRef(false);
  const due = dueOf(order);
  const canQris = due > 0 && isStaticQris(boot.shop.qrisStatic);
  // Pesanan baru mengikuti pilihan saat dibuat. Pesanan lama masih boleh dipilih di sini.
  const plannedLater = order.payMethod === 'qris' && order.qrisWhen === 'later';
  const legacy = order.payMethod == null;
  const payQris = canQris && (plannedLater || (legacy && method === 'qris'));
  const payload = payQris ? dynamicQris(boot.shop.qrisStatic, due) : '';
  const { svg } = useQrisSvg(payload);
  const nota = buildNota({ order, customer, branch, shopName: boot.shop.name, demo: boot.shop.demo, lang, now, track: sharedTrackLink(order.track), qris: !!payload, tags });
  const { print, content } = usePrintNota(nota, lang, paper, svg);
  // Dibuka lewat tombol Cetak: dialog cetaknya langsung muncul begitu QR-nya siap.
  const printed = useRef(!printing);
  useEffect(() => {
    if (printed.current || (payload && !svg)) return;
    printed.current = true;
    void print();
  });
  // WhatsApp toko menolak: cara cadangannya chat biasa dari perangkat ini.
  const [broken, setBroken] = useState(false);
  const number = waNumber(customer.phone);
  const canFix = order.stage !== 'picked_up' && !order.cancelledAt;

  const send = async (again: boolean) => {
    if (busy || !number) return;
    setBusy(true);
    try {
      if (!online) {
        if (openedOffline.current && !again) {
          setAskAgain(true);
          return;
        }
        contacted(order, 'nota');
        window.open(waLink(number, notaText(nota, lang)), '_blank', 'noopener,noreferrer');
        openedOffline.current = true;
        setSentNote(t.nota.opened);
        return;
      }
      const id = again ? newId() : eventId.current;
      eventId.current = id;
      const result = await call<NotaSendDto>('POST', `/branches/${branch.id}/orders/${order.id}/nota`, {
        eventId: id,
        lang,
        qris: !!payload,
        ...(again ? { again: true } : {}),
      });
      await keep({ orders: [result.order], customers: [result.customer] });
      if (result.status === 'already') {
        setAskAgain(true);
        return;
      }
      if (result.status === 'link' && result.text) {
        window.open(waLink(number, result.text), '_blank', 'noopener,noreferrer');
        setSentNote(t.nota.opened);
      } else {
        setSentNote(t.nota.sent);
      }
      eventId.current = newId();
    } catch (error) {
      if (failedWith(error, 'WHATSAPP_OFFLINE')) setBroken(true);
      else notifyError(error);
    } finally {
      setBusy(false);
    }
  };

  if (broken && number)
    return (
      <Sheet
        page
        title={t.nota.title}
        onClose={() => setBroken(false)}
        footer={
          <Tip title={t.nota.sendTip}>
            <Button
              fullWidth
              variant="contained"
              size="large"
              startIcon={<OpenInNew />}
              href={waLink(number, notaText(nota, lang))}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => {
                contacted(order, 'nota');
                setSentNote(t.nota.opened);
                setBroken(false);
              }}
            >
              {t.nota.sendHere}
            </Button>
          </Tip>
        }
      >
        <Alert severity="error" icon={<LinkOff />} role="alert">
          <b>{t.nota.brokenTitle}</b>
          <br />
          {t.nota.brokenBody}
        </Alert>
        <Empty art="offline" title={t.nota.otherWay} body={t.nota.otherWayBody} />
      </Sheet>
    );

  return (
    <Sheet
      page
      title={t.nota.title}
      onClose={onClose}
      footer={
        number ? (
          <>
            <Typography role="status" color="textSecondary" sx={{ mb: 1, textAlign: 'center', fontSize: '0.8125rem' }}>
              {[sentNote ?? (boot.shop.waGateway ? t.nota.to(number) : t.nota.sendHint(number)), ...(payload && !sentNote ? [t.nota.sendQrisHint] : [])].join(' ')}
            </Typography>
            <Tip title={boot.shop.waGateway ? t.nota.gatewayTip : t.nota.sendTip}>
              <Button fullWidth variant="contained" color="success" size="large" startIcon={<WhatsApp />} loading={busy} onClick={() => void send(false)}>
                {boot.shop.waGateway && online ? t.nota.sendShop : t.nota.send}
              </Button>
            </Tip>
            <ConfirmDialog open={askAgain} danger={false} title={t.nota.againTitle} confirmLabel={t.nota.sendAgain} stayLabel={t.common.dontCancel} onClose={() => setAskAgain(false)} onConfirm={() => void send(true)}>
              {t.nota.againBody}
            </ConfirmDialog>
          </>
        ) : (
          <Alert severity="error">
            {t.nota.badNumber(customer.phone)}
            {canFix && ` ${t.nota.badNumberFix}`}
          </Alert>
        )
      }
    >
      {legacy && canQris && (
        <Box sx={{ mb: 2 }}>
          <Typography variant="body2" sx={{ fontWeight: 700, mb: 0.5 }}>
            {t.nota.payMethod}
          </Typography>
          <MethodPicker value={method} onChange={setMethod} label={t.nota.payMethod} />
        </Box>
      )}
      <Receipt nota={nota} lang={lang} extra={payload ? <QrisPicture payload={payload} money={f.money} /> : undefined} />
      {payQris && (
        <Alert severity="info" sx={{ mt: 2 }}>
          {t.pay.qrisHint}
        </Alert>
      )}
      {!nota.contents && (
        <Alert severity="info" sx={{ mt: 2 }}>
          {t.nota.notCounted}
        </Alert>
      )}
      {linksAreLocal && order.track && (
        <Alert severity="info" sx={{ mt: 2 }}>
          {t.track.leftOut}
        </Alert>
      )}
      <Box sx={{ mt: 3 }}>
        <LanguageChoice lang={lang} onChange={setLang} label={t.nota.language} />
      </Box>

      <Typography variant="body2" sx={{ fontWeight: 700, mb: 0.5 }}>
        {t.print.title}
      </Typography>
      <Stack direction="row" spacing={1}>
        <ToggleButtonGroup
          exclusive
          color="primary"
          value={paper}
          onChange={(_, v: PaperWidth | null) => {
            if (!v) return;
            device.set('paper', v);
            setPaper(v);
          }}
          aria-label={t.print.paper}
        >
          {PAPER_WIDTHS.map((w) => (
            <ToggleButton key={w} value={w} sx={{ px: 1.5 }}>
              {t.print.width(w)}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <Tip title={t.print.tip}>
          <Button variant="outlined" startIcon={<PrintOutlined />} onClick={() => void print()} sx={{ flex: 1 }}>
            {t.print.action}
          </Button>
        </Tip>
      </Stack>
      <Typography variant="body2" color="textSecondary" sx={{ mt: 1 }}>
        {t.print.hint}
      </Typography>
      {content}
    </Sheet>
  );
}


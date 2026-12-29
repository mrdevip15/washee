import LinkIcon from '@mui/icons-material/Link';
import LinkOff from '@mui/icons-material/LinkOff';
import PrintOutlined from '@mui/icons-material/PrintOutlined';
import Send from '@mui/icons-material/Send';
import WhatsApp from '@mui/icons-material/WhatsApp';
import { Alert, Box, Button, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import type { CustomerDto, NotaSendDto, OrderDto, WaStatusDto } from '../../../shared/api';
import type { Lang, OrderPayMethod, PayMethod } from '../../../shared/domain';
import { dueOf, owedBackOf } from '../../../shared/money';
import { buildNota, contactKind, notaText, readyText } from '../../../shared/nota';
import { dynamicQris } from '../../../shared/qris';
import { waLink, waNumber } from '../../../shared/phone';
import { failedWith } from '../lib/api';
import { newId } from '../lib/id';
import { useRemote } from '../lib/remote';
import { go } from '../lib/router';
import { useSubmit } from '../lib/submit';
import { device } from '../lib/storage';
import { linksAreLocal, sharedTrackLink } from '../lib/links';
import { useSession } from '../state/app';
import { useLanguage, useT } from '../state/language';
import { useToast } from '../state/toast';
import { ChatBubble } from '../ui/ChatBubble';
import { ConfirmDialog, Empty, LanguagePicker, Row, Sheet, Tip } from '../ui/common';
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

/**
 * Satu pintu untuk nota: lihat isinya, lalu kirim atau cetak. Nomor toko tersambung = server yang mengirim, lengkap
 * dengan gambar QRIS; selain itu WhatsApp di perangkat ini dibuka dengan teksnya.
 */
export function NotaDialog({ order, customer, printing, onClose }: { order: OrderDto; customer: CustomerDto; printing?: boolean; onClose: () => void }) {
  const { boot, branch, now, contacted, f, call, keep, online, isOwner } = useSession();
  const { tags } = useDisplay();
  const { t } = useLanguage();
  const { notify, notifyError } = useToast();
  const reviving = useSubmit();
  const [lang, setLang] = useState<Lang>(boot.shop.noteLang);
  const [paper, setPaper] = useState<PaperWidth>(() => PAPER_WIDTHS.find((w) => w === device.get('paper')) ?? 58);
  const [method, setMethod] = useState<PayMethod>('cash');
  const [busy, setBusy] = useState(false);
  const [sentNote, setSentNote] = useState<string | null>(null);
  const [askAgain, setAskAgain] = useState<'phone' | 'server' | null>(null);
  const eventId = useRef(newId());
  const openedOffline = useRef(false);
  const gateway = boot.shop.waGateway && online;
  const { data: wa, failure: waFailure, put: putWa } = useRemote<WaStatusDto>(gateway ? '/whatsapp' : null);
  const waState = waFailure === null ? wa?.state : 'down';
  const [refused, setRefused] = useState(false);
  const viaShop = gateway && !refused && waState === 'connected';
  const bill = dynamicQris(boot.shop.qrisStatic, dueOf(order));
  // Pesanan baru mengikuti pilihan saat dibuat. Pesanan lama masih boleh dipilih di sini.
  const plannedLater = order.payMethod === 'qris' && order.qrisWhen === 'later';
  const legacy = order.payMethod == null;
  const payload = plannedLater || (legacy && (gateway || method === 'qris')) ? bill : '';
  const { svg } = useQrisSvg(bill);
  const facts = { order, customer, branch, shopName: boot.shop.name, demo: boot.shop.demo, lang, now, track: sharedTrackLink(order.track), tags };
  const nota = buildNota({ ...facts, qris: payload ? 'link' : undefined });
  const phoneNota = buildNota({ ...facts, qris: bill ? 'phone' : undefined });
  const { print, content } = usePrintNota(nota, lang, paper, payload ? svg : '');
  // Dibuka lewat tombol Cetak: dialog cetaknya langsung muncul begitu QR-nya siap.
  const printed = useRef(!printing);
  useEffect(() => {
    if (printed.current || (payload && !svg)) return;
    printed.current = true;
    void print();
  });
  // WhatsApp toko putus atau menolak: cara cadangannya chat biasa dari perangkat ini. Yang datang untuk mencetak tidak dihalangi.
  const [aside, setAside] = useState(!!printing);
  const broken = !aside && (refused || (gateway && (waState === 'lost' || waState === 'down')));
  const revive = () =>
    void reviving.submit(async () => {
      try {
        const next = await call<WaStatusDto>('POST', '/settings/whatsapp/reconnect', {}, 60_000);
        if (next.state !== 'connected') return go('/settings/whatsapp');
        putWa(next);
        setRefused(false);
        notify(t.whatsapp.nowConnected);
      } catch (error) {
        notifyError(error);
      }
    });
  const number = waNumber(customer.phone);
  const canFix = order.stage !== 'picked_up' && !order.cancelledAt;

  // Jika jawaban gateway hilang, pesan pertama mungkin tetap sampai. Cek juga riwayat setelah layar dibuka ulang.
  const checkPhone = refused || openedOffline.current || order.events.some((e) => e.kind === 'contacted' && e.data.about === 'nota');
  const noteOpened = () => {
    openedOffline.current = true;
    contacted(order, 'nota');
    setSentNote(t.nota.opened);
    setAside(true);
  };
  const openPhone = () => {
    if (!number) return;
    window.open(waLink(number, notaText(phoneNota, lang)), '_blank', 'noopener,noreferrer');
    noteOpened();
  };
  const send = async (again: boolean) => {
    if (busy || !number) return;
    setBusy(true);
    try {
      if (!online || (gateway && !viaShop)) {
        if (checkPhone) setAskAgain('phone');
        else openPhone();
        return;
      }
      const id = again ? newId() : eventId.current;
      eventId.current = id;
      const result = await call<NotaSendDto>('POST', `/branches/${branch.id}/orders/${order.id}/nota`, {
        eventId: id,
        lang,
        qris: !!bill,
        ...(again ? { again: true } : {}),
      }, 60_000);
      await keep({ orders: [result.order], customers: [result.customer] });
      if (result.status === 'already') {
        setAskAgain('server');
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
      if (failedWith(error, 'WHATSAPP_OFFLINE')) setRefused(true);
      else notifyError(error);
    } finally {
      setBusy(false);
    }
  };

  const confirmAgain = (
    <ConfirmDialog
      open={askAgain !== null}
      danger={false}
      title={t.nota.againTitle}
      confirmLabel={t.nota.sendAgain}
      stayLabel={t.common.dontCancel}
      onClose={() => setAskAgain(null)}
      onConfirm={() => (askAgain === 'phone' ? openPhone() : void send(true))}
    >
      {t.nota.againBody}
    </ConfirmDialog>
  );

  if (broken && number)
    return (
      <Sheet
        page
        title={t.nota.title}
        onClose={() => {
          setAside(true);
        }}
        footer={
          <Tip title={t.nota.sendTip}>
            <Button
              fullWidth
              variant="contained"
              color="success"
              size="large"
              startIcon={<Send />}
              href={waLink(number, notaText(phoneNota, lang))}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(event) => {
                if (!checkPhone) return noteOpened();
                event.preventDefault();
                setAskAgain('phone');
              }}
            >
              {t.nota.sendHere}
            </Button>
          </Tip>
        }
      >
        {confirmAgain}
        <Alert severity="error" icon={<LinkOff />} role="alert">
          <b>{t.nota.brokenTitle}</b>
          <br />
          {t.nota.brokenBody}
        </Alert>
        <Empty art="offline" title={t.nota.otherWay} body={phoneNota.qrisLine ? t.nota.otherWayLink : t.nota.otherWayBody}>
          {isOwner && (
            <Tip title={t.whatsapp.reconnectTip}>
              <Button fullWidth variant="outlined" size="large" startIcon={<LinkIcon />} loading={reviving.busy} loadingPosition="start" onClick={revive}>
                {t.whatsapp.reconnect}
              </Button>
            </Tip>
          )}
        </Empty>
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
              {[sentNote ?? (viaShop ? t.nota.to(number) : t.nota.sendHint(number)), ...(phoneNota.qrisLine && !viaShop && !sentNote ? [t.nota.sendQrisHint] : [])].join(' ')}
            </Typography>
            <Tip title={viaShop ? t.nota.gatewayTip : t.nota.sendTip}>
              <Button fullWidth variant="contained" color="success" size="large" startIcon={viaShop ? <Send /> : <WhatsApp />} loading={busy || (gateway && !wa && waFailure === null)} loadingPosition="start" onClick={() => void send(false)}>
                {viaShop ? t.nota.sendShop : gateway ? t.nota.sendHere : t.nota.send}
              </Button>
            </Tip>
            {confirmAgain}
          </>
        ) : (
          <Alert severity="error">
            {t.nota.badNumber(customer.phone)}
            {canFix && ` ${t.nota.badNumberFix}`}
          </Alert>
        )
      }
    >
      {legacy && !gateway && bill && (
        <Box sx={{ mb: 2 }}>
          <Typography variant="body2" sx={{ fontWeight: 700, mb: 0.5 }}>
            {t.nota.payMethod}
          </Typography>
          <MethodPicker value={method} onChange={setMethod} label={t.nota.payMethod} />
        </Box>
      )}
      {viaShop ? (
        <ChatBubble text={notaText(buildNota({ ...facts, qris: bill ? 'image' : undefined }), lang)} lang={lang} qr={bill ? svg : ''} caption={t.nota.qrisPanel(f.money(dueOf(order)))} label={t.nota.chatPreview} />
      ) : (
        <Receipt nota={nota} lang={lang} extra={payload ? <QrisPicture payload={payload} money={f.money} /> : undefined} />
      )}
      {wa?.state === 'none' && isOwner && (
        <Box sx={{ mt: 2 }}>
          <Row tip={t.guide.whatsappHint} icon={<WhatsApp />} tint="green" title={t.guide.whatsapp} sub={t.guide.whatsappHint} href="#/settings/whatsapp" />
        </Box>
      )}
      {(viaShop ? bill : payload) && (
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


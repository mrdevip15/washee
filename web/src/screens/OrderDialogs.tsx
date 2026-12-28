import PrintOutlined from '@mui/icons-material/PrintOutlined';
import WhatsApp from '@mui/icons-material/WhatsApp';
import { Alert, Box, Button, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useEffect, useRef, useState } from 'react';
import type { CustomerDto, NotaSendDto, OrderDto } from '../../../shared/api';
import { PAY_METHODS, type Lang, type OrderPayMethod, type PayMethod } from '../../../shared/domain';
import { dueOf, owedBackOf } from '../../../shared/money';
import { buildNota, contactKind, notaText, readyText } from '../../../shared/nota';
import { dynamicQris, isStaticQris } from '../../../shared/qris';
import { waLink, waNumber } from '../../../shared/phone';
import { tagText } from '../../../shared/temp-code';
import { failedWith } from '../lib/api';
import { newId } from '../lib/id';
import { device } from '../lib/storage';
import { linksAreLocal, sharedTrackLink } from '../lib/links';
import { useSession } from '../state/app';
import { useLanguage, useT } from '../state/language';
import { useToast } from '../state/toast';
import { ConfirmDialog, LanguagePicker, Sheet, Tip } from '../ui/common';
import { MoneyField } from '../ui/MoneyField';
import { PAPER_WIDTHS, usePrintNota, type PaperWidth } from '../ui/PrintNota';
import { QrisCode } from '../ui/QrisCode';
import { QrisPicture, useQrisSvg } from '../ui/QrisPicture';
import { Receipt } from '../ui/Receipt';

interface MethodPickerProps<M extends OrderPayMethod> {
  value: M;
  onChange: (method: M) => void;
  label: string;
  /** Saldo pelanggan, bila boleh dipakai di sini. */
  extra?: Exclude<M, PayMethod>[];
  /** Daftar tetap. Tanpa ini, pemilih memakai tunai, transfer, dan QRIS, plus extra. */
  only?: readonly M[];
}

export function MethodPicker<M extends OrderPayMethod = PayMethod>({ value, onChange, label, extra = [], only }: MethodPickerProps<M>) {
  const t = useT();
  const choices = only ?? ([...PAY_METHODS, ...extra] as M[]);
  return (
    <ToggleButtonGroup exclusive fullWidth color="primary" value={value} onChange={(_, v: M | null) => v && onChange(v)} aria-label={label} sx={{ '& .MuiToggleButton-root': { px: 0.5 } }}>
      {choices.map((m) => (
        <ToggleButton key={m} value={m}>
          {t.payMethods[m]}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}

/** Selama `hold`, tetap memakai isi sebelumnya. */
function useHeld<T>(live: T, hold: boolean): T {
  const [held, setHeld] = useState(live);
  if (!hold && held !== live) setHeld(live);
  return hold ? held : live;
}

/**
 * Menyimpan catatan uang. Yang baru dicatat langsung ikut terhitung di layar, padahal server masih bisa menolaknya; jadi
 * selama `busy` lembarnya tetap terbuka dengan angka sebelumnya. Bila ditolak, keadaan terbaru diambil sebelum ditutup.
 */
function useMoneySave(onClose: () => void) {
  const { save, refresh } = useSession();
  const t = useT();
  const { notify, notifyError } = useToast();
  const [busy, setBusy] = useState(false);
  const run = async (item: Parameters<typeof save>[0], done: string) => {
    setBusy(true);
    try {
      const { queued } = await save(item);
      notify(queued ? `${done} ${t.sync.savedHere}` : done);
      onClose();
    } catch (error) {
      notifyError(error);
      if (failedWith(error, 'PAYMENT_TOO_LARGE', 'REFUND_TOO_LARGE', 'ORDER_CLOSED', 'BALANCE_TOO_LOW')) {
        await refresh().catch(() => {});
        onClose();
      } else setBusy(false);
    }
  };
  return { run, busy };
}

/** Uangnya sudah diurus dari perangkat lain, jadi tidak ada lagi yang bisa dicatat di lembar ini. */
function useCloseWhen(settled: boolean, onClose: () => void) {
  useEffect(() => {
    if (settled) onClose();
  }, [settled, onClose]);
}

export function PayDialog({ order: live, balance: liveBalance, onClose }: { order: OrderDto; balance: number; onClose: () => void }) {
  const { f } = useSession();
  const t = useT();
  const { run, busy } = useMoneySave(onClose);
  const order = useHeld(live, busy);
  const balance = useHeld(liveBalance, busy);
  const due = dueOf(order);
  useCloseWhen(due === 0, onClose);
  const [id] = useState(newId);
  const [method, setMethod] = useState<OrderPayMethod>(live.payMethod ?? 'cash');
  const [amount, setAmount] = useState(String(due));
  const [cash, setCash] = useState('');

  const value = Number(amount) || 0;
  const received = Number(cash) || 0;
  const short = method === 'cash' && !!cash && received < value;
  const over = value > due ? t.pay.tooMuch : method === 'balance' && value > balance ? t.errors.BALANCE_TOO_LOW : null;
  const valid = value > 0 && !over && !short;
  const pick = (next: OrderPayMethod) => {
    setMethod(next);
    if (next === 'balance') setAmount(String(Math.min(due, balance)));
  };
  // Uang pas dan pembulatan ke lembaran yang biasa dipakai.
  const quick = [...new Set([value, Math.ceil(value / 50_000) * 50_000, Math.ceil(value / 100_000) * 100_000])].filter(Boolean);

  return (
    <Sheet
      form
      title={t.pay.title(tagText(order))}
      onClose={onClose}
      footer={
        <Button
          fullWidth
          variant="contained"
          size="large"
          disabled={!valid}
          loading={busy}
          onClick={() => void run({ orderId: order.id, id, op: { kind: 'pay', body: { method, customerId: order.customerId, amount: value } } }, t.pay.recorded(f.money(value)))}
          sx={{ minHeight: 56 }}
        >
          {t.pay.record(f.money(value))}
        </Button>
      }
    >
      <Stack spacing={2}>
        <Typography>
          {t.pay.due} <b>{f.money(due)}</b>
        </Typography>
        <MethodPicker value={method} onChange={pick} label={t.pay.method} only={['cash', 'qris', 'balance']} />
        <MoneyField label={t.pay.amount} value={amount} onValue={setAmount} error={!!over} helperText={over ?? ' '} />
        {method === 'cash' && (
          <>
            <MoneyField label={t.pay.cashReceived} value={cash} onValue={setCash} error={short} helperText={short ? t.pay.cashShort : ' '} />
            <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap' }}>
              {quick.map((q) => (
                <Button key={q} variant="outlined" onClick={() => setCash(String(q))}>
                  {f.money(q)}
                </Button>
              ))}
            </Stack>
            {received > value && value > 0 && (
              <Alert severity="success">
                {t.pay.change} <b>{f.money(received - value)}</b>
              </Alert>
            )}
          </>
        )}
        {method === 'qris' && <QrisCode amount={value} />}
        {method === 'balance' && <Alert severity="info">{t.pay.balanceHint(f.money(balance), f.money(Math.max(0, balance - value)))}</Alert>}
        {method === 'transfer' && <Alert severity="info">{t.pay.transferHint}</Alert>}
      </Stack>
    </Sheet>
  );
}

/** Pengembalian uang: catatan baru, pembayaran lamanya tidak disentuh. */
export function RefundDialog({ order: live, onClose }: { order: OrderDto; onClose: () => void }) {
  const { f } = useSession();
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
      title={t.refund.title(tagText(order))}
      onClose={onClose}
      footer={
        <Button
          fullWidth
          variant="contained"
          size="large"
          disabled={!value || tooMuch}
          loading={busy}
          onClick={() => void run({ orderId: order.id, id, op: { kind: 'refund', body: { method, customerId: order.customerId, amount: value, reason: reason.trim() } } }, t.refund.recorded(f.money(value)))}
          sx={{ minHeight: 56 }}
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
        <MoneyField label={t.refund.amount} value={amount} onValue={setAmount} error={tooMuch} helperText={tooMuch ? t.errors.REFUND_TOO_LARGE : ' '} />
        <TextField label={t.refund.reason} value={reason} onChange={(e) => setReason(e.target.value)} fullWidth slotProps={{ htmlInput: { maxLength: 200 } }} />
        {method === 'balance' && <Alert severity="info">{t.refund.toBalance}</Alert>}
        {!back && value > 0 && !tooMuch && <Alert severity="info">{t.refund.reopens(f.money(value))}</Alert>}
      </Stack>
    </Sheet>
  );
}

/** Tombol yang membuka chat WhatsApp dengan teks sudah terisi. Staf sendiri yang menekan kirim. */
function WhatsAppButton({ customer, text, tip, onOpen, canFix, share, note }: { customer: CustomerDto; text: string; tip: string; onOpen: () => void; canFix: boolean; share?: () => Promise<File | null>; note?: string }) {
  const t = useT();
  const number = waNumber(customer.phone);
  const [busy, setBusy] = useState(false);
  if (!number)
    return (
      <Alert severity="error">
        {t.nota.badNumber(customer.phone)}
        {canFix && ` ${t.nota.badNumberFix}`}
      </Alert>
    );
  const openShare = async () => {
    onOpen();
    if (!share) return;
    setBusy(true);
    try {
      const file = await share();
      const data = file ? { files: [file], text } : null;
      if (data && navigator.canShare?.(data)) {
        await navigator.share(data);
        return;
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
    } finally {
      setBusy(false);
    }
    window.open(waLink(number, text), '_blank', 'noopener,noreferrer');
  };
  return (
    <>
      <Tip title={tip}>
        {share ? (
          <Button fullWidth variant="contained" size="large" startIcon={<WhatsApp />} loading={busy} onClick={() => void openShare()} sx={{ minHeight: 56 }}>
            {t.nota.send}
          </Button>
        ) : (
          <Button fullWidth variant="contained" size="large" startIcon={<WhatsApp />} href={waLink(number, text)} target="_blank" rel="noopener noreferrer" onClick={onOpen} sx={{ minHeight: 56 }}>
            {t.nota.send}
          </Button>
        )}
      </Tip>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1, textAlign: 'center' }}>
        {t.nota.sendHint(number)}
      </Typography>
      {note && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, textAlign: 'center' }}>
          {note}
        </Typography>
      )}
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
  const t = useT();
  const [lang, setLang] = useState<Lang>(boot.shop.noteLang);
  // Jenis pesannya tidak berganti di tengah jalan hanya karena chat-nya baru dibuka.
  const [about] = useState(() => contactKind(order));
  const text = readyText({ order, customer, branch, shopName: boot.shop.name, demo: boot.shop.demo, lang, track: sharedTrackLink(order.track) }, about);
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
export function NotaDialog({ order, customer, onClose }: { order: OrderDto; customer: CustomerDto; onClose: () => void }) {
  const { boot, branch, now, contacted, f, call, keep, online } = useSession();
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
  const nota = buildNota({ order, customer, branch, shopName: boot.shop.name, demo: boot.shop.demo, lang, now, track: sharedTrackLink(order.track), qris: !!payload });
  const { print, content } = usePrintNota(nota, lang, paper, svg);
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
      notifyError(error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      title={t.nota.title}
      onClose={onClose}
      footer={
        number ? (
          <>
            <Tip title={boot.shop.waGateway ? t.nota.gatewayTip : t.nota.sendTip}>
              <Button fullWidth variant="contained" size="large" startIcon={<WhatsApp />} loading={busy} onClick={() => void send(false)} sx={{ minHeight: 56 }}>
                {t.nota.send}
              </Button>
            </Tip>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1, textAlign: 'center' }}>
              {boot.shop.waGateway ? t.nota.gatewayHint(number) : t.nota.sendHint(number)}
            </Typography>
            {sentNote && (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, textAlign: 'center' }}>
                {sentNote}
              </Typography>
            )}
            {payload && (
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, textAlign: 'center' }}>
                {t.nota.sendQrisHint}
              </Typography>
            )}
            <ConfirmDialog open={askAgain} danger={false} title={t.nota.againTitle} confirmLabel={t.nota.sendAgain} onClose={() => setAskAgain(false)} onConfirm={() => void send(true)}>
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
      <LanguageChoice lang={lang} onChange={setLang} label={t.nota.language} />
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

      <Typography variant="body2" sx={{ fontWeight: 700, mt: 3, mb: 0.5 }}>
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
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
        {t.print.hint}
      </Typography>
      {content}
    </Sheet>
  );
}


import PrintOutlined from '@mui/icons-material/PrintOutlined';
import WhatsApp from '@mui/icons-material/WhatsApp';
import { Alert, Box, Button, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import type { CustomerDto, OrderDto } from '../../../shared/api';
import { PAY_METHODS, type Lang, type OrderPayMethod, type PayMethod } from '../../../shared/domain';
import { dueOf, owedBackOf } from '../../../shared/money';
import { buildNota, contactKind, notaText, readyText } from '../../../shared/nota';
import { waLink, waNumber } from '../../../shared/phone';
import { tagText } from '../../../shared/temp-code';
import { failedWith } from '../lib/api';
import { newId } from '../lib/id';
import { device } from '../lib/storage';
import { linksAreLocal, sharedTrackLink } from '../lib/links';
import { useSession } from '../state/app';
import { useLanguage, useT } from '../state/language';
import { useToast } from '../state/toast';
import { LanguagePicker, Sheet, Tip } from '../ui/common';
import { MoneyField } from '../ui/MoneyField';
import { PAPER_WIDTHS, usePrintNota, type PaperWidth } from '../ui/PrintNota';
import { Receipt } from '../ui/Receipt';

interface MethodPickerProps<M extends OrderPayMethod> {
  value: M;
  onChange: (method: M) => void;
  label: string;
  /** Saldo pelanggan, bila boleh dipakai di sini. */
  extra?: Exclude<M, PayMethod>[];
}

export function MethodPicker<M extends OrderPayMethod = PayMethod>({ value, onChange, label, extra = [] }: MethodPickerProps<M>) {
  const t = useT();
  return (
    <ToggleButtonGroup exclusive fullWidth color="primary" value={value} onChange={(_, v: M | null) => v && onChange(v)} aria-label={label} sx={{ '& .MuiToggleButton-root': { px: 0.5 } }}>
      {([...PAY_METHODS, ...extra] as M[]).map((m) => (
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
  const [method, setMethod] = useState<OrderPayMethod>('cash');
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
        <MethodPicker value={method} onChange={pick} label={t.pay.method} extra={balance > 0 ? ['balance'] : []} />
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
        {method !== 'cash' && <Alert severity="info">{method === 'balance' ? t.pay.balanceHint(f.money(balance), f.money(Math.max(0, balance - value))) : method === 'qris' ? t.pay.qrisHint : t.pay.transferHint}</Alert>}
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
      <Tip title={tip}>
        <Button fullWidth variant="contained" size="large" startIcon={<WhatsApp />} href={waLink(number, text)} target="_blank" rel="noopener noreferrer" onClick={onOpen} sx={{ minHeight: 56 }}>
          {t.nota.send}
        </Button>
      </Tip>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1, textAlign: 'center' }}>
        {t.nota.sendHint(number)}
      </Typography>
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
  const { boot, branch, now, contacted } = useSession();
  const { t } = useLanguage();
  const [lang, setLang] = useState<Lang>(boot.shop.noteLang);
  const [paper, setPaper] = useState<PaperWidth>(() => PAPER_WIDTHS.find((w) => w === device.get('paper')) ?? 58);
  const nota = buildNota({ order, customer, branch, shopName: boot.shop.name, demo: boot.shop.demo, lang, now, track: sharedTrackLink(order.track) });
  const { print, content } = usePrintNota(nota, lang, paper);

  return (
    <Sheet
      title={t.nota.title}
      onClose={onClose}
      footer={<WhatsAppButton customer={customer} text={notaText(nota, lang)} tip={t.nota.sendTip} onOpen={() => contacted(order, 'nota')} canFix={order.stage !== 'picked_up' && !order.cancelledAt} />}
    >
      <LanguageChoice lang={lang} onChange={setLang} label={t.nota.language} />
      <Receipt nota={nota} lang={lang} />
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


import PrintOutlined from '@mui/icons-material/PrintOutlined';
import WhatsApp from '@mui/icons-material/WhatsApp';
import { Alert, Box, Button, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useState, type ReactNode } from 'react';
import type { CustomerDto, OrderDto } from '../../../shared/api';
import { PAY_METHODS, type Lang, type PayMethod } from '../../../shared/domain';
import { dueOf, owedBackOf } from '../../../shared/money';
import { buildNota, contactKind, notaText, readyText } from '../../../shared/nota';
import { waLink, waNumber } from '../../../shared/phone';
import { tagText } from '../../../shared/temp-code';
import { failedWith } from '../lib/api';
import { newId } from '../lib/id';
import { device } from '../lib/storage';
import { useSession } from '../state/app';
import { useLanguage, useT } from '../state/language';
import { useToast } from '../state/toast';
import { LanguagePicker, Sheet, Tip } from '../ui/common';
import { MoneyField } from '../ui/MoneyField';
import { PAPER_WIDTHS, usePrintNota, type PaperWidth } from '../ui/PrintNota';
import { condensed } from '../ui/theme';

export function MethodPicker({ value, onChange, label }: { value: PayMethod; onChange: (method: PayMethod) => void; label: string }) {
  const t = useT();
  return (
    <ToggleButtonGroup exclusive fullWidth color="primary" value={value} onChange={(_, v: PayMethod | null) => v && onChange(v)} aria-label={label}>
      {PAY_METHODS.map((m) => (
        <ToggleButton key={m} value={m}>
          {t.payMethods[m]}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}

/** Menyimpan catatan uang; bila server menolak, tampilkan keadaan terbaru sebelum mencatat lagi. */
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
      setBusy(false);
      if (failedWith(error, 'PAYMENT_TOO_LARGE', 'REFUND_TOO_LARGE', 'ORDER_CLOSED')) {
        await refresh().catch(() => {});
        onClose();
      }
    }
  };
  return { run, busy };
}

export function PayDialog({ order, onClose }: { order: OrderDto; onClose: () => void }) {
  const { f } = useSession();
  const t = useT();
  const { run, busy } = useMoneySave(onClose);
  const due = dueOf(order);
  const [id] = useState(newId);
  const [method, setMethod] = useState<PayMethod>('cash');
  const [amount, setAmount] = useState(String(due));
  const [cash, setCash] = useState('');

  const value = Number(amount) || 0;
  const received = Number(cash) || 0;
  const short = method === 'cash' && !!cash && received < value;
  const valid = value > 0 && value <= due && !short;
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
          onClick={() => void run({ orderId: order.id, id, op: { kind: 'pay', body: { method, amount: value } } }, t.pay.recorded(f.money(value)))}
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
        <MethodPicker value={method} onChange={setMethod} label={t.pay.method} />
        <MoneyField label={t.pay.amount} value={amount} onValue={setAmount} error={value > due} helperText={value > due ? t.pay.tooMuch : ' '} />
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
        {method !== 'cash' && <Alert severity="info">{method === 'qris' ? t.pay.qrisHint : t.pay.transferHint}</Alert>}
      </Stack>
    </Sheet>
  );
}

/** Pengembalian uang: catatan baru, pembayaran lamanya tidak disentuh. */
export function RefundDialog({ order, onClose }: { order: OrderDto; onClose: () => void }) {
  const { f } = useSession();
  const t = useT();
  const { run, busy } = useMoneySave(onClose);
  const back = owedBackOf(order);
  const [id] = useState(newId);
  const [method, setMethod] = useState<PayMethod>('cash');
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
          onClick={() => void run({ orderId: order.id, id, op: { kind: 'refund', body: { method, amount: value, reason: reason.trim() } } }, t.refund.recorded(f.money(value)))}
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
        <MethodPicker value={method} onChange={setMethod} label={t.refund.method} />
        <MoneyField label={t.refund.amount} value={amount} onValue={setAmount} error={tooMuch} helperText={tooMuch ? t.errors.REFUND_TOO_LARGE : ' '} />
        <TextField label={t.refund.reason} value={reason} onChange={(e) => setReason(e.target.value)} fullWidth slotProps={{ htmlInput: { maxLength: 200 } }} />
        {!back && value > 0 && !tooMuch && <Alert severity="info">{t.refund.reopens(f.money(value))}</Alert>}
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
  const text = readyText({ order, customer, branch, shopName: boot.shop.name, demo: boot.shop.demo, lang }, about);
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
  const nota = buildNota({ order, customer, branch, shopName: boot.shop.name, demo: boot.shop.demo, lang, now });
  const { print, content } = usePrintNota(nota, lang, paper);

  return (
    <Sheet
      title={t.nota.title}
      onClose={onClose}
      footer={<WhatsAppButton customer={customer} text={notaText(nota, lang)} tip={t.nota.sendTip} onOpen={() => contacted(order, 'nota')} canFix={order.stage !== 'picked_up' && !order.cancelledAt} />}
    >
      <LanguageChoice lang={lang} onChange={setLang} label={t.nota.language} />
      <div className="receipt" lang={lang}>
        <Box sx={{ textAlign: 'center' }}>
          <Typography variant="h2">{nota.shopName}</Typography>
          <Typography variant="body2">{nota.address}</Typography>
          {nota.demoMark && (
            <Typography variant="body2" sx={{ fontWeight: 800, color: 'error.main' }}>
              {nota.demoMark}
            </Typography>
          )}
          <Typography sx={{ fontFamily: condensed, fontWeight: 700, fontSize: '3.2rem', lineHeight: 1.1, mt: 0.5 }}>{nota.tag}</Typography>
          {nota.tagPending && <Typography variant="body2">{nota.tagPending}</Typography>}
        </Box>
        <Typography sx={{ textAlign: 'center', fontWeight: 700, overflowWrap: 'anywhere' }}>{nota.greeting}</Typography>
        <hr />
        <Box sx={{ fontSize: '0.875rem' }}>
          {nota.dates.map((d) => (
            <Row key={d.label} label={d.label} value={d.value} />
          ))}
        </Box>
        <hr />
        <b>{nota.servicesTitle}</b>
        {nota.services.map((s, i) => (
          <Row
            key={i}
            label={
              <>
                {s.label}
                <br />
                <small>{s.detail}</small>
              </>
            }
            value={s.amount}
          />
        ))}
        {nota.contents && (
          <>
            <hr />
            <Row strong label={nota.contents.title} value={nota.contents.total} />
            {nota.contents.rows.map((c) => (
              <Row key={c.label} label={c.label} value={c.qty} />
            ))}
          </>
        )}
        <hr />
        <Row strong label={nota.total.label} value={nota.total.value} />
        {nota.paid.map((p) => (
          <Row key={p.label} label={p.label} value={p.value} />
        ))}
        <Row strong label={nota.balance.label} value={nota.balance.value} />
        <hr />
        <Typography variant="body2" sx={{ textAlign: 'center' }}>
          {nota.thanks}
        </Typography>
      </div>
      {!nota.contents && (
        <Alert severity="info" sx={{ mt: 2 }}>
          {t.nota.notCounted}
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


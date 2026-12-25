import WhatsApp from '@mui/icons-material/WhatsApp';
import { Alert, Box, Button, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useState, type ReactNode } from 'react';
import type { CustomerDto, OrderDto } from '../../../shared/api';
import { PAY_METHODS, type Lang, type PayMethod } from '../../../shared/domain';
import { tagNumber } from '../../../shared/i18n';
import { buildNota, notaText } from '../../../shared/nota';
import { waLink, waNumber } from '../../../shared/phone';
import { failedWith } from '../lib/api';
import { newId } from '../lib/id';
import { useSession } from '../state/app';
import { useLanguage, useT } from '../state/language';
import { useToast } from '../state/toast';
import { LanguagePicker, Sheet, Tip } from '../ui/common';
import { MoneyField } from '../ui/MoneyField';
import { condensed } from '../ui/theme';

export function PayDialog({ order, onClose }: { order: OrderDto; onClose: () => void }) {
  const { pay, refresh, f } = useSession();
  const t = useT();
  const { notify, notifyError } = useToast();
  const due = order.total - order.paid;
  const [id] = useState(newId);
  const [method, setMethod] = useState<PayMethod>('cash');
  const [amount, setAmount] = useState(String(due));
  const [cash, setCash] = useState('');
  const [busy, setBusy] = useState(false);

  const value = Number(amount) || 0;
  const received = Number(cash) || 0;
  const short = method === 'cash' && !!cash && received < value;
  const valid = value > 0 && value <= due && !short;
  // Uang pas dan pembulatan ke lembaran yang biasa dipakai.
  const quick = [...new Set([value, Math.ceil(value / 50_000) * 50_000, Math.ceil(value / 100_000) * 100_000])].filter(Boolean);

  const record = async () => {
    setBusy(true);
    try {
      await pay(order, { id, method, amount: value });
      notify(t.pay.recorded(f.money(value)));
      onClose();
    } catch (error) {
      notifyError(error);
      if (failedWith(error, 'ID_CONFLICT', 'PAYMENT_TOO_LARGE', 'ORDER_CLOSED')) {
        // Tagihannya sudah berubah di server; tampilkan keadaan terbaru sebelum mencatat lagi.
        await refresh().catch(() => {});
        onClose();
      } else setBusy(false);
    }
  };

  return (
    <Sheet
      form
      title={t.pay.title(tagNumber(order.tagNo))}
      onClose={onClose}
      footer={
        <Button fullWidth variant="contained" size="large" disabled={!valid} loading={busy} onClick={() => void record()} sx={{ minHeight: 56 }}>
          {t.pay.record(f.money(value))}
        </Button>
      }
    >
      <Stack spacing={2}>
        <Typography>
          {t.pay.due} <b>{f.money(due)}</b>
        </Typography>
        <ToggleButtonGroup exclusive fullWidth color="primary" value={method} onChange={(_, v: PayMethod | null) => v && setMethod(v)} aria-label={t.pay.method}>
          {PAY_METHODS.map((m) => (
            <ToggleButton key={m} value={m}>
              {t.payMethods[m]}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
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

function Row({ label, value, strong }: { label: ReactNode; value: ReactNode; strong?: boolean }) {
  return (
    <div className="receipt-row" style={strong ? { fontWeight: 800 } : undefined}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}

/** Satu pintu untuk nota: lihat isinya, lalu buka WhatsApp dengan teks yang sama. Staf sendiri yang menekan kirim. */
export function NotaDialog({ order, customer, onClose }: { order: OrderDto; customer: CustomerDto; onClose: () => void }) {
  const { boot, branch, now } = useSession();
  const { t } = useLanguage();
  const [lang, setLang] = useState<Lang>(boot.shop.noteLang);
  const nota = buildNota({ order, customer, branch, shopName: boot.shop.name, demo: boot.shop.demo, lang, now });
  const number = waNumber(customer.phone);

  return (
    <Sheet
      title={t.nota.title}
      onClose={onClose}
      footer={
        number ? (
          <>
            <Tip title={t.nota.sendTip}>
              <Button fullWidth variant="contained" size="large" startIcon={<WhatsApp />} href={waLink(number, notaText(nota, lang))} target="_blank" rel="noopener noreferrer" sx={{ minHeight: 56 }}>
                {t.nota.send}
              </Button>
            </Tip>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1, textAlign: 'center' }}>
              {t.nota.sendHint(number)}
            </Typography>
          </>
        ) : (
          <Alert severity="error">
            {t.nota.badNumber(customer.phone)}
            {order.stage !== 'picked_up' && ` ${t.nota.badNumberFix}`}
          </Alert>
        )
      }
    >
      <Typography variant="body2" sx={{ fontWeight: 700, mb: 0.5 }}>
        {t.nota.language}
      </Typography>
      <Box sx={{ mb: 2 }}>
        <LanguagePicker value={lang} onChange={setLang} label={t.nota.language} />
      </Box>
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
        <Row label={nota.paid.label} value={nota.paid.value} />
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
    </Sheet>
  );
}

import { Alert, Button, Stack, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import type { OrderDto } from '../../../shared/api';
import { PAY_METHODS, type OrderPayMethod, type PayMethod } from '../../../shared/domain';
import { dueOf } from '../../../shared/money';
import { failedWith } from '../lib/api';
import { newId } from '../lib/id';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { useToast } from '../state/toast';
import { Sheet } from './common';
import { MoneyField } from './MoneyField';
import { useOrderName } from './orderName';
import { QrisCode } from './QrisCode';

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
export function useHeld<T>(live: T, hold: boolean): T {
  const [held, setHeld] = useState(live);
  if (!hold && held !== live) setHeld(live);
  return hold ? held : live;
}

/**
 * Menyimpan catatan uang. Yang baru dicatat langsung ikut terhitung di layar, padahal server masih bisa menolaknya; jadi
 * selama `busy` lembarnya tetap terbuka dengan angka sebelumnya. Bila ditolak, keadaan terbaru diambil sebelum ditutup.
 */
export function useMoneySave(onClose: () => void) {
  const { save, refresh } = useSession();
  const t = useT();
  const { notify, notifyError } = useToast();
  const [busy, setBusy] = useState(false);
  const run = async (item: Parameters<typeof save>[0], done: string): Promise<boolean> => {
    setBusy(true);
    try {
      const { queued } = await save(item);
      notify(queued ? `${done} ${t.sync.savedHere}` : done);
      onClose();
      return true;
    } catch (error) {
      notifyError(error);
      if (failedWith(error, 'PAYMENT_TOO_LARGE', 'REFUND_TOO_LARGE', 'ORDER_CLOSED', 'BALANCE_TOO_LOW')) {
        await refresh().catch(() => {});
        onClose();
      } else setBusy(false);
      return false;
    }
  };
  return { run, busy };
}

/** Uangnya sudah diurus dari perangkat lain, jadi tidak ada lagi yang bisa dicatat di lembar ini. */
export function useCloseWhen(settled: boolean, onClose: () => void) {
  useEffect(() => {
    if (settled) onClose();
  }, [settled, onClose]);
}

interface PayDialogProps {
  order: OrderDto;
  balance: number;
  /** Cara bayar yang sudah dipilih sebelum lembar ini terbuka. */
  start?: OrderPayMethod;
  onClose: () => void;
  /** Dipanggil setelah sisa tagihannya tercatat lunas. */
  onSettled?: () => void;
}

export function PayDialog({ order: live, balance: liveBalance, start, onClose, onSettled }: PayDialogProps) {
  const { f } = useSession();
  const nameOf = useOrderName();
  const t = useT();
  const { run, busy } = useMoneySave(onClose);
  const order = useHeld(live, busy);
  const balance = useHeld(liveBalance, busy);
  const due = dueOf(order);
  useCloseWhen(due === 0, onClose);
  const [id] = useState(newId);
  const [method, setMethod] = useState<OrderPayMethod>(start ?? live.payMethod ?? 'cash');
  const [amount, setAmount] = useState(String(start === 'balance' ? Math.min(due, liveBalance) : due));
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
      title={t.pay.title(nameOf(order))}
      onClose={onClose}
      footer={
        <Button
          fullWidth
          variant="contained"
          size="large"
          disabled={!valid}
          loading={busy}
          onClick={() =>
            void run({ orderId: order.id, id, op: { kind: 'pay', body: { method, customerId: order.customerId, amount: value } } }, t.pay.recorded(f.money(value))).then((ok) => {
              if (ok && value === due) onSettled?.();
            })
          }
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
        <MoneyField label={t.pay.amount} value={amount} onValue={setAmount} error={!!over} helperText={over ?? undefined} />
        {method === 'cash' && (
          <>
            <MoneyField label={t.pay.cashReceived} value={cash} onValue={setCash} error={short} helperText={short ? t.pay.cashShort : undefined} />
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

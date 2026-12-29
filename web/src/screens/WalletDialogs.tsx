/** Uang titipan, poin, dan paket seorang pelanggan. */
import { Alert, MenuItem, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import type { CustomerDetailDto, CustomerDto, PackageDto } from '../../../shared/api';
import type { PayMethod } from '../../../shared/domain';
import { localName } from '../../../shared/i18n';
import { newId } from '../lib/id';
import { buzz } from '../lib/motion';
import { useSubmit } from '../lib/submit';
import { useSession } from '../state/app';
import { useLanguage, useT } from '../state/language';
import { useToast } from '../state/toast';
import { Chips } from '../ui/Chips';
import { Facts } from '../ui/common';
import { FormSheet } from '../ui/FormSheet';
import { MoneyField } from '../ui/MoneyField';
import { QrisCode } from '../ui/QrisCode';
import { MethodPicker } from '../ui/PayDialog';
import { green } from '../ui/theme';

export type WalletAction = 'topup' | 'package' | 'redeem' | 'withdraw';
interface Props {
  customer: CustomerDto;
  onClose: () => void;
  onDone: (detail: CustomerDetailDto) => void;
}

/** Mengirim satu tindakan ke server; semuanya butuh sambungan karena menyentuh saldo yang ada di sana. */
function useWalletCall({ customer, onClose, onDone }: Props) {
  const { call, branch } = useSession();
  const { notify } = useToast();
  const state = useSubmit();
  const [id] = useState(newId);
  const send = (path: string, body: object, done: string) =>
    state.submit(async () => {
      onDone(await call<CustomerDetailDto>('POST', `/branches/${branch.id}/customers/${customer.id}/${path}`, { id, ...body }));
      notify(done);
      onClose();
    });
  return { ...state, id, send };
}

/** Nominal yang paling sering dititipkan. */
const PRESETS = [50_000, 100_000, 200_000];
const OTHER = 'other';

/** Isi saldo boleh saat sambungan putus: uangnya sudah diterima, dan ikut antre seperti pembayaran. */
export function TopUpDialog({ customer, onClose }: { customer: CustomerDto; onClose: () => void }) {
  const { f, save } = useSession();
  const t = useT();
  const { notify } = useToast();
  const { busy, failure, submit } = useSubmit();
  const [id] = useState(newId);
  const [preset, setPreset] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const [method, setMethod] = useState<PayMethod>('cash');
  const value = Number(preset === OTHER ? typed : preset) || 0;
  const run = () =>
    submit(async () => {
      const { queued } = await save({ orderId: customer.id, id, op: { kind: 'topup', body: { method, amount: value }, view: { name: customer.name } } });
      buzz();
      notify(queued ? t.wallet.pendingTopUp(f.money(value)) : t.wallet.toppedUp(f.money(value)));
      onClose();
    });
  return (
    <FormSheet title={t.wallet.topUp} action={t.wallet.topUpAction} busy={busy} failure={failure} blocked={!value} onSubmit={() => void run()} onClose={onClose}>
      <Chips label={t.wallet.amount} options={[...PRESETS.map((n) => ({ value: String(n), label: f.money(n) })), { value: OTHER, label: t.wallet.other }]} value={preset} onChange={setPreset} />
      {preset === OTHER && <MoneyField label={t.wallet.amount} value={typed} onValue={setTyped} />}
      <MethodPicker value={method} onChange={setMethod} label={t.pay.method} />
      <Facts rows={[{ label: customer.name, value: f.money(customer.balance) }, { label: t.wallet.becomes, value: f.money(customer.balance + value), color: green }]} />
      {method === 'qris' ? <QrisCode amount={value} /> : method !== 'cash' && <Alert severity="info">{t.pay.transferHint}</Alert>}
      <Typography variant="body2" color="textSecondary">
        {t.wallet.topUpHint}
      </Typography>
    </FormSheet>
  );
}

export function WithdrawDialog(props: Props) {
  const { customer, onClose } = props;
  const { f } = useSession();
  const t = useT();
  const { busy, failure, send } = useWalletCall(props);
  const [amount, setAmount] = useState(String(customer.balance));
  const [method, setMethod] = useState<PayMethod>('cash');
  const [reason, setReason] = useState('');
  const value = Number(amount) || 0;
  const tooMuch = value > customer.balance;
  return (
    <FormSheet
      confirm={{ title: t.wallet.withdrawAsk(f.money(value)), body: t.wallet.withdrawBody(customer.name, f.money(customer.balance - value)) }}
      title={t.wallet.withdrawTitle(customer.name)}
      action={t.wallet.withdrawAction(f.money(value))}
      busy={busy}
      failure={failure}
      blocked={!value || tooMuch}
      onSubmit={() => void send('withdrawals', { method, amount: value, reason: reason.trim() }, t.wallet.withdrawn(f.money(value)))}
      onClose={onClose}
    >
      <Typography>
        {t.wallet.balanceNow} <b>{f.money(customer.balance)}</b>
      </Typography>
      <MethodPicker value={method} onChange={setMethod} label={t.refund.method} />
      <MoneyField label={t.refund.amount} value={amount} onValue={setAmount} error={tooMuch} helperText={tooMuch ? t.errors.BALANCE_TOO_LOW : undefined} />
      <TextField label={t.refund.reason} value={reason} onChange={(e) => setReason(e.target.value)} fullWidth slotProps={{ htmlInput: { maxLength: 200 } }} />
    </FormSheet>
  );
}

export function RedeemDialog(props: Props) {
  const { customer, onClose } = props;
  const { boot, f } = useSession();
  const t = useT();
  const { rules } = boot;
  const { busy, failure, send } = useWalletCall(props);
  const [points, setPoints] = useState(String(customer.points));
  const value = Number(points) || 0;
  const amount = value * rules.pointValue;
  const problem = value > customer.points ? t.errors.POINTS_TOO_LOW : value > 0 && value < rules.redeemMin ? t.wallet.redeemMin(f.int(rules.redeemMin)) : null;
  return (
    <FormSheet
      title={t.wallet.redeemTitle(customer.name)}
      action={t.wallet.redeemAction(f.money(amount))}
      busy={busy}
      failure={failure}
      blocked={!value || !!problem}
      onSubmit={() => void send('redeem', { points: value, expectedAmount: amount }, t.wallet.redeemed(f.money(amount)))}
      onClose={onClose}
    >
      <Typography>{t.wallet.redeemRate(f.money(rules.pointValue))}</Typography>
      <TextField
        label={t.wallet.pointsToRedeem}
        value={points}
        onChange={(e) => setPoints(e.target.value.replace(/\D/g, '').slice(0, 9))}
        error={!!problem}
        helperText={problem ?? t.wallet.pointsOwned(f.int(customer.points))}
        fullWidth
        slotProps={{ htmlInput: { inputMode: 'numeric', autoComplete: 'off' } }}
      />
    </FormSheet>
  );
}

export function BuyPackageDialog(props: Props) {
  const { customer, onClose } = props;
  const { boot, f } = useSession();
  const { t, lang } = useLanguage();
  const { busy, failure, send } = useWalletCall(props);
  const plans = boot.plans.filter((p) => p.active);
  const [planId, setPlanId] = useState(plans[0]?.id ?? '');
  const [method, setMethod] = useState<PayMethod>('cash');
  const plan = plans.find((p) => p.id === planId);
  const service = boot.services.find((s) => s.id === plan?.serviceId);
  return (
    <FormSheet
      title={t.wallet.buyTitle(customer.name)}
      action={plan ? t.wallet.buyAction(f.money(plan.price)) : t.wallet.buy}
      busy={busy}
      failure={failure}
      blocked={!plan}
      onSubmit={() => plan && void send('packages', { planId, method, expectedPrice: plan.price }, t.wallet.bought(localName(plan, lang)))}
      onClose={onClose}
    >
      <TextField select label={t.wallet.plan} value={planId} onChange={(e) => setPlanId(e.target.value)} fullWidth>
        {plans.map((p) => (
          <MenuItem key={p.id} value={p.id} sx={{ whiteSpace: 'normal' }}>
            {localName(p, lang)} · {f.money(p.price)}
          </MenuItem>
        ))}
      </TextField>
      {plan && <Typography>{t.wallet.planLine(`${f.qty(plan.qtyCenti)} kg`, service ? localName(service, lang) : '', plan.validDays ? t.wallet.validDays(plan.validDays) : t.wallet.noExpiry)}</Typography>}
      <MethodPicker value={method} onChange={setMethod} label={t.pay.method} />
      {method === 'qris' && plan ? <QrisCode amount={plan.price} /> : method !== 'cash' && <Alert severity="info">{t.pay.transferHint}</Alert>}
    </FormSheet>
  );
}

/** Pelanggan mengembalikan sisa paketnya. Jumlah yang dikembalikan diputuskan toko. */
export function ClosePackageDialog({ owned, ...props }: Props & { owned: PackageDto }) {
  const { f } = useSession();
  const { t, lang } = useLanguage();
  const { busy, failure, send } = useWalletCall(props);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<PayMethod>('cash');
  const [reason, setReason] = useState('');
  const value = Number(amount) || 0;
  return (
    <FormSheet
      confirm={{ title: t.wallet.closeTitle(localName(owned, lang)), body: [t.wallet.closeBody(`${f.qty(owned.leftCenti)} kg`), value > 0 && t.wallet.closeRefund(f.money(value))].filter(Boolean).join(' ') }}
      title={t.wallet.closeSheet(localName(owned, lang))}
      action={t.wallet.close}
      busy={busy}
      failure={failure}
      onSubmit={() => void send(`packages/${owned.id}/close`, { method, amount: value, reason: reason.trim() }, t.wallet.closed)}
      onClose={props.onClose}
    >
      <Typography>{t.wallet.closeBody(`${f.qty(owned.leftCenti)} kg`)}</Typography>
      <MoneyField label={t.refund.amount} value={amount} onValue={setAmount} helperText={t.wallet.closeAmountHint} />
      {value > 0 && <MethodPicker value={method} onChange={setMethod} label={t.refund.method} />}
      <TextField label={t.refund.reason} value={reason} onChange={(e) => setReason(e.target.value)} fullWidth slotProps={{ htmlInput: { maxLength: 200 } }} />
    </FormSheet>
  );
}

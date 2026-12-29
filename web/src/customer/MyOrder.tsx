import AccountBalanceWallet from '@mui/icons-material/AccountBalanceWallet';
import EventBusyOutlined from '@mui/icons-material/EventBusyOutlined';
import LocalShipping from '@mui/icons-material/LocalShipping';
import { Button, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import type { PublicOrderDto, PublicTripDto } from '../../../shared/api';
import { isOpenTrip } from '../../../shared/domain';
import { dueOf } from '../../../shared/money';
import { newId } from '../lib/id';
import { useSubmit } from '../lib/submit';
import { useT } from '../state/language';
import { useToast } from '../state/toast';
import { ConfirmDialog, Row, Tip } from '../ui/common';
import { FormSheet } from '../ui/FormSheet';
import { ScheduleFields, type Schedule } from '../ui/ScheduleFields';
import { Notice } from '../ui/Screens';
import { OrderPage, toHome } from './parts';
import { useMine } from './state';

export function MyOrder({ id }: { id: string }) {
  const { my, f, now, orders, act } = useMine();
  const t = useT();
  const { notify, notifyError } = useToast();
  // ID-nya bertahan sampai berhasil, jadi menekan lagi setelah jawaban hilang tidak membayar dua kali.
  const [payment, setPayment] = useState(newId);
  const [asking, setAsking] = useState<'pay' | 'delivery' | PublicTripDto | null>(null);
  const [busy, setBusy] = useState(false);
  const order = orders.find((o) => o.id === id);
  if (!order) return <Notice title={t.my.orderMissing} body={t.my.emptyBody} action={t.my.toHome} onAction={toHome} />;

  const due = dueOf(order);
  const amount = Math.min(due, my.balance);
  const canDeliver = my.rules.bookingOpen && !order.cancelledAt && order.stage !== 'picked_up' && !order.trips.some((x) => x.kind === 'delivery' && isOpenTrip(x.status));
  const run = async (work: () => Promise<void>, done: string) => {
    setBusy(true);
    try {
      await work();
      notify(done);
    } catch (error) {
      notifyError(error);
    }
    setBusy(false);
  };
  const pay = () =>
    run(async () => {
      await act(`/orders/${id}/pay`, { id: payment, amount });
      setPayment(newId());
    }, t.my.paid(f.money(amount)));

  return (
    <>
      <OrderPage
        order={order}
        shop={my.shop}
        branch={my.branch}
        customerName={my.me.name}
        f={f}
        now={now}
        onBack={toHome}
        main={
          amount > 0 && (
            <Tip title={t.my.payTip}>
              <Button fullWidth variant="contained" size="large" startIcon={<AccountBalanceWallet />} loading={busy} onClick={() => setAsking('pay')}>
                {t.my.payBalance(f.money(amount))}
              </Button>
            </Tip>
          )
        }
        actions={canDeliver && <Row icon={<LocalShipping />} title={t.my.askDelivery} sub={t.my.askDeliveryTip} onClick={() => setAsking('delivery')} />}
        tripAction={(trip) =>
          trip.kind === 'delivery' &&
          trip.status === 'asked' && (
            <Tip title={t.my.withdrawTip}>
              <Button color="error" fullWidth startIcon={<EventBusyOutlined />} disabled={busy} onClick={() => setAsking(trip)} sx={{ mt: 0.5 }}>
                {t.my.withdraw}
              </Button>
            </Tip>
          )
        }
      />
      <ConfirmDialog open={asking === 'pay'} danger={false} title={t.my.payTitle(f.money(amount))} confirmLabel={t.my.payBalance(f.money(amount))} onClose={() => setAsking(null)} onConfirm={() => void pay()}>
        <Typography>{t.my.payBody(f.money(my.balance - amount))}</Typography>
        {due > amount && <Typography sx={{ mt: 1 }}>{t.my.payRest(f.money(due - amount))}</Typography>}
      </ConfirmDialog>
      <ConfirmDialog
        open={asking !== null && typeof asking === 'object'}
        title={t.my.withdrawTitle}
        confirmLabel={t.my.withdraw}
        onClose={() => setAsking(null)}
        onConfirm={() => asking !== null && typeof asking === 'object' && void run(() => act(`/trips/${asking.id}/cancel`), t.my.withdrawn)}
      >
        {t.my.withdrawBody}
      </ConfirmDialog>
      {asking === 'delivery' && <AskDelivery order={order} onClose={() => setAsking(null)} />}
    </>
  );
}

function AskDelivery({ order, onClose }: { order: PublicOrderDto; onClose: () => void }) {
  const { my, f, now, act } = useMine();
  const t = useT();
  const { notify } = useToast();
  const { busy, failure, submit } = useSubmit();
  const [id] = useState(newId);
  const [address, setAddress] = useState(my.me.address);
  const [when, setWhen] = useState<Schedule>({ day: null, slot: null });
  const send = () =>
    submit(async () => {
      await act(`/orders/${order.id}/delivery`, { id, address: address.trim(), ...when });
      notify(t.my.asked);
      onClose();
    });
  return (
    <FormSheet title={t.my.askDelivery} action={t.my.sendAsk} busy={busy} failure={failure} blocked={!address.trim() || !when.day || !when.slot} onSubmit={() => void send()} onClose={onClose}>
      <Typography color="textSecondary" sx={{ fontSize: '0.875rem' }}>
        {my.rules.tripFee ? t.booking.perTrip(f.money(my.rules.tripFee)) : t.booking.freeTrip} {t.my.askDeliveryHint}
      </Typography>
      <ScheduleFields value={when} onChange={setWhen} now={now} timezone={my.branch.timezone} />
      <TextField label={t.booking.address} value={address} onChange={(e) => setAddress(e.target.value)} placeholder={t.booking.addressHint} fullWidth multiline slotProps={{ htmlInput: { maxLength: 200, autoComplete: 'street-address' } }} />
    </FormSheet>
  );
}

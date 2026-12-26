import ArrowBack from '@mui/icons-material/ArrowBack';
import AccountBalanceWalletOutlined from '@mui/icons-material/AccountBalanceWalletOutlined';
import EventBusyOutlined from '@mui/icons-material/EventBusyOutlined';
import LocalShippingOutlined from '@mui/icons-material/LocalShippingOutlined';
import { Button, Stack, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import type { PublicOrderDto, PublicTripDto } from '../../../shared/api';
import { isOpenTrip } from '../../../shared/domain';
import { dueOf } from '../../../shared/money';
import { tagText } from '../../../shared/temp-code';
import { newId } from '../lib/id';
import { go } from '../lib/router';
import { useSubmit } from '../lib/submit';
import { useT } from '../state/language';
import { useToast } from '../state/toast';
import { ConfirmDialog, IconAction, Tip } from '../ui/common';
import { FormSheet } from '../ui/FormSheet';
import { ScheduleFields, type Schedule } from '../ui/ScheduleFields';
import { Notice } from '../ui/Screens';
import { OrderPage } from './parts';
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
  if (!order) return <Notice title={t.my.orderMissing} body={t.my.emptyBody} action={t.my.toHome} onAction={() => go('/')} />;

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
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1.5, ml: -1 }}>
        <IconAction label={t.common.back} onClick={() => go('/')}>
          <ArrowBack />
        </IconAction>
        <Typography variant="h1">{t.order.title(tagText(order))}</Typography>
      </Stack>
      <OrderPage
        order={order}
        shop={my.shop}
        branch={my.branch}
        customerName={my.me.name}
        f={f}
        now={now}
        actions={
          (due > 0 || canDeliver) && (
            <Stack spacing={1.25} sx={{ mt: 2 }}>
              {due > 0 && (
                <Typography sx={{ fontWeight: 700 }}>
                  {t.my.due}: {f.money(due)}
                </Typography>
              )}
              {amount > 0 && (
                <Tip title={t.my.payTip}>
                  <Button variant="contained" size="large" startIcon={<AccountBalanceWalletOutlined />} loading={busy} onClick={() => setAsking('pay')} sx={{ minHeight: 56 }}>
                    {t.my.payBalance(f.money(amount))}
                  </Button>
                </Tip>
              )}
              {canDeliver && (
                <Tip title={t.my.askDeliveryTip}>
                  <Button variant="outlined" size="large" startIcon={<LocalShippingOutlined />} disabled={busy} onClick={() => setAsking('delivery')}>
                    {t.my.askDelivery}
                  </Button>
                </Tip>
              )}
            </Stack>
          )
        }
        tripAction={(trip) =>
          trip.kind === 'delivery' &&
          trip.status === 'asked' && (
            <Tip title={t.my.withdrawTip}>
              <Button color="error" startIcon={<EventBusyOutlined />} disabled={busy} onClick={() => setAsking(trip)}>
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
      <Typography>
        {my.rules.tripFee ? t.booking.perTrip(f.money(my.rules.tripFee)) : t.booking.freeTrip} {t.my.askDeliveryHint}
      </Typography>
      <TextField label={t.booking.address} value={address} onChange={(e) => setAddress(e.target.value)} helperText={t.booking.addressHint} fullWidth multiline minRows={2} slotProps={{ htmlInput: { maxLength: 200, autoComplete: 'street-address' } }} />
      <ScheduleFields value={when} onChange={setWhen} now={now} timezone={my.branch.timezone} />
    </FormSheet>
  );
}

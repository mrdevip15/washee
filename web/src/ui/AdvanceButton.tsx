import Air from '@mui/icons-material/Air';
import ArrowForward from '@mui/icons-material/ArrowForward';
import CheckCircle from '@mui/icons-material/CheckCircle';
import Inbox from '@mui/icons-material/Inbox';
import Iron from '@mui/icons-material/Iron';
import LocalLaundryService from '@mui/icons-material/LocalLaundryService';
import Payments from '@mui/icons-material/Payments';
import QrCode2 from '@mui/icons-material/QrCode2';
import Schedule from '@mui/icons-material/Schedule';
import ShoppingBag from '@mui/icons-material/ShoppingBag';
import Wallet from '@mui/icons-material/Wallet';
import { Alert, Button, CircularProgress, type ButtonProps } from '@mui/material';
import { useState, type ReactNode } from 'react';
import type { OrderDto } from '../../../shared/api';
import { isOpenTrip, type OrderPayMethod, type Stage } from '../../../shared/domain';
import { dueOf } from '../../../shared/money';
import { failedWith } from '../lib/api';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { useToast } from '../state/toast';
import { ConfirmDialog, IconAction, Row, Sheet, Tip } from './common';
import { useOrderName } from './orderName';
import { PayDialog } from './PayDialog';
import { useStages } from './stages';

/** Memindahkan pesanan ke tahap lain; bila ditolak karena sudah berubah, layar langsung diperbarui. */
export function useMove() {
  const { moveTo, refresh } = useSession();
  const { notify, notifyError } = useToast();
  const nameOf = useOrderName();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const stages = useStages();
  const move = async (order: OrderDto, to: Stage, undoing = false): Promise<boolean> => {
    setBusy(true);
    try {
      const { queued } = await moveTo(order, to);
      // Salah geser cukup dibatalkan dari pesannya; yang dibatalkan kembali ke tahap persis sebelumnya.
      const undo = undoing ? undefined : { label: t.flow.undo, run: () => void move({ ...order, stage: to }, order.stage, true) };
      notify(queued ? t.sync.savedHere : t.flow.moved(nameOf(order), stages.names[to]), 'success', undo);
      return true;
    } catch (error) {
      notifyError(error);
      if (failedWith(error, 'STALE', 'ORDER_CLOSED')) await refresh().catch(() => {});
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { move, busy };
}

/** Langkah berikutnya untuk satu pesanan, termasuk lembar tagihan sebelum cucian yang belum lunas diserahkan. */
export function useAdvance(order: OrderDto): { next?: Stage; busy: boolean; advance: () => void; asks: boolean; dialog: ReactNode } {
  const t = useT();
  const { f, trips, customer } = useSession();
  const { move, busy } = useMove();
  const nameOf = useOrderName();
  const stages = useStages();
  const [asking, setAsking] = useState<'ask' | OrderPayMethod | null>(null);
  const next = stages.next(order.stage);
  const due = dueOf(order);
  const balance = customer(order.customerId)?.balance ?? 0;
  // Diambil sendiri berarti antarannya tidak jadi, dan itu harus terlihat sebelum ditekan.
  const delivery = next === 'picked_up' && trips.some((x) => x.orderId === order.id && x.kind === 'delivery' && isOpenTrip(x.status));
  const asks = next === 'picked_up' && (due > 0 || delivery);
  const close = () => setAsking(null);
  const go = () => next && void move(order, next);

  let dialog: ReactNode = null;
  if (asking === 'ask' && due > 0)
    dialog = (
      <Sheet
        title={t.order.collect(f.money(due))}
        onClose={close}
        footer={
          <Tip title={t.order.handOverTip}>
            <Button
              fullWidth
              variant="outlined"
              size="large"
              startIcon={<Schedule />}
              onClick={() => {
                close();
                go();
              }}
            >
              {t.order.handOver}
            </Button>
          </Tip>
        }
      >
        {delivery && (
          <Alert severity="warning" sx={{ mb: 1.5 }}>
            {t.order.deliveryBody}
          </Alert>
        )}
        <div className="rows">
          <Row icon={<Payments />} title={t.payMethods.cash} sub={t.order.collectWith.cash} onClick={() => setAsking('cash')} />
          <Row icon={<QrCode2 />} title={t.payMethods.qris} sub={t.order.collectWith.qris} onClick={() => setAsking('qris')} />
          {balance > 0 && <Row icon={<Wallet />} title={t.payMethods.balance} sub={t.order.balanceOf(f.money(balance))} onClick={() => setAsking('balance')} />}
        </div>
      </Sheet>
    );
  else if (asking === 'ask')
    dialog = (
      <ConfirmDialog open title={t.order.deliveryTitle(nameOf(order))} confirmLabel={t.order.owedConfirm} danger={false} onClose={close} onConfirm={go}>
        {t.order.deliveryBody}
      </ConfirmDialog>
    );
  else if (asking) dialog = <PayDialog order={order} balance={balance} start={asking} onClose={close} onSettled={go} />;

  return { next, busy, asks, advance: () => (asks ? setAsking('ask') : go()), dialog };
}

export const stageIcon: Record<Stage, ReactNode> = {
  received: <Inbox />,
  washing: <LocalLaundryService />,
  drying: <Air />,
  ironing: <Iron />,
  ready: <CheckCircle />,
  picked_up: <ShoppingBag />,
};

type Props = { order: OrderDto; board?: boolean } & Pick<ButtonProps, 'variant' | 'size' | 'fullWidth' | 'sx'>;

/** Tombol ke tahap berikutnya. Menagih dulu bila cucian mau diambil padahal belum lunas. */
export function AdvanceButton({ order, board, ...props }: Props) {
  const t = useT();
  const nameOf = useOrderName();
  const stages = useStages();
  const { next, busy, advance, dialog } = useAdvance(order);
  if (!next) return null;
  return (
    <>
      <Tip title={board ? t.board.moveTip(nameOf(order), stages.names[next]) : t.order.markTip(stages.names[next])}>
        <Button {...props} loading={busy} loadingPosition={board ? 'end' : 'start'} startIcon={board ? undefined : stageIcon[next]} endIcon={board ? <ArrowForward /> : undefined} onClick={advance}>
          {board ? t.board.moveTo(stages.names[next]) : t.order.mark[next]}
        </Button>
      </Tip>
      {dialog}
    </>
  );
}

/** Bentuk bulatnya untuk kartu papan di tablet mendatar; nama tahap tujuannya ada di keterangan tombol. */
export function AdvanceArrow({ order }: { order: OrderDto }) {
  const t = useT();
  const nameOf = useOrderName();
  const stages = useStages();
  const { next, busy, advance, dialog } = useAdvance(order);
  if (!next) return null;
  return (
    <>
      <IconAction label={t.board.moveTip(nameOf(order), stages.names[next])} disabled={busy} onClick={advance}>
        <span className="round-step">{busy ? <CircularProgress size={18} color="inherit" /> : <ArrowForward fontSize="small" />}</span>
      </IconAction>
      {dialog}
    </>
  );
}

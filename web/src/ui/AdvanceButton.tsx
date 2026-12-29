import ArrowForward from '@mui/icons-material/ArrowForward';
import { Button, type ButtonProps } from '@mui/material';
import { useState } from 'react';
import type { OrderDto } from '../../../shared/api';
import { isOpenTrip, STAGES } from '../../../shared/domain';
import { dueOf } from '../../../shared/money';
import { tagText } from '../../../shared/temp-code';
import { failedWith } from '../lib/api';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { useToast } from '../state/toast';
import { ConfirmDialog, Tip } from './common';

/** Memindahkan pesanan ke tahap lain; bila ditolak karena sudah berubah, layar langsung diperbarui. */
export function useMove() {
  const { moveTo, refresh } = useSession();
  const { notify, notifyError } = useToast();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const move = async (order: OrderDto, to: OrderDto['stage']) => {
    setBusy(true);
    try {
      if ((await moveTo(order, to)).queued) notify(t.sync.savedHere);
      else notify(t.flow.moved(tagText(order), t.stages[to]));
    } catch (error) {
      notifyError(error);
      if (failedWith(error, 'STALE', 'ORDER_CLOSED')) await refresh().catch(() => {});
    } finally {
      setBusy(false);
    }
  };
  return { move, busy };
}

type Props = { order: OrderDto; board?: boolean } & Pick<ButtonProps, 'variant' | 'size' | 'fullWidth' | 'sx'>;

/** Tombol ke tahap berikutnya. Bertanya dulu bila cucian mau diambil padahal belum lunas. */
export function AdvanceButton({ order, board, ...props }: Props) {
  const t = useT();
  const { f, trips } = useSession();
  const { move, busy } = useMove();
  const [asking, setAsking] = useState(false);
  const next = STAGES[STAGES.indexOf(order.stage) + 1];
  if (!next) return null;

  const tag = tagText(order);
  const due = dueOf(order);
  // Diambil sendiri berarti antarannya tidak jadi, dan itu harus terlihat sebelum ditekan.
  const delivery = next === 'picked_up' && trips.some((x) => x.orderId === order.id && x.kind === 'delivery' && isOpenTrip(x.status));
  const ask = next === 'picked_up' && (due > 0 || delivery);
  return (
    <>
      <Tip title={board ? t.board.moveTip(tag, t.stages[next]) : t.order.markTip(t.stages[next])}>
        <Button {...props} loading={busy} loadingPosition="end" endIcon={<ArrowForward />} onClick={() => (ask ? setAsking(true) : void move(order, next))}>
          {board ? t.board.moveTo(t.stages[next]) : t.order.markAs(t.stages[next])}
        </Button>
      </Tip>
      <ConfirmDialog open={asking} title={due > 0 ? t.order.owedTitle(tag) : t.order.deliveryTitle(tag)} confirmLabel={t.order.owedConfirm} danger={false} onClose={() => setAsking(false)} onConfirm={() => void move(order, next)}>
        {[...(delivery ? [t.order.deliveryBody] : []), ...(due > 0 ? [t.order.owedBody(f.money(due))] : [])].join(' ')}
      </ConfirmDialog>
    </>
  );
}

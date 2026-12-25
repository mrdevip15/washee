import ArrowForward from '@mui/icons-material/ArrowForward';
import { Button, type ButtonProps } from '@mui/material';
import { useState } from 'react';
import type { OrderDto } from '../../../shared/api';
import { STAGES } from '../../../shared/domain';
import { tagNumber } from '../../../shared/i18n';
import { failedWith } from '../lib/api';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { useToast } from '../state/toast';
import { ConfirmDialog, Tip } from './common';

/** Memindahkan pesanan ke tahap lain; bila ditolak karena sudah berubah, layar langsung diperbarui. */
export function useMove() {
  const { moveTo, refresh } = useSession();
  const { notifyError } = useToast();
  const [busy, setBusy] = useState(false);
  const move = async (order: OrderDto, to: OrderDto['stage']) => {
    setBusy(true);
    try {
      await moveTo(order, to);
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
  const { f } = useSession();
  const { move, busy } = useMove();
  const [asking, setAsking] = useState(false);
  const next = STAGES[STAGES.indexOf(order.stage) + 1];
  if (!next) return null;

  const tag = tagNumber(order.tagNo);
  const due = order.total - order.paid;
  return (
    <>
      <Tip title={board ? t.board.moveTip(tag, t.stages[next]) : t.order.markTip(t.stages[next])}>
        <Button {...props} loading={busy} loadingPosition="end" endIcon={<ArrowForward />} onClick={() => (next === 'picked_up' && due > 0 ? setAsking(true) : void move(order, next))}>
          {board ? t.board.moveTo(t.stages[next]) : t.order.markAs(t.stages[next])}
        </Button>
      </Tip>
      <ConfirmDialog open={asking} title={t.order.owedTitle(tag)} confirmLabel={t.order.owedConfirm} danger={false} onClose={() => setAsking(false)} onConfirm={() => void move(order, next)}>
        {t.order.owedBody(f.money(due))}
      </ConfirmDialog>
    </>
  );
}

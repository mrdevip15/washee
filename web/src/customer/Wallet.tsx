import CardGiftcard from '@mui/icons-material/CardGiftcard';
import { Alert, Box, TextField, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import type { MyEntryDto } from '../../../shared/api';
import { api, errorText } from '../lib/api';
import { newId } from '../lib/id';
import { useCountUp } from '../lib/motion';
import { useSubmit } from '../lib/submit';
import { useT } from '../state/language';
import { useToast } from '../state/toast';
import { Block, PageHead, Row } from '../ui/common';
import { FormSheet } from '../ui/FormSheet';
import { LedgerRow } from '../ui/LedgerRow';
import { PackageLine } from '../ui/PackageLine';
import { card } from './parts';
import { useMine } from './state';

export function Wallet() {
  const { my, f, now, orders } = useMine();
  const t = useT();
  const [entries, setEntries] = useState<MyEntryDto[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [redeeming, setRedeeming] = useState(false);
  const { rules, balance, points } = my;
  const counted = useCountUp(balance);
  // Saldonya berubah berarti bukunya bertambah.
  const state = `${balance}/${points}/${my.pointHold}/${my.packages.map((p) => p.leftCenti).join()}`;
  useEffect(() => {
    let active = true;
    api<MyEntryDto[]>('GET', '/my/wallet').then(
      (list) => active && (setEntries(list), setFailure(null)),
      (error: unknown) => active && setFailure(error),
    );
    return () => {
      active = false;
    };
  }, [state]);
  const usesPoints = rules.pointsEvery !== null || points > 0 || my.pointHold > 0;
  const canRedeem = rules.pointsEvery !== null && rules.pointValue > 0 && points > 0;
  const enough = canRedeem && points >= rules.redeemMin;

  return (
    <>
      <PageHead title={t.my.nav.wallet} />
      <div className="purse">
        <span>
          {t.my.balance}
          <b>{f.money(counted)}</b>
          {t.my.topUpHow}
        </span>
      </div>

      {usesPoints && (
        <Box sx={{ mt: 1.25 }}>
          <Row
            icon={<CardGiftcard />}
            title={t.wallet.points(f.int(points))}
            sub={
              <>
                {rules.pointsEvery !== null && t.my.pointsHow(f.money(rules.pointsEvery))} {canRedeem && (enough ? t.wallet.redeemRate(f.money(rules.pointValue)) : t.wallet.redeemMin(f.int(rules.redeemMin)))}
                {my.pointHold > 0 && ` ${t.wallet.holdNote(f.int(my.pointHold))}`}
              </>
            }
            value={enough ? t.wallet.redeem : undefined}
            onClick={enough ? () => setRedeeming(true) : undefined}
          />
        </Box>
      )}

      {my.packages.length > 0 && (
        <Block title={t.my.packages}>
          <div className="rows">
            {my.packages.map((p) => (
              <Box key={p.id} sx={card}>
                <PackageLine owned={p} f={f} now={now} />
              </Box>
            ))}
          </div>
        </Block>
      )}

      <Block title={t.my.ledger}>
        {failure !== null && <Alert severity="warning">{errorText(t, failure)}</Alert>}
        {entries?.length === 0 && <Typography color="textSecondary">{t.my.ledgerEmpty}</Typography>}
        <div className="rows">
          {entries?.map((e) => (
            <LedgerRow key={e.id} entry={e} href={orders.some((o) => o.id === e.orderId) ? `#/order/${e.orderId}` : undefined} f={f} trace={f.brief(e.at, now)} />
          ))}
        </div>
      </Block>
      {redeeming && <Redeem onClose={() => setRedeeming(false)} />}
    </>
  );
}

function Redeem({ onClose }: { onClose: () => void }) {
  const { my, f, act } = useMine();
  const t = useT();
  const { notify } = useToast();
  const { busy, failure, submit } = useSubmit();
  const { rules } = my;
  const [id] = useState(newId);
  const [text, setText] = useState(String(my.points));
  const points = Number(text) || 0;
  const amount = points * rules.pointValue;
  const problem = points > my.points ? t.errors.POINTS_TOO_LOW : points > 0 && points < rules.redeemMin ? t.wallet.redeemMin(f.int(rules.redeemMin)) : null;
  const run = () =>
    submit(async () => {
      await act('/redeem', { id, points, expectedAmount: amount });
      notify(t.wallet.redeemed(f.money(amount)));
      onClose();
    });
  return (
    <FormSheet title={t.my.redeemTitle} action={t.wallet.redeemAction(f.money(amount))} busy={busy} failure={failure} blocked={!points || !!problem} onSubmit={() => void run()} onClose={onClose}>
      <Typography color="textSecondary">{t.wallet.redeemRate(f.money(rules.pointValue))}</Typography>
      <TextField
        label={t.wallet.pointsToRedeem}
        value={text}
        onChange={(e) => setText(e.target.value.replace(/\D/g, '').slice(0, 9))}
        error={!!problem}
        helperText={problem ?? t.my.redeemOwned(f.int(my.points))}
        fullWidth
        slotProps={{ htmlInput: { inputMode: 'numeric', autoComplete: 'off' } }}
      />
    </FormSheet>
  );
}

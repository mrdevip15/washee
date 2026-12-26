import RedeemOutlined from '@mui/icons-material/RedeemOutlined';
import { Alert, Box, Button, Stack, TextField, Typography } from '@mui/material';
import { useEffect, useState } from 'react';
import type { MyEntryDto } from '../../../shared/api';
import { api, errorText } from '../lib/api';
import { newId } from '../lib/id';
import { useSubmit } from '../lib/submit';
import { useT } from '../state/language';
import { useToast } from '../state/toast';
import { Block, Tip } from '../ui/common';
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
  const canRedeem = rules.pointsEvery !== null && rules.pointValue > 0 && points > 0;

  return (
    <>
      <Typography variant="h1">{t.my.balance}</Typography>
      <Box sx={{ ...card, mt: 2 }}>
        <Typography component="p" sx={{ fontFamily: '"Barlow Condensed", sans-serif', fontWeight: 700, fontSize: '3rem', lineHeight: 1.1 }}>
          {f.money(balance)}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t.my.topUpHow}
        </Typography>
      </Box>

      {(rules.pointsEvery !== null || points > 0 || my.pointHold > 0) && (
        <Block title={t.my.points}>
          <Box sx={card}>
            <Typography variant="h1" component="p">
              {f.int(points)}
            </Typography>
            {rules.pointsEvery !== null && (
              <Typography variant="body2" color="text.secondary">
                {t.my.pointsHow(f.money(rules.pointsEvery))} {rules.pointValue > 0 && t.wallet.redeemRate(f.money(rules.pointValue))}
              </Typography>
            )}
            {my.pointHold > 0 && <Typography sx={{ mt: 1 }}>{t.wallet.holdNote(f.int(my.pointHold))}</Typography>}
            {canRedeem && (
              <>
                <Tip title={t.wallet.redeemTip}>
                  <Button variant="outlined" startIcon={<RedeemOutlined />} disabled={points < rules.redeemMin} onClick={() => setRedeeming(true)} sx={{ mt: 1.5 }}>
                    {t.wallet.redeem}
                  </Button>
                </Tip>
                {points < rules.redeemMin && (
                  <Typography variant="body2" sx={{ mt: 1 }}>
                    {t.wallet.redeemMin(f.int(rules.redeemMin))}
                  </Typography>
                )}
              </>
            )}
          </Box>
        </Block>
      )}

      {my.packages.length > 0 && (
        <Block title={t.my.packages}>
          <Stack spacing={1}>
            {my.packages.map((p) => (
              <Box key={p.id} sx={card}>
                <PackageLine owned={p} f={f} now={now} />
              </Box>
            ))}
          </Stack>
        </Block>
      )}

      <Block title={t.my.ledger}>
        {failure !== null && <Alert severity="warning">{errorText(t, failure)}</Alert>}
        {entries?.length === 0 && <Typography color="text.secondary">{t.my.ledgerEmpty}</Typography>}
        {!!entries?.length && (
          <Box sx={{ ...card, py: 0.5 }}>
            {entries.map((e, i) => (
              <LedgerRow key={e.id} entry={e} href={orders.some((o) => o.id === e.orderId) ? `#/order/${e.orderId}` : undefined} f={f} trace={f.when(e.at, now)} first={i === 0} />
            ))}
          </Box>
        )}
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
      <Typography>{t.wallet.redeemRate(f.money(rules.pointValue))}</Typography>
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

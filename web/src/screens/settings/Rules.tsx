import { Alert, Box, Button, FormControlLabel, Stack, Switch, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useState, type FormEvent } from 'react';
import type { BootDto } from '../../../../shared/api';
import { stagesFor } from '../../../../shared/domain';
import { CUSTOMER_PATH } from '../../../../shared/links';
import { errorText } from '../../lib/api';
import { linksAreLocal } from '../../lib/links';
import { go, useLeaveGuard } from '../../lib/router';
import { useSubmit } from '../../lib/submit';
import { useSession } from '../../state/app';
import { useT } from '../../state/language';
import { useToast } from '../../state/toast';
import { Block, LeaveDialog } from '../../ui/common';
import { MoneyField } from '../../ui/MoneyField';
import { NumberField } from '../../ui/NumberField';
import { SettingsPage } from './Page';

/** Aturan sisi pelanggan: pesan online, ongkos antar-jemput, dan poin. */
export function RulesSettings() {
  const { boot, f, call, setBoot } = useSession();
  const t = useT();
  const { notify } = useToast();
  const { busy, failure, submit } = useSubmit();
  const [saved] = useState(boot.rules);
  const [bookingOpen, setBookingOpen] = useState(saved.bookingOpen);
  const [bookingPublic, setBookingPublic] = useState(saved.bookingPublic);
  const [tripFee, setTripFee] = useState(String(saved.tripFee));
  const [detailStages, setDetailStages] = useState(!!saved.detailStages);
  const [points, setPoints] = useState(saved.pointsEvery !== null);
  const [every, setEvery] = useState(String(saved.pointsEvery ?? 10_000));
  const [value, setValue] = useState(String(saved.pointValue || 100));
  const [min, setMin] = useState(String(saved.redeemMin));
  const rules = {
    pointsEvery: points ? Number(every) || 0 : null,
    pointValue: points ? Number(value) || 0 : saved.pointValue,
    redeemMin: points ? Number(min) || 0 : saved.redeemMin,
    bookingOpen,
    bookingPublic,
    tripFee: Number(tripFee) || 0,
    detailStages,
  };
  const guard = useLeaveGuard(JSON.stringify(rules) !== JSON.stringify({ ...rules, ...saved }));
  const badEvery = points && !Number(every);
  const example = 50_000;
  const earned = badEvery ? 0 : Math.floor(example / Number(every));
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (badEvery) return;
    void submit(async () => {
      setBoot(await call<BootDto>('PUT', '/settings/rules', rules));
      notify(t.settings.saved);
      guard.release();
      go('/settings');
    });
  };
  const address = `${location.origin}${CUSTOMER_PATH}`;
  return (
    <SettingsPage title={t.rules.title} hint={t.rules.hint} onBack={() => guard.leaveTo('/settings')}>
      <Box component="form" noValidate onSubmit={save}>
        <Block title={t.rules.stages}>
          <ToggleButtonGroup exclusive fullWidth color="primary" aria-label={t.rules.stages} value={detailStages} onChange={(_, next: boolean | null) => next !== null && setDetailStages(next)}>
            <ToggleButton value={false} sx={{ minHeight: 48 }}>
              {t.rules.stagesSimple}
            </ToggleButton>
            <ToggleButton value={true} sx={{ minHeight: 48 }}>
              {t.rules.stagesDetail}
            </ToggleButton>
          </ToggleButtonGroup>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            {stagesFor(detailStages)
              .map((s) => (!detailStages && s === 'received' ? t.flow.stageIn : t.stages[s]))
              .join(' → ')}
          </Typography>
        </Block>
        <Block title={t.rules.online}>
          <FormControlLabel control={<Switch checked={bookingOpen} onChange={(_, on) => setBookingOpen(on)} />} label={t.rules.bookingOpen} sx={{ display: 'flex', minHeight: 48, mr: 0 }} />
          <FormControlLabel control={<Switch checked={bookingOpen && bookingPublic} disabled={!bookingOpen} onChange={(_, on) => setBookingPublic(on)} />} label={t.rules.bookingPublic} sx={{ display: 'flex', minHeight: 48, mr: 0 }} />
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            {t.rules.publicHint}
          </Typography>
          <Typography variant="body2">{t.rules.address}</Typography>
          <a className="text-link" href={address} target="_blank" rel="noopener noreferrer">
            {address}
          </a>
          {linksAreLocal && <Alert severity="info">{t.track.localOnly}</Alert>}
        </Block>
        <Block title={t.trip.tab}>
          <MoneyField label={t.rules.tripFee} value={tripFee} onValue={setTripFee} helperText={t.rules.tripFeeHint} />
        </Block>
        <Block title={t.wallet.pointsLabel}>
          <FormControlLabel control={<Switch checked={points} onChange={(_, on) => setPoints(on)} />} label={t.rules.points} sx={{ display: 'flex', minHeight: 48, mr: 0 }} />
          {points && (
            <Stack spacing={2} sx={{ mt: 1 }}>
              <MoneyField label={t.rules.every} value={every} onValue={setEvery} error={badEvery} helperText={badEvery ? t.profile.required : t.rules.everyHint} />
              <MoneyField label={t.rules.pointValue} value={value} onValue={setValue} helperText={t.rules.pointValueHint} />
              <NumberField label={t.rules.redeemMin} value={min} onValue={setMin} suffix={t.rules.pointsSuffix} />
              <Alert severity="info">{t.rules.example(f.money(example), f.int(earned), f.money(earned * (Number(value) || 0)))}</Alert>
            </Stack>
          )}
        </Block>
        {failure !== null && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {errorText(t, failure)}
          </Alert>
        )}
        <Button type="submit" variant="contained" size="large" fullWidth loading={busy} disabled={badEvery} sx={{ mt: 3, minHeight: 56 }}>
          {t.common.save}
        </Button>
      </Box>
      <LeaveDialog guard={guard} />
    </SettingsPage>
  );
}

import Check from '@mui/icons-material/Check';
import { Alert, Box, Button, FormControlLabel, Stack, Switch, Typography } from '@mui/material';
import { useState, type FormEvent } from 'react';
import type { BootDto } from '../../../../shared/api';
import { CUSTOMER_PATH } from '../../../../shared/links';
import { errorText } from '../../lib/api';
import { linksAreLocal } from '../../lib/links';
import { useLeaveGuard } from '../../lib/router';
import { useSubmit } from '../../lib/submit';
import { useSession } from '../../state/app';
import { useT } from '../../state/language';
import { useToast } from '../../state/toast';
import { Block, Dock, LeaveDialog, Tip } from '../../ui/common';
import { MoneyField } from '../../ui/MoneyField';
import { NumberField } from '../../ui/NumberField';
import { SettingsPage, useAfterSave } from './Page';

/** Aturan sisi pelanggan: pesan online, ongkos antar-jemput, dan poin. */
export function RulesSettings() {
  const { boot, f, call, setBoot } = useSession();
  const t = useT();
  const { notify } = useToast();
  const { busy, failure, submit } = useSubmit();
  const done = useAfterSave();
  const [saved, setSaved] = useState(boot.rules);
  const [bookingOpen, setBookingOpen] = useState(saved.bookingOpen);
  const [bookingPublic, setBookingPublic] = useState(saved.bookingPublic);
  const [tripFee, setTripFee] = useState(String(saved.tripFee));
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
  };
  // Hanya aturan di halaman ini; isian lain di `boot.rules` diatur di halamannya sendiri.
  const guard = useLeaveGuard((Object.keys(rules) as (keyof typeof rules)[]).some((key) => rules[key] !== saved[key]));
  const badEvery = points && !Number(every);
  const example = 50_000;
  const earned = badEvery ? 0 : Math.floor(example / Number(every));
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (badEvery) return;
    void submit(async () => {
      const next = await call<BootDto>('PUT', '/settings/rules', rules);
      setBoot(next);
      setSaved(next.rules);
      notify(t.settings.saved);
      guard.release();
      done();
    });
  };
  const address = `${location.origin}${CUSTOMER_PATH}`;
  return (
    <SettingsPage title={t.rules.title} hint={t.rules.hint} onBack={() => guard.leaveTo('/settings')}>
      <Box component="form" noValidate onSubmit={save}>
        <Block title={t.rules.online}>
          <FormControlLabel control={<Switch checked={bookingOpen} onChange={(_, on) => setBookingOpen(on)} />} label={t.rules.bookingOpen} sx={{ display: 'flex', minHeight: 48, mr: 0 }} />
          <FormControlLabel control={<Switch checked={bookingOpen && bookingPublic} disabled={!bookingOpen} onChange={(_, on) => setBookingPublic(on)} />} label={t.rules.bookingPublic} sx={{ display: 'flex', minHeight: 48, mr: 0 }} />
          <Typography variant="body2" color="textSecondary" sx={{ mb: 1.5 }}>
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
        <Dock>
          <Tip title={t.common.saveTip}>
            <Button type="submit" variant="contained" size="large" fullWidth startIcon={<Check />} loading={busy} disabled={badEvery}>
              {t.common.save}
            </Button>
          </Tip>
        </Dock>
      </Box>
      <LeaveDialog guard={guard} />
    </SettingsPage>
  );
}

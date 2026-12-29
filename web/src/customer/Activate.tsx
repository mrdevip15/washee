/** Halaman dari link aktivasi: membuat PIN, lalu langsung masuk. */
import Check from '@mui/icons-material/Check';
import { Alert, Box, Button, Typography } from '@mui/material';
import { useCallback, useState, type FormEvent } from 'react';
import type { ActivationDto, MyDto } from '../../../shared/api';
import { api, errorText, failedWith } from '../lib/api';
import { replace } from '../lib/router';
import { useSubmit } from '../lib/submit';
import { useT } from '../state/language';
import { useToast } from '../state/toast';
import { Dock, PageHead, Tip } from '../ui/common';
import { isPinPairReady, NO_PIN, PinFields } from '../ui/PinFields';
import { Spinner } from '../ui/Screens';
import { rememberPhone } from './Landing';
import { LanguageCorner, LoadFailed } from './parts';
import { useCustomer, usePublic } from './state';
import { LinkGone } from './Track';

export function Activate({ token }: { token: string }) {
  const t = useT();
  const { enter } = useCustomer();
  const { notify } = useToast();
  const { data, failure, reload } = usePublic(useCallback(() => api<ActivationDto>('POST', '/activation/check', { token }), [token]));
  const { busy, failure: refused, submit } = useSubmit();
  const [pins, setPins] = useState(NO_PIN);
  const [tried, setTried] = useState(false);
  const gone = (error: unknown) => failedWith(error, 'LINK_INVALID', 'VALIDATION');

  if (gone(failure) || failedWith(refused, 'LINK_INVALID')) return <LinkGone body={t.my.activationGone} />;
  if (!data) return failure === null ? <Spinner /> : <LoadFailed failure={failure} retry={reload} />;
  const save = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!isPinPairReady(t, pins)) return;
    void submit(async () => {
      const my = await api<MyDto>('POST', '/activation', { token, pin: pins.pin });
      rememberPhone(my.me.phone);
      enter(my);
      notify(t.staff.pinSaved);
      replace('/');
    });
  };
  return (
    <Box component="main" sx={{ maxWidth: 420, mx: 'auto', px: 'var(--pad)', pt: 1.5, pb: 3 }}>
      <PageHead title={t.my.activateTitle(data.name)} sub={data.shopName} actions={<LanguageCorner />} />
      <Typography color="textSecondary" sx={{ mt: 1, mb: 2.5, fontSize: '0.875rem' }}>
        {data.renewing ? t.my.activateAgain(data.shopName) : t.my.activateNew(data.shopName)}
      </Typography>
      <Box component="form" noValidate onSubmit={save}>
        <PinFields value={pins} onChange={setPins} tried={tried} />
        {refused !== null && <Alert severity="error" sx={{ mt: 1.5 }}>{errorText(t, refused)}</Alert>}
        <Dock>
          <Tip title={t.my.signInTip}>
            <Button type="submit" fullWidth variant="contained" size="large" startIcon={<Check />} loading={busy}>
              {t.my.activateSave}
            </Button>
          </Tip>
        </Dock>
      </Box>
    </Box>
  );
}

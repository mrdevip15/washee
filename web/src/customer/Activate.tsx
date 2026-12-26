/** Halaman dari link aktivasi: membuat PIN, lalu langsung masuk. */
import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import { useCallback, useState, type FormEvent } from 'react';
import type { ActivationDto, MyDto } from '../../../shared/api';
import { api, errorText, failedWith } from '../lib/api';
import { replace } from '../lib/router';
import { useSubmit } from '../lib/submit';
import { useT } from '../state/language';
import { useToast } from '../state/toast';
import { isPinPairReady, NO_PIN, PinFields } from '../ui/PinFields';
import { Spinner } from '../ui/Screens';
import { rememberPhone } from './Landing';
import { LoadFailed, PublicHead } from './parts';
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
    <Box component="main" sx={{ maxWidth: 400, mx: 'auto', px: 2, py: 2 }}>
      <PublicHead name={data.shopName} />
      <Typography variant="h1" sx={{ overflowWrap: 'anywhere' }}>
        {t.my.activateTitle(data.name)}
      </Typography>
      <Typography sx={{ mt: 1, mb: 3 }}>{data.renewing ? t.my.activateAgain(data.shopName) : t.my.activateNew(data.shopName)}</Typography>
      <Stack component="form" noValidate onSubmit={save} spacing={1}>
        <PinFields value={pins} onChange={setPins} tried={tried} />
        {refused !== null && <Alert severity="error">{errorText(t, refused)}</Alert>}
        <Button type="submit" variant="contained" size="large" loading={busy} sx={{ minHeight: 56 }}>
          {t.my.activateSave}
        </Button>
      </Stack>
    </Box>
  );
}

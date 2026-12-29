/** Sebelum masuk: pintu ke akun, pesan tanpa akun, dan cara meminta link ke toko. */
import ArrowForward from '@mui/icons-material/ArrowForward';
import LocalShipping from '@mui/icons-material/LocalShipping';
import Person from '@mui/icons-material/Person';
import Phone from '@mui/icons-material/Phone';
import Search from '@mui/icons-material/Search';
import { Alert, Box, Button, InputAdornment, Stack, TextField, Typography } from '@mui/material';
import { useEffect, useState, type FormEvent } from 'react';
import type { MyDto, PublicShopDto } from '../../../shared/api';
import { DEMO_CUSTOMER } from '../../../shared/demo';
import { waNumber } from '../../../shared/phone';
import { PIN_LENGTH } from '../../../shared/pin';
import { api, errorText, failedWith } from '../lib/api';
import { go, replace } from '../lib/router';
import { device } from '../lib/storage';
import { useSubmit } from '../lib/submit';
import { useLanguage } from '../state/language';
import { Dock, PageHead, Sheet, Tip } from '../ui/common';
import { PinInput } from '../ui/PinFields';
import { Spinner } from '../ui/Screens';
import { soft } from '../ui/theme';
import { LanguageCorner, LoadFailed, ShopChat, toHome } from './parts';
import { loadShop, useCustomer, usePublic } from './state';

/** Hanya nomornya; PIN tidak pernah disimpan di perangkat. */
export const rememberPhone = (phone: string) => device.set('my-phone', phone);
export const rememberRequest = (token: string | null) => device.set('my-request', token);
const saved = (key: string) => {
  const value = device.get(key);
  return typeof value === 'string' ? value : '';
};

/** Data toko untuk pengunjung; selama belum ada, layar pengganti yang ditampilkan. */
export function useShop() {
  const { suggest } = useLanguage();
  const { data, failure, reload } = usePublic(loadShop);
  const lang = data?.lang;
  useEffect(() => {
    if (lang) suggest(lang);
  }, [lang, suggest]);
  const instead = data ? null : failure === null ? <Spinner /> : <LoadFailed failure={failure} retry={reload} />;
  return { shop: data, instead };
}

export function Landing() {
  const { t } = useLanguage();
  const { shop, instead } = useShop();
  const request = saved('my-request');
  if (!shop) return instead;
  return (
    <Box component="main" sx={{ maxWidth: 420, mx: 'auto', px: 'var(--pad)', pt: 1.5, pb: 4 }}>
      <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
        <LanguageCorner />
      </Box>
      <Box className="empty" sx={{ pt: '28px !important' }}>
        <span className="empty-art front-art">
          <img src="/img/plastik.webp" alt="" />
        </span>
        <Typography variant="h1" sx={{ fontSize: '1.625rem !important', overflowWrap: 'anywhere' }}>
          {shop.name}
        </Typography>
        <Typography color="textSecondary" sx={{ mt: 1 }}>
          {t.my.welcome}
        </Typography>
      </Box>
      <Box className="rows" sx={{ mt: 5 }}>
        {shop.bookingPublic && (
          <Tip title={t.my.bookNowTip}>
            <Button fullWidth variant="contained" size="large" startIcon={<LocalShipping />} onClick={() => go('/book')}>
              {t.my.bookNow}
            </Button>
          </Tip>
        )}
        {request && (
          <Tip title={t.my.lastRequestTip}>
            <Button fullWidth variant="outlined" size="large" startIcon={<Search />} onClick={() => go(`/t/${request}`)}>
              {t.my.lastRequest}
            </Button>
          </Tip>
        )}
        <Tip title={t.my.signInTip}>
          <Button fullWidth variant={shop.bookingPublic ? 'text' : 'contained'} size="large" startIcon={<Person />} onClick={() => go('/login')} sx={shop.bookingPublic ? soft : undefined}>
            {t.my.signIn}
          </Button>
        </Tip>
      </Box>
    </Box>
  );
}

/** Belum punya PIN atau lupa: toko yang mengirim tautannya. */
function AskLink({ shop, onClose }: { shop: PublicShopDto; onClose: () => void }) {
  const { t } = useLanguage();
  return (
    <Sheet title={t.my.askLink} onClose={onClose}>
      <Typography color="textSecondary" sx={{ mb: 2, fontSize: '0.875rem' }}>
        {t.my.askLinkHint}
      </Typography>
      <Stack spacing={1.25}>
        {shop.branches.map((b) => (
          <ShopChat key={b.id} branch={b} text={t.my.chatAccount} label={shop.branches.length > 1 ? b.name : t.my.chatShop} tip={t.my.askLinkTip} />
        ))}
      </Stack>
    </Sheet>
  );
}

export function SignIn({ ended }: { ended: boolean }) {
  const { t } = useLanguage();
  const { enter } = useCustomer();
  const { shop, instead } = useShop();
  const { busy, failure, submit } = useSubmit();
  const [phone, setPhone] = useState(() => saved('my-phone'));
  const [pin, setPin] = useState('');
  const [tried, setTried] = useState(false);
  const [asking, setAsking] = useState(false);
  if (!shop) return instead;
  const badPhone = !waNumber(phone);
  const signIn = (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (badPhone || pin.length !== PIN_LENGTH) return;
    void submit(async () => {
      try {
        const my = await api<MyDto>('POST', '/customer/login', { phone, pin });
        rememberPhone(phone);
        enter(my);
        if (location.hash === '#/login') replace('/');
      } catch (error) {
        setPin('');
        setTried(false);
        throw error;
      }
    });
  };
  return (
    <Box component="main" sx={{ maxWidth: 420, mx: 'auto', px: 'var(--pad)', pt: 1.5, pb: 3 }}>
      <PageHead title={t.my.signInTitle} onBack={ended ? undefined : toHome} actions={<LanguageCorner />} />
      {ended && failure === null && (
        <Alert severity="info" sx={{ mb: 2 }}>
          {t.login.sessionEnded}
        </Alert>
      )}
      <Stack component="form" noValidate onSubmit={signIn} spacing={1.5} className="deal" sx={{ mt: 3 }}>
        <TextField
          label={t.my.phone}
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          error={tried && badPhone}
          helperText={tried && badPhone ? t.my.phoneWrong : undefined}
          fullWidth
          slotProps={{
            htmlInput: { inputMode: 'tel', autoComplete: 'tel', maxLength: 24, enterKeyHint: 'next' },
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <Phone />
                </InputAdornment>
              ),
            },
          }}
        />
        <PinInput label={t.staff.pin} value={pin} onValue={setPin} error={tried && pin.length !== PIN_LENGTH ? t.staff.pinInvalid : null} autoComplete="current-password" />
        {failure !== null && <Alert severity="error">{failedWith(failure, 'LOGIN_FAILED') ? t.my.signInFailed : errorText(t, failure)}</Alert>}
        <Box sx={{ textAlign: 'center' }}>
          <Tip title={t.my.askLinkTip}>
            <Button onClick={() => setAsking(true)}>{t.my.noAccount}</Button>
          </Tip>
        </Box>
        {shop.demo && <Alert severity="info">{t.my.demo(DEMO_CUSTOMER.phone, DEMO_CUSTOMER.pin)}</Alert>}
        <Dock>
          <Tip title={t.my.signInTip}>
            <Button type="submit" fullWidth variant="contained" size="large" startIcon={<ArrowForward />} loading={busy}>
              {t.my.signInTitle}
            </Button>
          </Tip>
        </Dock>
      </Stack>
      {asking && <AskLink shop={shop} onClose={() => setAsking(false)} />}
    </Box>
  );
}

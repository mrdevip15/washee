/** Sebelum masuk: pintu ke akun, pesan tanpa akun, dan cara meminta link ke toko. */
import ArrowBack from '@mui/icons-material/ArrowBack';
import LocalLaundryServiceOutlined from '@mui/icons-material/LocalLaundryServiceOutlined';
import LoginOutlined from '@mui/icons-material/LoginOutlined';
import ManageSearchOutlined from '@mui/icons-material/ManageSearchOutlined';
import { Alert, Box, Button, Stack, TextField, Typography } from '@mui/material';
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
import { Art, IconAction, Tip } from '../ui/common';
import { PinInput } from '../ui/PinFields';
import { Spinner, Strip } from '../ui/Screens';
import { LoadFailed, PublicHead, ShopChat } from './parts';
import { useCustomer, usePublic } from './state';

/** Hanya nomornya; PIN tidak pernah disimpan di perangkat. */
export const rememberPhone = (phone: string) => device.set('my-phone', phone);
export const rememberRequest = (token: string | null) => device.set('my-request', token);
const saved = (key: string) => {
  const value = device.get(key);
  return typeof value === 'string' ? value : '';
};

const loadShop = () => api<PublicShopDto>('GET', '/public/shop');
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

function AskLink({ shop }: { shop: PublicShopDto }) {
  const { t } = useLanguage();
  return (
    <Box sx={{ mt: 4, pt: 2, borderTop: '2px dashed', borderColor: 'divider' }}>
      <Typography sx={{ fontWeight: 800 }}>{t.my.noAccount}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        {t.my.askLinkHint}
      </Typography>
      <Stack spacing={1}>
        {shop.branches.map((b) => (
          <ShopChat key={b.id} branch={b} text={t.my.chatAccount} label={shop.branches.length > 1 ? `${t.my.askLink}: ${b.name}` : t.my.askLink} tip={t.my.askLinkTip} />
        ))}
      </Stack>
    </Box>
  );
}

export function Landing() {
  const { t } = useLanguage();
  const { shop, instead } = useShop();
  const request = saved('my-request');
  if (!shop) return instead;
  return (
    <>
      {shop.demo && <Strip>{t.app.demoBanner}</Strip>}
      <Box component="main" sx={{ maxWidth: 420, mx: 'auto', px: 2, py: 2 }}>
        <PublicHead name={shop.name} />
        <Art name="ready" width={260} />
        <Typography variant="h1" sx={{ mt: 3, textAlign: 'center', overflowWrap: 'anywhere' }}>
          {shop.name}
        </Typography>
        <Typography sx={{ mt: 1, mb: 3, textAlign: 'center' }}>{t.my.welcome}</Typography>
        <Stack spacing={1.25}>
          <Tip title={t.my.signInTip}>
            <Button variant="contained" size="large" startIcon={<LoginOutlined />} onClick={() => go('/login')} sx={{ minHeight: 56 }}>
              {t.my.signIn}
            </Button>
          </Tip>
          {shop.bookingPublic && (
            <Tip title={t.my.bookNowTip}>
              <Button variant="outlined" size="large" startIcon={<LocalLaundryServiceOutlined />} onClick={() => go('/book')} sx={{ minHeight: 56 }}>
                {t.my.asGuest}
              </Button>
            </Tip>
          )}
          {request && (
            <Tip title={t.my.lastRequestTip}>
              <Button startIcon={<ManageSearchOutlined />} onClick={() => go(`/t/${request}`)}>
                {t.my.lastRequest}
              </Button>
            </Tip>
          )}
        </Stack>
        <AskLink shop={shop} />
      </Box>
    </>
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
    <>
      {shop.demo && <Strip>{t.app.demoBanner}</Strip>}
      <Box component="main" sx={{ maxWidth: 420, mx: 'auto', px: 2, py: 2 }}>
        <PublicHead name={shop.name} />
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', ml: -1 }}>
          {!ended && (
            <IconAction label={t.common.back} onClick={() => go('/')}>
              <ArrowBack />
            </IconAction>
          )}
          <Typography variant="h1" sx={{ pl: ended ? 1 : 0 }}>
            {t.my.signIn}
          </Typography>
        </Stack>
        <Typography color="text.secondary" sx={{ mb: 2 }}>
          {t.my.signInHint}
        </Typography>
        {ended && failure === null && (
          <Alert severity="info" sx={{ mb: 2 }}>
            {t.login.sessionEnded}
          </Alert>
        )}
        <Stack component="form" noValidate onSubmit={signIn} spacing={1.5}>
          <TextField
            label={t.my.phone}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            error={tried && badPhone}
            helperText={tried && badPhone ? t.my.phoneWrong : ' '}
            fullWidth
            slotProps={{ htmlInput: { inputMode: 'tel', autoComplete: 'tel', maxLength: 24, enterKeyHint: 'next' } }}
          />
          <PinInput label={t.staff.pin} value={pin} onValue={setPin} error={tried && pin.length !== PIN_LENGTH ? t.staff.pinInvalid : null} autoComplete="current-password" />
          {failure !== null && <Alert severity="error">{failedWith(failure, 'LOGIN_FAILED') ? t.my.signInFailed : errorText(t, failure)}</Alert>}
          <Button type="submit" variant="contained" size="large" loading={busy} sx={{ minHeight: 56 }}>
            {t.my.signIn}
          </Button>
        </Stack>
        {shop.demo && (
          <Alert severity="info" sx={{ mt: 2 }}>
            {t.my.demo(DEMO_CUSTOMER.phone, DEMO_CUSTOMER.pin)}
          </Alert>
        )}
        <AskLink shop={shop} />
      </Box>
    </>
  );
}

import InstallMobileOutlined from '@mui/icons-material/InstallMobileOutlined';
import LocationOffOutlined from '@mui/icons-material/LocationOffOutlined';
import Logout from '@mui/icons-material/Logout';
import MapOutlined from '@mui/icons-material/MapOutlined';
import MyLocation from '@mui/icons-material/MyLocation';
import PasswordOutlined from '@mui/icons-material/PasswordOutlined';
import { Alert, Button, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import { api } from '../lib/api';
import { install, useInstall } from '../lib/install';
import { mapLink } from '../lib/links';
import { useLanguage } from '../state/language';
import { useToast } from '../state/toast';
import { ChangePin } from '../ui/ChangePin';
import { Block, ConfirmDialog, LanguagePicker, Tip } from '../ui/common';
import { ShopChat } from './parts';
import { useMine } from './state';

export function Account() {
  const { my, logout, act } = useMine();
  const { t, lang, setLang } = useLanguage();
  const { notifyError } = useToast();
  const [asking, setAsking] = useState<'pin' | 'logout' | 'place' | null>(null);
  const [marking, setMarking] = useState(false);
  const [geo, setGeo] = useState<string | null>(null);
  const installing = useInstall();
  const { me, branch } = my;
  const mark = async () => {
    if (!window.isSecureContext || !navigator.geolocation) {
      setGeo(t.my.pinUnsupported);
      return;
    }
    setMarking(true);
    setGeo(null);
    try {
      const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 });
      });
      await act('/place', { lat: pos.coords.latitude, lng: pos.coords.longitude });
    } catch (error) {
      const code = typeof error === 'object' && error !== null && 'code' in error ? (error as { code: unknown }).code : null;
      if (code === 1) setGeo(t.my.pinDenied);
      else if (code === 2 || code === 3) setGeo(t.my.pinFailed);
      else notifyError(error);
    } finally {
      setMarking(false);
    }
  };
  return (
    <>
      <Typography variant="h1" sx={{ overflowWrap: 'anywhere' }}>
        {me.name}
      </Typography>
      <Typography sx={{ mt: 1 }}>
        {t.my.accountPhone}: <b>{me.phone}</b>
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {t.my.accountFix}
      </Typography>

      <Block title={t.my.homeAddress}>
        <Typography color={me.address ? undefined : 'text.secondary'} sx={{ overflowWrap: 'anywhere' }}>
          {me.address || t.my.noAddress}
        </Typography>
        {me.pin && (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
            {t.my.pinSaved}
          </Typography>
        )}
        {geo && (
          <Alert severity="warning" sx={{ mt: 1 }}>
            {geo}
          </Alert>
        )}
        <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', mt: 1.5 }}>
          <Tip title={t.my.addPinTip}>
            <Button variant={me.pin ? 'outlined' : 'contained'} startIcon={<MyLocation />} loading={marking} onClick={() => void mark()}>
              {t.my.addPin}
            </Button>
          </Tip>
          {me.pin && (
            <Tip title={t.my.seePinTip}>
              <Button variant="outlined" startIcon={<MapOutlined />} href={mapLink(me.address, me.pin)} target="_blank" rel="noopener noreferrer">
                {t.my.seePin}
              </Button>
            </Tip>
          )}
          {me.pin && (
            <Tip title={t.my.clearPinTip}>
              <Button variant="outlined" color="error" startIcon={<LocationOffOutlined />} onClick={() => setAsking('place')}>
                {t.my.clearPin}
              </Button>
            </Tip>
          )}
        </Stack>
      </Block>

      <Block title={t.common.language}>
        <LanguagePicker value={lang} onChange={setLang} label={t.common.language} />
      </Block>

      {(installing === 'ready' || installing === 'ios') && (
        <Block title={t.install.title}>
          {installing === 'ios' ? (
            <Typography>{t.install.ios}</Typography>
          ) : (
            <Tip title={t.install.tip}>
              <Button variant="outlined" startIcon={<InstallMobileOutlined />} onClick={() => void install()}>
                {t.install.action}
              </Button>
            </Tip>
          )}
        </Block>
      )}

      <Block title={branch.name}>
        <Typography sx={{ mb: 1.5, overflowWrap: 'anywhere' }}>{branch.address}</Typography>
        <ShopChat branch={branch} text={t.my.chatBooking} />
      </Block>

      <Stack spacing={1} sx={{ mt: 4, '& .MuiButton-root': { justifyContent: 'flex-start', px: 2 } }}>
        <Tip title={t.settings.changePinTip}>
          <Button variant="outlined" startIcon={<PasswordOutlined />} onClick={() => setAsking('pin')}>
            {t.settings.changePin}
          </Button>
        </Tip>
        <Tip title={t.settings.logoutTip}>
          <Button variant="outlined" color="error" startIcon={<Logout />} onClick={() => setAsking('logout')}>
            {t.settings.logout}
          </Button>
        </Tip>
      </Stack>
      {asking === 'pin' && <ChangePin hint={t.my.pinHint} send={(body) => api('POST', '/my/pin', body)} onClose={() => setAsking(null)} />}
      <ConfirmDialog open={asking === 'logout'} title={t.settings.logoutTitle} confirmLabel={t.settings.logout} onClose={() => setAsking(null)} onConfirm={() => void logout().catch(notifyError)}>
        {t.my.logoutBody}
      </ConfirmDialog>
      <ConfirmDialog open={asking === 'place'} title={t.my.clearPinTitle} confirmLabel={t.my.clearPin} onClose={() => setAsking(null)} onConfirm={() => void act('/place', { lat: null, lng: null }).catch(notifyError)}>
        {t.my.clearPinBody}
      </ConfirmDialog>
    </>
  );
}

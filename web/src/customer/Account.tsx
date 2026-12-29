import InstallMobile from '@mui/icons-material/InstallMobile';
import Language from '@mui/icons-material/Language';
import LocationOffOutlined from '@mui/icons-material/LocationOffOutlined';
import Lock from '@mui/icons-material/Lock';
import Logout from '@mui/icons-material/Logout';
import MapOutlined from '@mui/icons-material/MapOutlined';
import MyLocation from '@mui/icons-material/MyLocation';
import Person from '@mui/icons-material/Person';
import Place from '@mui/icons-material/Place';
import { Alert, Box, Button, Typography } from '@mui/material';
import { useState } from 'react';
import { LANG_NAMES } from '../../../shared/i18n';
import { api } from '../lib/api';
import { install, useInstall } from '../lib/install';
import { mapLink } from '../lib/links';
import { useLanguage } from '../state/language';
import { useToast } from '../state/toast';
import { ChangePin } from '../ui/ChangePin';
import { ConfirmDialog, Facts, LanguagePicker, PageHead, Row, Sheet, Tip } from '../ui/common';
import { ChatRow } from './parts';
import { useMine } from './state';

/** Alamat jemput dan titik GPS-nya. */
function Address({ onClose }: { onClose: () => void }) {
  const { my, act } = useMine();
  const { t } = useLanguage();
  const { notifyError } = useToast();
  const [asking, setAsking] = useState(false);
  const [marking, setMarking] = useState(false);
  const [geo, setGeo] = useState<string | null>(null);
  const { me } = my;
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
    <Sheet title={t.my.homeAddress} onClose={onClose}>
      <Typography color={me.address ? undefined : 'text.secondary'} sx={{ overflowWrap: 'anywhere' }}>
        {me.address || t.my.noAddress}
      </Typography>
      {me.pin && (
        <Typography variant="body2" color="textSecondary" sx={{ mt: 1 }}>
          {t.my.pinSaved}
        </Typography>
      )}
      {geo && (
        <Alert severity="warning" sx={{ mt: 1.5 }}>
          {geo}
        </Alert>
      )}
      <Box className="rows" sx={{ mt: 2 }}>
        <Tip title={t.my.addPinTip}>
          <Button fullWidth size="large" variant={me.pin ? 'outlined' : 'contained'} startIcon={<MyLocation />} loading={marking} onClick={() => void mark()}>
            {t.my.addPin}
          </Button>
        </Tip>
        {me.pin && (
          <>
            <Tip title={t.my.seePinTip}>
              <Button fullWidth size="large" variant="outlined" startIcon={<MapOutlined />} href={mapLink(me.address, me.pin)} target="_blank" rel="noopener noreferrer">
                {t.my.seePin}
              </Button>
            </Tip>
            <Tip title={t.my.clearPinTip}>
              <Button fullWidth color="error" startIcon={<LocationOffOutlined />} onClick={() => setAsking(true)}>
                {t.my.clearPin}
              </Button>
            </Tip>
          </>
        )}
      </Box>
      <ConfirmDialog open={asking} title={t.my.clearPinTitle} confirmLabel={t.my.clearPin} onClose={() => setAsking(false)} onConfirm={() => void act('/place', { lat: null, lng: null }).catch(notifyError)}>
        {t.my.clearPinBody}
      </ConfirmDialog>
    </Sheet>
  );
}

export function Account() {
  const { my, logout } = useMine();
  const { t, lang, setLang } = useLanguage();
  const { notifyError } = useToast();
  const [open, setOpen] = useState<'me' | 'address' | 'pin' | 'language' | 'install' | 'logout' | null>(null);
  const installing = useInstall();
  const { me, branch } = my;
  const close = () => setOpen(null);
  return (
    <>
      <PageHead title={t.my.nav.account} sub={my.shop.name} />
      <Box className="cards">
        <Row icon={<Person />} title={me.name} sub={me.phone} onClick={() => setOpen('me')} />
        <Row icon={<Place />} title={t.my.addressRow} sub={me.address || t.my.noAddress} onClick={() => setOpen('address')} />
        <Row icon={<Lock />} title={t.settings.changePin} onClick={() => setOpen('pin')} />
        <Row icon={<Language />} title={t.common.language} sub={LANG_NAMES[lang]} onClick={() => setOpen('language')} />
        <ChatRow branch={branch} text={t.my.chatBooking} />
        {(installing === 'ready' || installing === 'ios') && <Row icon={<InstallMobile />} title={t.my.install} onClick={() => (installing === 'ios' ? setOpen('install') : void install())} />}
      </Box>
      <Box sx={{ mt: 2.5, maxWidth: 560 }}>
        <Tip title={t.settings.logoutTip}>
          <Button fullWidth variant="outlined" size="large" startIcon={<Logout />} onClick={() => setOpen('logout')}>
            {t.settings.logout}
          </Button>
        </Tip>
      </Box>
      {open === 'me' && (
        <Sheet title={t.my.me} onClose={close}>
          <Facts
            rows={[
              { label: t.orderForm.name, value: me.name },
              { label: t.my.accountPhone, value: me.phone },
              { label: branch.name, value: branch.address },
            ]}
          />
          <Typography color="textSecondary" sx={{ mt: 1.5, fontSize: '0.875rem' }}>
            {t.my.accountFix}
          </Typography>
        </Sheet>
      )}
      {open === 'address' && <Address onClose={close} />}
      {open === 'language' && (
        <Sheet title={t.common.chooseLanguage} onClose={close}>
          <LanguagePicker value={lang} onChange={setLang} label={t.common.language} />
        </Sheet>
      )}
      {open === 'install' && (
        <Sheet title={t.my.install} onClose={close}>
          <Typography>{t.install.ios}</Typography>
        </Sheet>
      )}
      {open === 'pin' && <ChangePin hint={t.my.pinHint} send={(body) => api('POST', '/my/pin', body)} onClose={close} />}
      <ConfirmDialog open={open === 'logout'} title={t.settings.logoutTitle} confirmLabel={t.settings.logout} onClose={close} onConfirm={() => void logout().catch(notifyError)}>
        {t.my.logoutBody}
      </ConfirmDialog>
    </>
  );
}

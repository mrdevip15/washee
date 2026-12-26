import ChevronRight from '@mui/icons-material/ChevronRight';
import CloudSyncOutlined from '@mui/icons-material/CloudSyncOutlined';
import GroupsOutlined from '@mui/icons-material/GroupsOutlined';
import LocalOfferOutlined from '@mui/icons-material/LocalOfferOutlined';
import Logout from '@mui/icons-material/Logout';
import PasswordOutlined from '@mui/icons-material/PasswordOutlined';
import SlideshowOutlined from '@mui/icons-material/SlideshowOutlined';
import StorefrontOutlined from '@mui/icons-material/StorefrontOutlined';
import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import { useState, type FormEvent } from 'react';
import { PIN_LENGTH } from '../../../../shared/pin';
import { errorText } from '../../lib/api';
import { useSession } from '../../state/app';
import { useLanguage, useT } from '../../state/language';
import { useToast } from '../../state/toast';
import { Block, LanguagePicker, Sheet, Tip } from '../../ui/common';
import { InstallCard } from '../../ui/InstallCard';
import { isPinPairReady, NO_PIN, PinFields, PinInput } from '../../ui/PinFields';

function ChangePin({ onClose }: { onClose: () => void }) {
  const { call } = useSession();
  const t = useT();
  const { notify } = useToast();
  const [current, setCurrent] = useState('');
  const [pins, setPins] = useState(NO_PIN);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (current.length !== PIN_LENGTH || !isPinPairReady(t, pins) || busy) return;
    setBusy(true);
    setFailure(null);
    try {
      await call('POST', '/me/pin', { currentPin: current, newPin: pins.pin });
      notify(t.settings.pinChanged);
      onClose();
    } catch (error) {
      setFailure(error);
      setBusy(false);
    }
  };

  return (
    <Sheet
      form
      title={t.settings.changePin}
      onClose={onClose}
      footer={
        <Button type="submit" form="pin-form" variant="contained" size="large" fullWidth loading={busy} sx={{ minHeight: 56 }}>
          {t.common.save}
        </Button>
      }
    >
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        {t.settings.changePinHint}
      </Typography>
      <Stack component="form" id="pin-form" noValidate onSubmit={submit} spacing={0.5}>
        <PinInput label={t.settings.currentPin} value={current} onValue={setCurrent} error={tried && current.length !== PIN_LENGTH ? t.staff.pinInvalid : null} autoComplete="current-password" />
        <PinFields label={t.settings.newPin} value={pins} onChange={setPins} tried={tried} />
        {failure !== null && <Alert severity="error">{errorText(t, failure)}</Alert>}
      </Stack>
    </Sheet>
  );
}

export function SettingsMenu({ onTour, onLogout }: { onTour: () => void; onLogout: () => void }) {
  const { boot, isOwner, ops } = useSession();
  const { t, lang, setLang } = useLanguage();
  const [changingPin, setChangingPin] = useState(false);

  const shopPages = [
    { path: '/settings/shop', icon: <StorefrontOutlined color="primary" />, title: t.settings.shop, hint: t.settings.shopHint },
    { path: '/settings/services', icon: <LocalOfferOutlined color="primary" />, title: t.settings.services, hint: t.settings.servicesHint },
    { path: '/settings/staff', icon: <GroupsOutlined color="primary" />, title: t.settings.staff, hint: t.settings.staffHint },
  ];
  const pages = [
    ...(isOwner ? shopPages : []),
    { path: '/sync', icon: <CloudSyncOutlined color="primary" />, title: t.sync.title, hint: ops.length ? t.sync.menuPending(ops.length) : t.sync.menuDone },
  ];

  return (
    <Box sx={{ maxWidth: 640, mx: 'auto' }}>
      <Typography variant="h1">{t.settings.title}</Typography>
      <Stack spacing={1} sx={{ mt: 2 }}>
        {pages.map((p) => (
          <a key={p.path} className="menu-row" href={`#${p.path}`}>
            {p.icon}
            <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
              <Typography component="span" sx={{ display: 'block', fontWeight: 800 }}>
                {p.title}
              </Typography>
              <Typography component="span" variant="body2" color="text.secondary" sx={{ display: 'block' }}>
                {p.hint}
              </Typography>
            </Box>
            <ChevronRight />
          </a>
        ))}
      </Stack>

      <Block title={t.settings.appLanguage}>
        <LanguagePicker value={lang} onChange={setLang} label={t.settings.appLanguage} />
      </Block>

      <Block title={t.install.title}>
        <InstallCard />
      </Block>

      <Block title={t.settings.account}>
        <Typography sx={{ mb: 1 }}>
          <b>{boot.me.name}</b> · {boot.me.username} · {boot.me.jobTitle || t.roles[boot.me.role]}
        </Typography>
        <Stack spacing={1} sx={{ '& .MuiButton-root': { justifyContent: 'flex-start', px: 2 } }}>
          <Tip title={t.settings.changePinTip}>
            <Button variant="outlined" startIcon={<PasswordOutlined />} onClick={() => setChangingPin(true)}>
              {t.settings.changePin}
            </Button>
          </Tip>
          <Tip title={t.settings.replayTourTip}>
            <Button variant="outlined" startIcon={<SlideshowOutlined />} onClick={onTour}>
              {t.settings.replayTour}
            </Button>
          </Tip>
          <Tip title={t.settings.logoutTip}>
            <Button variant="outlined" color="error" startIcon={<Logout />} onClick={onLogout}>
              {t.settings.logout}
            </Button>
          </Tip>
        </Stack>
      </Block>
      {changingPin && <ChangePin onClose={() => setChangingPin(false)} />}
    </Box>
  );
}

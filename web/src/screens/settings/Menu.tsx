import ChevronRight from '@mui/icons-material/ChevronRight';
import CloudSyncOutlined from '@mui/icons-material/CloudSyncOutlined';
import ConfirmationNumberOutlined from '@mui/icons-material/ConfirmationNumberOutlined';
import GroupsOutlined from '@mui/icons-material/GroupsOutlined';
import Inventory2Outlined from '@mui/icons-material/Inventory2Outlined';
import LocalShippingOutlined from '@mui/icons-material/LocalShippingOutlined';
import LocalOfferOutlined from '@mui/icons-material/LocalOfferOutlined';
import Logout from '@mui/icons-material/Logout';
import PasswordOutlined from '@mui/icons-material/PasswordOutlined';
import SlideshowOutlined from '@mui/icons-material/SlideshowOutlined';
import StorefrontOutlined from '@mui/icons-material/StorefrontOutlined';
import { Box, Button, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import { useSession } from '../../state/app';
import { useLanguage } from '../../state/language';
import { ChangePin } from '../../ui/ChangePin';
import { Block, LanguagePicker, Tip } from '../../ui/common';
import { InstallCard } from '../../ui/InstallCard';

export function SettingsMenu({ onTour, onLogout }: { onTour: () => void; onLogout: () => void }) {
  const { boot, isOwner, ops, call } = useSession();
  const { t, lang, setLang } = useLanguage();
  const [changingPin, setChangingPin] = useState(false);

  const shopPages = [
    { path: '/settings/shop', icon: <StorefrontOutlined color="primary" />, title: t.settings.shop, hint: t.settings.shopHint },
    { path: '/settings/services', icon: <LocalOfferOutlined color="primary" />, title: t.settings.services, hint: t.settings.servicesHint },
    { path: '/settings/staff', icon: <GroupsOutlined color="primary" />, title: t.settings.staff, hint: t.settings.staffHint },
    { path: '/settings/rules', icon: <LocalShippingOutlined color="primary" />, title: t.rules.title, hint: t.rules.menuHint },
    { path: '/settings/plans', icon: <Inventory2Outlined color="primary" />, title: t.plan.title, hint: t.plan.menuHint },
    { path: '/settings/promos', icon: <ConfirmationNumberOutlined color="primary" />, title: t.promo.title, hint: t.promo.menuHint },
  ];
  const pages = [
    ...(isOwner ? shopPages : []),
    { path: '/sync', icon: <CloudSyncOutlined color="primary" />, title: t.sync.title, hint: ops.length ? t.sync.menuPending(ops.length) : t.sync.menuDone },
  ];

  return (
    <Box sx={{ maxWidth: 1080, mx: 'auto' }}>
      <Typography variant="h1">{t.settings.title}</Typography>
      <Box className="cards" sx={{ mt: 2 }}>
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
      </Box>

      <Box sx={{ maxWidth: 560 }}>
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
      </Box>
      {changingPin && <ChangePin hint={t.settings.changePinHint} send={(body) => call('POST', '/me/pin', body)} onClose={() => setChangingPin(false)} />}
    </Box>
  );
}

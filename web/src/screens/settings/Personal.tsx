import PasswordOutlined from '@mui/icons-material/PasswordOutlined';
import { Box, Button, Typography } from '@mui/material';
import { useState } from 'react';
import { useSession } from '../../state/app';
import { useLanguage, useT } from '../../state/language';
import { Dock, Empty, LanguagePicker, Tip } from '../../ui/common';
import { InstallCard } from '../../ui/InstallCard';
import { OwnPin, PinFirst } from '../../ui/PinFirst';
import { SettingsPage } from './Page';

/** Urusan sendiri dan perangkat ini: terbuka untuk semua peran, tidak hanya Owner. */
export function LanguagePage() {
  const { t, lang, setLang } = useLanguage();
  return (
    <SettingsPage title={t.common.language}>
      <Typography sx={{ mb: 1.25, fontWeight: 700 }}>{t.settings.appLanguage}</Typography>
      <LanguagePicker value={lang} onChange={setLang} label={t.settings.appLanguage} />
    </SettingsPage>
  );
}

export function PinPage() {
  const { boot } = useSession();
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <SettingsPage title={t.settings.changePin}>
      {boot.me.demoPin ? (
        <PinFirst />
      ) : (
        <>
          <Empty icon={<PasswordOutlined />} title={t.settings.changePinTip} body={t.settings.changePinHint} />
          <Dock>
            <Tip title={t.guide.pinTip}>
              <Button fullWidth variant="contained" size="large" startIcon={<PasswordOutlined />} onClick={() => setOpen(true)}>
                {t.guide.pinAction}
              </Button>
            </Tip>
          </Dock>
          {open && <OwnPin onClose={() => setOpen(false)} />}
        </>
      )}
    </SettingsPage>
  );
}

export function InstallPage() {
  const t = useT();
  return (
    <SettingsPage title={t.install.title}>
      <Box>
        <InstallCard />
      </Box>
    </SettingsPage>
  );
}

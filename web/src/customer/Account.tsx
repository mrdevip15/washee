import InstallMobileOutlined from '@mui/icons-material/InstallMobileOutlined';
import Logout from '@mui/icons-material/Logout';
import PasswordOutlined from '@mui/icons-material/PasswordOutlined';
import { Button, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import { api } from '../lib/api';
import { install, useInstall } from '../lib/install';
import { useLanguage } from '../state/language';
import { useToast } from '../state/toast';
import { ChangePin } from '../ui/ChangePin';
import { Block, ConfirmDialog, LanguagePicker, Tip } from '../ui/common';
import { ShopChat } from './parts';
import { useMine } from './state';

export function Account() {
  const { my, logout } = useMine();
  const { t, lang, setLang } = useLanguage();
  const { notifyError } = useToast();
  const [asking, setAsking] = useState<'pin' | 'logout' | null>(null);
  const installing = useInstall();
  const { me, branch } = my;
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
    </>
  );
}

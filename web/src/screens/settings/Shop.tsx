import Check from '@mui/icons-material/Check';
import { Alert, Box, Button, Typography } from '@mui/material';
import { useState, type FormEvent } from 'react';
import type { BootDto } from '../../../../shared/api';
import type { ProfileInput } from '../../../../shared/schemas';
import { errorText } from '../../lib/api';
import { useLeaveGuard } from '../../lib/router';
import { useSession } from '../../state/app';
import { useT } from '../../state/language';
import { useToast } from '../../state/toast';
import { Dock, LanguagePicker, LeaveDialog, Tip } from '../../ui/common';
import { isProfileReady, ProfileFields } from '../../ui/ProfileFields';
import { SettingsPage, useAfterSave } from './Page';

export function ShopSettings() {
  const { boot, branch, call, setBoot } = useSession();
  const t = useT();
  const { notify } = useToast();
  const done = useAfterSave();
  const [saved, setSaved] = useState<ProfileInput>({ shopName: boot.shop.name, address: branch.address, phone: branch.phone, timezone: branch.timezone });
  const [profile, setProfile] = useState(saved);
  const [noteLang, setNoteLang] = useState(boot.shop.noteLang);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);

  const guard = useLeaveGuard(JSON.stringify(profile) !== JSON.stringify(saved) || noteLang !== boot.shop.noteLang);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!isProfileReady(profile) || busy) return;
    setBusy(true);
    setFailure(null);
    try {
      setBoot(await call<BootDto>('PUT', `/settings/branches/${branch.id}`, { ...profile, noteLang }));
      notify(t.settings.saved);
      setSaved(profile);
      guard.release();
      done();
    } catch (error) {
      setFailure(error);
    }
    setBusy(false);
  };

  return (
    <SettingsPage title={t.settings.shop} hint={t.setup.profileHint} onBack={() => guard.leaveTo('/settings')}>
      <Box component="form" noValidate onSubmit={submit}>
        <ProfileFields value={profile} onChange={setProfile} tried={tried} />
        <Typography sx={{ fontWeight: 700, fontSize: '0.8125rem', color: 'text.secondary', mt: 3, mb: 0.75 }}>{t.settings.noteLanguage}</Typography>
        <LanguagePicker value={noteLang} onChange={setNoteLang} label={t.settings.noteLanguage} />
        {failure !== null && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {errorText(t, failure)}
          </Alert>
        )}
        <Dock>
          <Tip title={t.common.saveTip}>
            <Button type="submit" variant="contained" size="large" fullWidth startIcon={<Check />} loading={busy}>
              {t.common.save}
            </Button>
          </Tip>
        </Dock>
      </Box>
      <LeaveDialog guard={guard} />
    </SettingsPage>
  );
}

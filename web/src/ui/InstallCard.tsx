import InstallMobileOutlined from '@mui/icons-material/InstallMobileOutlined';
import { Alert, Button, Typography } from '@mui/material';
import { install, useInstall } from '../lib/install';
import { useT } from '../state/language';
import { Tip } from './common';

/** Memasang aplikasi di perangkat ini, atau penjelasan caranya bila browser tidak menyediakan tombolnya. */
export function InstallCard() {
  const t = useT();
  const state = useInstall();
  if (state === 'ready')
    return (
      <>
        <Typography color="text.secondary" sx={{ mb: 1 }}>
          {t.install.why}
        </Typography>
        <Tip title={t.install.tip}>
          <Button variant="contained" startIcon={<InstallMobileOutlined />} onClick={() => void install()}>
            {t.install.action}
          </Button>
        </Tip>
      </>
    );
  return <Alert severity={state === 'installed' ? 'success' : state === 'insecure' ? 'warning' : 'info'}>{t.install[state]}</Alert>;
}

import LockOutlined from '@mui/icons-material/LockOutlined';
import PasswordOutlined from '@mui/icons-material/PasswordOutlined';
import { Alert, Button } from '@mui/material';
import { useState } from 'react';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { ChangePin } from './ChangePin';
import { Dock, Empty, Tip } from './common';

/** Mengganti PIN staf sendiri. PIN contoh ditolak server, jadi sesudah ini akunnya pasti tidak memakainya lagi. */
export function OwnPin({ onClose }: { onClose: () => void }) {
  const { boot, call, setBoot } = useSession();
  const t = useT();
  return (
    <ChangePin
      hint={t.settings.changePinHint}
      send={async (body) => {
        await call('POST', '/me/pin', body);
        if (boot.me.demoPin) setBoot({ ...boot, me: { ...boot.me, demoPin: false } });
      }}
      onClose={onClose}
    />
  );
}

/** Pengganti isi layar yang dikunci selama Owner masih memakai PIN contoh. Begitu diganti, layar aslinya langsung terbuka. */
export function PinFirst({ compact = false }: { compact?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      {compact ? (
        <Alert severity="warning" sx={{ mt: 2 }}>
          <b>{t.guide.pinTitle}</b>
          <br />
          {t.guide.pinBody}
        </Alert>
      ) : (
        <Empty icon={<LockOutlined />} title={t.guide.pinTitle} body={t.guide.pinBody} />
      )}
      <Dock>
        <Tip title={t.guide.pinTip}>
          <Button fullWidth variant="contained" size="large" startIcon={<PasswordOutlined />} onClick={() => setOpen(true)}>
            {t.guide.pinAction}
          </Button>
        </Tip>
      </Dock>
      {open && <OwnPin onClose={() => setOpen(false)} />}
    </>
  );
}

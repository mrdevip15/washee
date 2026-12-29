import { Stack, Typography } from '@mui/material';
import { useState } from 'react';
import { PIN_LENGTH } from '../../../shared/pin';
import { useSubmit } from '../lib/submit';
import { useT } from '../state/language';
import { useToast } from '../state/toast';
import { FormSheet } from './FormSheet';
import { isPinPairReady, NO_PIN, PinFields, PinInput } from './PinFields';

/** Mengganti PIN sendiri. Server mengeluarkan perangkat lain dan memberi sesi baru untuk yang ini. */
export function ChangePin({ hint, send, onClose }: { hint: string; send: (body: { currentPin: string; newPin: string }) => Promise<unknown>; onClose: () => void }) {
  const t = useT();
  const { notify } = useToast();
  const { busy, failure, submit } = useSubmit();
  const [current, setCurrent] = useState('');
  const [pins, setPins] = useState(NO_PIN);
  const [tried, setTried] = useState(false);
  const save = () => {
    setTried(true);
    if (current.length !== PIN_LENGTH || !isPinPairReady(t, pins)) return;
    void submit(async () => {
      await send({ currentPin: current, newPin: pins.pin });
      notify(t.settings.pinChanged);
      onClose();
    });
  };
  return (
    <FormSheet title={t.settings.changePin} action={t.common.save} busy={busy} failure={failure} onSubmit={save} onClose={onClose}>
      <Typography color="textSecondary">{hint}</Typography>
      <Stack spacing={1.5}>
        <PinInput label={t.settings.currentPin} value={current} onValue={setCurrent} error={tried && current.length !== PIN_LENGTH ? t.staff.pinInvalid : null} autoComplete="current-password" />
        <PinFields label={t.settings.newPin} value={pins} onChange={setPins} tried={tried} />
      </Stack>
    </FormSheet>
  );
}

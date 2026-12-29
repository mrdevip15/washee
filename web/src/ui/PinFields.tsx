import Lock from '@mui/icons-material/Lock';
import VisibilityOffOutlined from '@mui/icons-material/VisibilityOffOutlined';
import VisibilityOutlined from '@mui/icons-material/VisibilityOutlined';
import { InputAdornment, Stack, TextField } from '@mui/material';
import { useState } from 'react';
import type { Dictionary } from '../../../shared/i18n';
import { isWeakPin, PIN_LENGTH, PIN_PATTERN } from '../../../shared/pin';
import { useT } from '../state/language';
import { IconAction } from './common';

interface PinInputProps {
  label: string;
  value: string;
  onValue: (pin: string) => void;
  error?: string | null;
  autoComplete: 'new-password' | 'current-password';
}

export function PinInput({ label, value, onValue, error, autoComplete }: PinInputProps) {
  const t = useT();
  const [visible, setVisible] = useState(false);
  return (
    <TextField
      label={label}
      value={value}
      type={visible ? 'text' : 'password'}
      onChange={(e) => onValue(e.target.value.replace(/\D/g, '').slice(0, PIN_LENGTH))}
      error={!!error}
      helperText={error}
      fullWidth
      slotProps={{
        htmlInput: { inputMode: 'numeric', autoComplete, maxLength: PIN_LENGTH, style: { letterSpacing: '0.3em', fontWeight: 800 } },
        input: {
          startAdornment: (
            <InputAdornment position="start">
              <Lock />
            </InputAdornment>
          ),
          endAdornment: (
            <InputAdornment position="end">
              <IconAction label={visible ? t.staff.hidePin : t.staff.showPin} onClick={() => setVisible((v) => !v)} edge="end">
                {visible ? <VisibilityOffOutlined /> : <VisibilityOutlined />}
              </IconAction>
            </InputAdornment>
          ),
        },
      }}
    />
  );
}

export interface PinPair {
  pin: string;
  again: string;
}
export const NO_PIN: PinPair = { pin: '', again: '' };

export function pinPairError(t: Dictionary, { pin, again }: PinPair): { pin: string | null; again: string | null } {
  const first = !PIN_PATTERN.test(pin) ? t.staff.pinInvalid : isWeakPin(pin) ? t.staff.pinWeak : null;
  return { pin: first, again: pin === again ? null : t.staff.pinMismatch };
}
export const isPinPairReady = (t: Dictionary, pair: PinPair) => Object.values(pinPairError(t, pair)).every((e) => e === null);

/** PIN baru ditulis dua kali. Pesan galat muncul setelah angkanya lengkap atau setelah formulir dicoba. */
export function PinFields({ value, onChange, tried, label }: { value: PinPair; onChange: (pair: PinPair) => void; tried: boolean; label?: string }) {
  const t = useT();
  const errors = pinPairError(t, value);
  return (
    <Stack spacing={1.5}>
      <PinInput
        label={label ?? t.staff.pin}
        value={value.pin}
        onValue={(pin) => onChange({ ...value, pin })}
        error={tried || value.pin.length === PIN_LENGTH ? errors.pin : null}
        autoComplete="new-password"
      />
      <PinInput
        label={t.staff.pinAgain}
        value={value.again}
        onValue={(again) => onChange({ ...value, again })}
        error={tried || value.again.length === PIN_LENGTH ? errors.again : null}
        autoComplete="new-password"
      />
    </Stack>
  );
}

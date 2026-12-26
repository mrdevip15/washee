import { InputAdornment, TextField } from '@mui/material';
import type { ReactNode } from 'react';

interface Props {
  label: string;
  /** Angka saja; kosong berarti tidak diisi. */
  value: string;
  onValue: (digits: string) => void;
  suffix?: string;
  helperText?: ReactNode;
  error?: boolean;
  digits?: number;
}

/** Kolom angka bulat. */
export function NumberField({ label, value, onValue, suffix, helperText, error, digits = 6 }: Props) {
  return (
    <TextField
      label={label}
      value={value}
      onChange={(e) => onValue(e.target.value.replace(/\D/g, '').slice(0, digits))}
      error={error}
      helperText={helperText}
      fullWidth
      slotProps={{ htmlInput: { inputMode: 'numeric', autoComplete: 'off' }, input: suffix ? { endAdornment: <InputAdornment position="end">{suffix}</InputAdornment> } : {} }}
    />
  );
}

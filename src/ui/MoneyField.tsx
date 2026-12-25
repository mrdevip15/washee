import { InputAdornment, TextField } from '@mui/material';
import type { ChangeEvent, ReactNode } from 'react';

const group = (digits: string) => digits.replace(/\B(?=(\d{3})+$)/g, '.');

interface Props {
  label: string;
  /** Angka saja, tanpa titik ("34000"). Titik ribuan hanya tampilan. */
  value: string;
  onValue: (digits: string) => void;
  error?: boolean;
  helperText?: ReactNode;
}

/** Kolom uang: titik ribuan muncul saat mengetik dan kursor tetap di belakang angka yang sama. */
export function MoneyField({ label, value, onValue, error, helperText }: Props) {
  const change = (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const el = e.target;
    const { inputType } = e.nativeEvent as InputEvent;
    // Tempelan "34.000,00": buang desimalnya agar tidak terbaca 3.400.000.
    const raw = inputType === 'insertFromPaste' ? el.value.replace(/,\d{1,2}$/, '') : el.value;
    const digits = raw.replace(/\D/g, '');
    let left = raw.slice(0, el.selectionStart ?? raw.length).replace(/\D/g, '').length;

    const shown = group(digits);
    let caret = 0;
    for (; left > 0; caret++) if (shown[caret] !== '.') left--;
    // Tombol Delete tepat di depan titik: lewati titiknya supaya kursor tidak macet.
    if (inputType === 'deleteContentForward' && shown[caret] === '.') caret++;

    // Ditulis langsung ke input agar nilainya sudah sama saat React merender, sehingga kursor tidak lompat.
    el.value = shown;
    el.setSelectionRange(caret, caret);
    onValue(digits);
  };

  return (
    <TextField
      label={label}
      value={group(value)}
      onChange={change}
      onBlur={() => value && onValue(String(Number(value)))}
      error={error}
      helperText={helperText}
      fullWidth
      slotProps={{
        htmlInput: { inputMode: 'numeric', autoComplete: 'off', maxLength: 11 },
        input: { startAdornment: <InputAdornment position="start">Rp</InputAdornment> },
      }}
    />
  );
}

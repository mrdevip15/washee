import Add from '@mui/icons-material/Add';
import Remove from '@mui/icons-material/Remove';
import { InputAdornment, Stack, TextField } from '@mui/material';
import { useEffect, useRef } from 'react';
import { useT } from '../state/language';
import { IconAction } from './common';

interface Props {
  name: string;
  value: string;
  empty: boolean;
  unit?: string;
  inputMode: 'decimal' | 'numeric';
  error?: boolean;
  disabled?: boolean;
  onType: (text: string) => void;
  onBump: (direction: 1 | -1) => void;
}

/** Tombol minus, angka yang bisa diketik, tombol plus. Selama masih nol hanya tombol plusnya yang tampil. */
export function Stepper({ name, value, empty, unit, inputMode, error, disabled, onType, onBump }: Props) {
  const t = useT();
  const plus = useRef<HTMLButtonElement>(null);
  const typed = useRef<HTMLInputElement>(null);
  const reduced = useRef(false);
  // Minus yang baru menghabiskan angkanya ikut hilang; fokusnya pindah ke plus, bukan ke awal halaman.
  useEffect(() => {
    if (empty && reduced.current) plus.current?.focus();
    reduced.current = false;
  }, [empty]);
  // Angka yang sedang dihapus untuk diganti tetap di tempatnya.
  const open = !empty || (typeof document !== 'undefined' && typed.current !== null && document.activeElement === typed.current);
  return (
    <Stack direction="row" sx={{ alignItems: 'center', ml: 'auto', mr: -0.5, flex: '0 0 auto' }}>
      {open && (
        <>
          <IconAction
            label={t.orderForm.less(name)}
            onClick={() => {
              reduced.current = true;
              onBump(-1);
            }}
            disabled={empty}
          >
            <span className="round-step round-less">
              <Remove fontSize="small" />
            </span>
          </IconAction>
          <TextField
            value={value}
            placeholder="0"
            error={error}
            disabled={disabled}
            onChange={(e) => onType(e.target.value)}
            sx={{
              width: unit ? 66 : 44,
              '& .MuiOutlinedInput-root': { px: 0.25, minHeight: 48, bgcolor: 'transparent' },
              '& .MuiOutlinedInput-notchedOutline': { borderColor: error ? undefined : 'transparent' },
              '& .MuiOutlinedInput-input': { px: 0, py: 1.25 },
              '& .MuiInputAdornment-root': { ml: 0.5, '& p': { color: 'text.primary', fontWeight: 800, fontSize: '0.875rem' } },
            }}
            slotProps={{
              htmlInput: { ref: typed, inputMode, autoComplete: 'off', 'aria-label': t.orderForm.amountOf(name), style: { textAlign: unit ? 'right' : 'center', fontWeight: 800 } },
              input: unit ? { endAdornment: <InputAdornment position="end">{unit}</InputAdornment> } : {},
            }}
          />
        </>
      )}
      <IconAction ref={plus} label={t.orderForm.more(name)} onClick={() => onBump(1)} disabled={disabled}>
        <span className="round-step round-more">
          <Add fontSize="small" />
        </span>
      </IconAction>
    </Stack>
  );
}

import Add from '@mui/icons-material/Add';
import Remove from '@mui/icons-material/Remove';
import { InputAdornment, Stack, TextField } from '@mui/material';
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

/** Tombol minus, angka yang bisa diketik, tombol plus. */
export function Stepper({ name, value, empty, unit, inputMode, error, disabled, onType, onBump }: Props) {
  const t = useT();
  return (
    <Stack direction="row" sx={{ alignItems: 'center', ml: 'auto', flex: '0 0 auto' }}>
      <IconAction label={t.orderForm.less(name)} onClick={() => onBump(-1)} disabled={empty}>
        <Remove />
      </IconAction>
      <TextField
        value={value}
        placeholder="0"
        error={error}
        disabled={disabled}
        onChange={(e) => onType(e.target.value)}
        sx={{ width: unit ? 90 : 68, '& .MuiOutlinedInput-root': { px: 1.25 }, '& .MuiOutlinedInput-input': { px: 0 }, '& .MuiInputAdornment-root': { ml: 0.75 } }}
        slotProps={{
          htmlInput: { inputMode, autoComplete: 'off', 'aria-label': t.orderForm.amountOf(name), style: { textAlign: unit ? 'right' : 'center', fontWeight: 800 } },
          input: unit ? { endAdornment: <InputAdornment position="end">{unit}</InputAdornment> } : {},
        }}
      />
      <IconAction label={t.orderForm.more(name)} onClick={() => onBump(1)} color="primary" disabled={disabled}>
        <Add />
      </IconAction>
    </Stack>
  );
}

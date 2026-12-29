import Phone from '@mui/icons-material/Phone';
import Place from '@mui/icons-material/Place';
import Schedule from '@mui/icons-material/Schedule';
import Storefront from '@mui/icons-material/Storefront';
import { InputAdornment, MenuItem, Stack, TextField } from '@mui/material';
import type { ReactNode } from 'react';
import { TIMEZONE_ABBR, TIMEZONES, type Timezone } from '../../../shared/domain';
import { isPhone } from '../../../shared/phone';
import type { ProfileInput } from '../../../shared/schemas';
import { useT } from '../state/language';

/** Mengikuti zona waktu perangkat bila termasuk Indonesia. */
export const newProfile = (): ProfileInput => {
  const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return { shopName: '', address: '', phone: '', timezone: TIMEZONES.find((z) => z === here) ?? 'Asia/Jakarta' };
};

export const isProfileReady = (p: ProfileInput) => !!p.shopName.trim() && !!p.address.trim() && isPhone(p.phone);

const lead = (icon: ReactNode) => ({ startAdornment: <InputAdornment position="start">{icon}</InputAdornment> });

export function ProfileFields({ value, onChange, tried }: { value: ProfileInput; onChange: (next: ProfileInput) => void; tried: boolean }) {
  const t = useT();
  const missing = (text: string) => tried && !text.trim();
  const badPhone = tried && !isPhone(value.phone);
  return (
    <Stack spacing={1.5}>
      <TextField
        label={t.profile.shopName}
        value={value.shopName}
        onChange={(e) => onChange({ ...value, shopName: e.target.value })}
        error={missing(value.shopName)}
        helperText={missing(value.shopName) ? t.profile.required : undefined}
        fullWidth
        slotProps={{ htmlInput: { maxLength: 80, autoComplete: 'organization' }, input: lead(<Storefront />) }}
      />
      <TextField
        label={t.profile.phone}
        value={value.phone}
        onChange={(e) => onChange({ ...value, phone: e.target.value })}
        error={badPhone}
        helperText={badPhone ? t.profile.phoneInvalid : undefined}
        fullWidth
        slotProps={{ htmlInput: { maxLength: 24, inputMode: 'tel', autoComplete: 'tel' }, input: lead(<Phone />) }}
      />
      <TextField
        label={t.profile.address}
        value={value.address}
        onChange={(e) => onChange({ ...value, address: e.target.value })}
        error={missing(value.address)}
        helperText={missing(value.address) ? t.profile.required : undefined}
        fullWidth
        multiline
        maxRows={3}
        slotProps={{ htmlInput: { maxLength: 200, autoComplete: 'street-address' }, input: lead(<Place />) }}
      />
      <TextField select label={t.profile.timezone} value={value.timezone} onChange={(e) => onChange({ ...value, timezone: e.target.value as Timezone })} fullWidth slotProps={{ input: lead(<Schedule />) }}>
        {TIMEZONES.map((zone) => (
          <MenuItem key={zone} value={zone} sx={{ minHeight: 48 }}>
            {TIMEZONE_ABBR[zone]} · {t.profile.timezones[zone]}
          </MenuItem>
        ))}
      </TextField>
    </Stack>
  );
}

import { MenuItem, Stack, TextField } from '@mui/material';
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

export function ProfileFields({ value, onChange, tried }: { value: ProfileInput; onChange: (next: ProfileInput) => void; tried: boolean }) {
  const t = useT();
  const missing = (text: string) => tried && !text.trim();
  const badPhone = tried && !isPhone(value.phone);
  return (
    <Stack spacing={0.5}>
      <TextField
        label={t.profile.shopName}
        value={value.shopName}
        onChange={(e) => onChange({ ...value, shopName: e.target.value })}
        error={missing(value.shopName)}
        helperText={missing(value.shopName) ? t.profile.required : ' '}
        fullWidth
        slotProps={{ htmlInput: { maxLength: 80, autoComplete: 'organization' } }}
      />
      <TextField
        label={t.profile.address}
        value={value.address}
        onChange={(e) => onChange({ ...value, address: e.target.value })}
        error={missing(value.address)}
        helperText={missing(value.address) ? t.profile.required : ' '}
        fullWidth
        multiline
        maxRows={3}
        slotProps={{ htmlInput: { maxLength: 200, autoComplete: 'street-address' } }}
      />
      <TextField
        label={t.profile.phone}
        value={value.phone}
        onChange={(e) => onChange({ ...value, phone: e.target.value })}
        error={badPhone}
        helperText={badPhone ? t.profile.phoneInvalid : ' '}
        fullWidth
        slotProps={{ htmlInput: { maxLength: 24, inputMode: 'tel', autoComplete: 'tel' } }}
      />
      <TextField select label={t.profile.timezone} value={value.timezone} onChange={(e) => onChange({ ...value, timezone: e.target.value as Timezone })} fullWidth>
        {TIMEZONES.map((zone) => (
          <MenuItem key={zone} value={zone} sx={{ minHeight: 48 }}>
            {TIMEZONE_ABBR[zone]} · {t.profile.timezones[zone]}
          </MenuItem>
        ))}
      </TextField>
    </Stack>
  );
}

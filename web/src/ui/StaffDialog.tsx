import CheckRounded from '@mui/icons-material/CheckRounded';
import { Alert, Button, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useState, type FormEvent, type ReactNode } from 'react';
import { STAFF_ROLES, type StaffRole } from '../../../shared/domain';
import { USERNAME_PATTERN } from '../../../shared/pin';
import { errorText } from '../lib/api';
import { useT } from '../state/language';
import { Chips } from './Chips';
import { Sheet, Tip } from './common';
import { isPinPairReady, NO_PIN, PinFields } from './PinFields';

export interface StaffValues {
  name: string;
  jobTitle: string;
  username: string;
  role: StaffRole;
}

/** "Bu Sari Dewi" menjadi "busari"; tetap bisa diganti. */
export const suggestUsername = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z0-9 ]/g, '')
    .trim()
    .split(/\s+/)
    .reduce((made, word) => (made.length < 3 ? made + word : made), '')
    .slice(0, 32);

interface Props {
  title: string;
  /** Tanpa ini formulirnya untuk staf baru, lengkap dengan PIN. */
  initial?: StaffValues;
  onSave: (values: StaffValues, pin: string) => void | Promise<void>;
  onClose: () => void;
  /** Aksi lain untuk akun yang sudah ada. */
  children?: ReactNode;
}

const OTHER = 'other';

export function StaffDialog({ title, initial, onSave, onClose, children }: Props) {
  const t = useT();
  const [name, setName] = useState(initial?.name ?? '');
  const [jobTitle, setJobTitle] = useState(initial?.jobTitle ?? '');
  // Tugas disimpan sebagai tulisan biasa; pilihannya hanya mempercepat yang paling sering.
  const jobs: string[] = Object.values(t.staff.jobs);
  const [job, setJob] = useState(() => (!jobTitle ? null : jobs.includes(jobTitle) ? jobTitle : OTHER));
  const [typedUsername, setUsername] = useState<string | null>(initial?.username ?? null);
  const [role, setRole] = useState<StaffRole>(initial?.role ?? 'ADMIN');
  const [pins, setPins] = useState(NO_PIN);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);

  const username = typedUsername ?? suggestUsername(name);
  const badUsername = !USERNAME_PATTERN.test(username);
  const valid = !!name.trim() && !badUsername && (!!initial || isPinPairReady(t, pins));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!valid || busy) return;
    setBusy(true);
    setFailure(null);
    try {
      await onSave({ name: name.trim(), jobTitle: jobTitle.trim(), username, role }, pins.pin);
      onClose();
    } catch (error) {
      setFailure(error);
      setBusy(false);
    }
  };

  return (
    <Sheet
      form
      title={title}
      onClose={onClose}
      footer={
        <Tip title={t.common.save}>
          <Button type="submit" form="staff-form" variant="contained" size="large" fullWidth startIcon={<CheckRounded />} loading={busy} loadingPosition="start">
            {t.common.save}
          </Button>
        </Tip>
      }
    >
      <Stack component="form" id="staff-form" noValidate onSubmit={submit} spacing={1.5}>
        <TextField
          label={t.staff.name}
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={tried && !name.trim()}
          helperText={tried && !name.trim() ? t.profile.required : undefined}
          fullWidth
          slotProps={{ htmlInput: { maxLength: 60, autoComplete: 'off' } }}
        />
        <div>
          <Typography variant="body2" sx={{ mb: 0.75, fontWeight: 700 }}>
            {t.staff.job}
          </Typography>
          <Chips
            label={t.staff.job}
            options={[...jobs.map((name) => ({ value: name, label: name })), { value: OTHER, label: t.staff.jobOther }]}
            value={job}
            onChange={(next) => {
              // Ketukan kedua melepas pilihannya; tugas memang boleh kosong.
              const off = next === job;
              setJob(off ? null : next);
              setJobTitle(off || next === OTHER ? '' : next);
            }}
          />
        </div>
        {job === OTHER && <TextField label={t.staff.jobTitle} value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} fullWidth slotProps={{ htmlInput: { maxLength: 60, autoComplete: 'off' } }} />}
        <TextField
          label={t.staff.username}
          value={username}
          onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s/g, ''))}
          error={tried && badUsername}
          helperText={tried && badUsername ? t.staff.usernameInvalid : t.staff.usernameHint}
          fullWidth
          slotProps={{ htmlInput: { maxLength: 32, autoComplete: 'off', autoCapitalize: 'none', spellCheck: false } }}
        />
        <Typography id="staff-role" variant="body2" sx={{ fontWeight: 700, pt: 1.5 }}>
          {t.staff.role}
        </Typography>
        <ToggleButtonGroup exclusive fullWidth color="primary" value={role} onChange={(_, v: StaffRole | null) => v && setRole(v)} aria-labelledby="staff-role">
          {[...STAFF_ROLES].reverse().map((r) => (
            <ToggleButton key={r} value={r}>
              {t.roles[r]}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <Typography variant="body2" color="textSecondary" sx={{ pb: 2 }}>
          {t.staff.roleHint[role]}
        </Typography>
        {!initial && <PinFields value={pins} onChange={setPins} tried={tried} />}
        {failure !== null && <Alert severity="error">{errorText(t, failure)}</Alert>}
        {children}
      </Stack>
    </Sheet>
  );
}

import CheckRounded from '@mui/icons-material/CheckRounded';
import { Alert, Button, FormControlLabel, InputAdornment, Stack, Switch, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useState, type FormEvent } from 'react';
import { UNITS, type Unit } from '../../../shared/domain';
import type { ServiceUpdateInput } from '../../../shared/schemas';
import { errorText } from '../lib/api';
import { useT } from '../state/language';
import { Sheet, Tip } from './common';
import { MoneyField } from './MoneyField';

export type ServiceValues = ServiceUpdateInput;

export const NEW_SERVICE: ServiceValues = { name: '', nameEn: '', unit: 'kg', priceRegular: 0, hoursRegular: 48, priceExpress: null, hoursExpress: null, active: true };

interface Props {
  title: string;
  initial: ServiceValues;
  /** Layanan yang sudah dipakai toko bisa berhenti ditawarkan; saat setup belum perlu. */
  withActive?: boolean;
  onSave: (values: ServiceValues) => void | Promise<void>;
  onClose: () => void;
}

const MAX_HOURS = 24 * 60;
const hoursOf = (text: string) => {
  const n = Number(text);
  return text && Number.isInteger(n) && n >= 1 && n <= MAX_HOURS ? n : null;
};

export function ServiceDialog({ title, initial, withActive, onSave, onClose }: Props) {
  const t = useT();
  const [name, setName] = useState(initial.name);
  const [nameEn, setNameEn] = useState(initial.nameEn);
  const [unit, setUnit] = useState<Unit>(initial.unit);
  const [price, setPrice] = useState(initial.priceRegular ? String(initial.priceRegular) : '');
  const [hours, setHours] = useState(String(initial.hoursRegular));
  const [express, setExpress] = useState(initial.priceExpress !== null);
  const [priceExpress, setPriceExpress] = useState(initial.priceExpress ? String(initial.priceExpress) : '');
  const [hoursExpress, setHoursExpress] = useState(String(initial.hoursExpress ?? 6));
  const [active, setActive] = useState(initial.active);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);

  const required = (text: string) => (tried && !text.trim() ? t.profile.required : ' ');
  const badHours = (text: string) => tried && hoursOf(text) === null;
  const valid = !!name.trim() && !!price && hoursOf(hours) !== null && (!express || (!!priceExpress && hoursOf(hoursExpress) !== null));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!valid || busy) return;
    setBusy(true);
    setFailure(null);
    try {
      await onSave({
        name: name.trim(),
        nameEn: nameEn.trim(),
        unit,
        priceRegular: Number(price),
        hoursRegular: Number(hours),
        priceExpress: express ? Number(priceExpress) : null,
        hoursExpress: express ? Number(hoursExpress) : null,
        active,
      });
      onClose();
    } catch (error) {
      setFailure(error);
      setBusy(false);
    }
  };

  const hoursField = (label: string, value: string, onValue: (text: string) => void) => (
    <TextField
      label={label}
      value={value}
      onChange={(e) => onValue(e.target.value.replace(/\D/g, '').slice(0, 4))}
      error={badHours(value)}
      helperText={badHours(value) ? t.service.invalidHours : ' '}
      fullWidth
      slotProps={{ htmlInput: { inputMode: 'numeric', autoComplete: 'off' }, input: { endAdornment: <InputAdornment position="end">{t.service.hoursSuffix}</InputAdornment> } }}
    />
  );

  return (
    <Sheet
      form
      title={title}
      onClose={onClose}
      footer={
        <Tip title={t.common.save}>
          <Button type="submit" form="service-form" variant="contained" size="large" fullWidth startIcon={<CheckRounded />} loading={busy} loadingPosition="start">
            {t.common.save}
          </Button>
        </Tip>
      }
    >
      <Stack component="form" id="service-form" noValidate onSubmit={submit} spacing={0.5}>
        <TextField label={t.service.name} value={name} onChange={(e) => setName(e.target.value)} error={tried && !name.trim()} helperText={required(name)} fullWidth slotProps={{ htmlInput: { maxLength: 60 } }} />
        <TextField label={t.service.nameEn} value={nameEn} onChange={(e) => setNameEn(e.target.value)} helperText={t.service.nameEnHint} fullWidth slotProps={{ htmlInput: { maxLength: 60 } }} />
        <Typography id="service-unit" variant="body2" sx={{ fontWeight: 700, pt: 1.5 }}>
          {t.service.unit}
        </Typography>
        <ToggleButtonGroup exclusive fullWidth color="primary" value={unit} onChange={(_, v: Unit | null) => v && setUnit(v)} aria-labelledby="service-unit" sx={{ pb: 2 }}>
          {UNITS.map((u) => (
            <ToggleButton key={u} value={u} sx={{ lineHeight: 1.2 }}>
              {t.unitNames[u]}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'flex-start' }}>
          <MoneyField label={t.service.regular} value={price} onValue={setPrice} error={tried && !price} helperText={required(price)} />
          {hoursField(t.service.regularHours, hours, setHours)}
        </Stack>
        <FormControlLabel control={<Switch checked={express} onChange={(_, on) => setExpress(on)} />} label={t.service.hasExpress} sx={{ minHeight: 48, pb: 1 }} />
        {express && (
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'flex-start' }}>
            <MoneyField label={t.service.express} value={priceExpress} onValue={setPriceExpress} error={tried && !priceExpress} helperText={required(priceExpress)} />
            {hoursField(t.service.expressHours, hoursExpress, setHoursExpress)}
          </Stack>
        )}
        {withActive && <FormControlLabel control={<Switch checked={active} onChange={(_, on) => setActive(on)} />} label={t.service.active} sx={{ minHeight: 48 }} />}
        {failure !== null && <Alert severity="error">{errorText(t, failure)}</Alert>}
      </Stack>
    </Sheet>
  );
}

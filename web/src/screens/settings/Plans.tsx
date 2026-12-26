import Add from '@mui/icons-material/Add';
import EditOutlined from '@mui/icons-material/EditOutlined';
import { Alert, Box, Button, Chip, FormControlLabel, InputAdornment, MenuItem, Stack, Switch, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import type { BootDto, PlanDto } from '../../../../shared/api';
import { localName } from '../../../../shared/i18n';
import { parseQty } from '../../../../shared/pricing';
import { newId } from '../../lib/id';
import { useSubmit } from '../../lib/submit';
import { useSession } from '../../state/app';
import { useLanguage } from '../../state/language';
import { useToast } from '../../state/toast';
import { IconAction, Tip } from '../../ui/common';
import { FormSheet } from '../../ui/FormSheet';
import { MoneyField } from '../../ui/MoneyField';
import { NumberField } from '../../ui/NumberField';
import { SettingsPage } from './Page';

function PlanDialog({ plan, onClose }: { plan: PlanDto | null; onClose: () => void }) {
  const { boot, f, call, setBoot } = useSession();
  const { t, lang } = useLanguage();
  const { notify } = useToast();
  const { busy, failure, submit } = useSubmit();
  const kilos = boot.services.filter((s) => s.unit === 'kg' && (s.active || s.id === plan?.serviceId));
  const [id] = useState(newId);
  const [serviceId, setServiceId] = useState(plan?.serviceId ?? kilos[0]?.id ?? '');
  const [name, setName] = useState(plan?.name ?? '');
  const [nameEn, setNameEn] = useState(plan?.nameEn ?? '');
  const [qty, setQty] = useState(plan ? String(plan.qtyCenti / 100).replace('.', lang === 'id' ? ',' : '.') : '');
  const [price, setPrice] = useState(plan ? String(plan.price) : '');
  const [days, setDays] = useState(plan ? String(plan.validDays ?? '') : '90');
  const [active, setActive] = useState(plan?.active ?? true);
  const qtyCenti = qty ? parseQty(qty) : null;
  const service = kilos.find((s) => s.id === serviceId);
  // Pembanding supaya Owner langsung melihat potongannya.
  const usual = service && qtyCenti ? Math.round((service.priceRegular * qtyCenti) / 100) : 0;
  const ready = !!name.trim() && !!service && !!qtyCenti && !!Number(price);
  const save = () =>
    submit(async () => {
      const fields = { serviceId, name: name.trim(), nameEn: nameEn.trim(), qtyCenti, price: Number(price), validDays: Number(days) || null };
      setBoot(plan ? await call<BootDto>('PUT', `/settings/plans/${plan.id}`, { ...fields, active }) : await call<BootDto>('POST', '/settings/plans', { id, ...fields }));
      notify(t.plan.saved);
      onClose();
    });
  return (
    <FormSheet title={plan ? t.plan.editTitle : t.plan.add} action={t.common.save} busy={busy} failure={failure} blocked={!ready} onSubmit={() => void save()} onClose={onClose}>
      <TextField label={t.plan.name} value={name} onChange={(e) => setName(e.target.value)} placeholder={t.plan.nameExample} fullWidth slotProps={{ htmlInput: { maxLength: 60 } }} />
      <TextField label={t.service.nameEn} value={nameEn} onChange={(e) => setNameEn(e.target.value)} fullWidth slotProps={{ htmlInput: { maxLength: 60 } }} />
      <TextField select label={t.plan.service} value={serviceId} onChange={(e) => setServiceId(e.target.value)} helperText={t.plan.serviceHint} fullWidth>
        {kilos.map((s) => (
          <MenuItem key={s.id} value={s.id}>
            {localName(s, lang)}
          </MenuItem>
        ))}
      </TextField>
      <TextField
        label={t.plan.qty}
        value={qty}
        onChange={(e) => setQty(e.target.value.replace(/[^\d.,]/g, '').slice(0, 7))}
        error={!!qty && !qtyCenti}
        fullWidth
        slotProps={{ htmlInput: { inputMode: 'decimal', autoComplete: 'off' }, input: { endAdornment: <InputAdornment position="end">{t.units.kg}</InputAdornment> } }}
      />
      <MoneyField label={t.plan.price} value={price} onValue={setPrice} helperText={usual ? t.plan.usual(f.money(usual)) : undefined} />
      <NumberField label={t.plan.validDays} value={days} onValue={setDays} suffix={t.plan.days} digits={4} helperText={t.plan.validHint} />
      {plan && <FormControlLabel control={<Switch checked={active} onChange={(_, on) => setActive(on)} />} label={t.plan.active} sx={{ minHeight: 48 }} />}
      {plan && (
        <Typography variant="body2" color="text.secondary">
          {t.plan.soldHint}
        </Typography>
      )}
    </FormSheet>
  );
}

export function PlanSettings() {
  const { boot, f } = useSession();
  const { t, lang } = useLanguage();
  const [open, setOpen] = useState<PlanDto | 'new' | null>(null);
  const hasKilos = boot.services.some((s) => s.unit === 'kg' && s.active);
  return (
    <SettingsPage title={t.plan.title} hint={t.plan.hint}>
      {!hasKilos && <Alert severity="info">{t.plan.needsKilo}</Alert>}
      {boot.plans.length === 0 && hasKilos && <Typography color="text.secondary">{t.plan.empty}</Typography>}
      <Stack spacing={1}>
        {boot.plans.map((p) => {
          const service = boot.services.find((s) => s.id === p.serviceId);
          return (
            <Box key={p.id} className="menu-row" sx={{ opacity: p.active ? 1 : 0.75 }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography sx={{ fontWeight: 800 }}>{localName(p, lang)}</Typography>
                <Typography variant="body2">{f.money(p.price)}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {t.wallet.planLine(`${f.qty(p.qtyCenti)} kg`, service ? localName(service, lang) : '', p.validDays ? t.wallet.validDays(p.validDays) : t.wallet.noExpiry)}
                </Typography>
                {!p.active && <Chip size="small" label={t.plan.inactive} sx={{ mt: 0.5 }} />}
              </Box>
              <IconAction label={t.plan.edit(localName(p, lang))} onClick={() => setOpen(p)}>
                <EditOutlined />
              </IconAction>
            </Box>
          );
        })}
      </Stack>
      <Tip title={t.plan.addTip}>
        <Button variant="contained" size="large" startIcon={<Add />} disabled={!hasKilos} onClick={() => setOpen('new')} sx={{ mt: 2, minHeight: 56 }}>
          {t.plan.add}
        </Button>
      </Tip>
      {open && <PlanDialog plan={open === 'new' ? null : open} onClose={() => setOpen(null)} />}
    </SettingsPage>
  );
}

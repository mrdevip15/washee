import Add from '@mui/icons-material/Add';
import EditOutlined from '@mui/icons-material/EditOutlined';
import { Alert, Box, Button, Chip, FormControlLabel, Stack, Switch, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useCallback, useEffect, useState } from 'react';
import type { BootDto, PromoRowDto } from '../../../../shared/api';
import { PROMO_CODE_PATTERN, promoCode } from '../../../../shared/charge';
import { dayOf } from '../../../../shared/days';
import { PROMO_KINDS, type PromoKind } from '../../../../shared/domain';
import { localName } from '../../../../shared/i18n';
import { errorText } from '../../lib/api';
import { newId } from '../../lib/id';
import { useSubmit } from '../../lib/submit';
import { promoValueText } from '../../lib/wallet-text';
import { useSession } from '../../state/app';
import { useLanguage, useT } from '../../state/language';
import { useToast } from '../../state/toast';
import { IconAction, Tip } from '../../ui/common';
import { FormSheet } from '../../ui/FormSheet';
import { MoneyField } from '../../ui/MoneyField';
import { NumberField } from '../../ui/NumberField';
import { SettingsPage } from './Page';

function PromoDialog({ promo, onClose, onSaved }: { promo: PromoRowDto | null; onClose: () => void; onSaved: (list: PromoRowDto[]) => void }) {
  const { branch, now, call } = useSession();
  const t = useT();
  const { busy, failure, submit } = useSubmit();
  const [id] = useState(newId);
  const [code, setCode] = useState(promo?.code ?? '');
  const [title, setTitle] = useState(promo?.title ?? '');
  const [titleEn, setTitleEn] = useState(promo?.titleEn ?? '');
  const [kind, setKind] = useState<PromoKind>(promo?.kind ?? 'percent');
  const [value, setValue] = useState(promo ? String(promo.value) : '');
  const [maxDiscount, setMaxDiscount] = useState(promo?.maxDiscount ? String(promo.maxDiscount) : '');
  const [minSpend, setMinSpend] = useState(promo?.minSpend ? String(promo.minSpend) : '');
  const [startsOn, setStartsOn] = useState(promo?.startsOn ?? dayOf(now, branch.timezone));
  const [endsOn, setEndsOn] = useState(promo?.endsOn ?? '');
  const [quota, setQuota] = useState(promo?.quota ? String(promo.quota) : '');
  const [perCustomer, setPerCustomer] = useState(promo ? String(promo.perCustomer ?? '') : '1');
  const [listed, setListed] = useState(promo?.listed ?? true);
  const [active, setActive] = useState(promo?.active ?? true);

  // Nilai promo yang sudah dipakai dikunci server, supaya nota lama tetap bisa dijelaskan.
  const locked = !!promo?.used;
  const amount = Number(value) || 0;
  const badCode = !!code && !PROMO_CODE_PATTERN.test(promoCode(code));
  const badValue = kind === 'percent' && amount > 100;
  const badEnd = !!endsOn && endsOn < startsOn;
  const ready = !!title.trim() && amount > 0 && !badValue && !!startsOn && !badEnd && (!!promo || (!!code && !badCode));
  const save = () =>
    submit(async () => {
      const fields = {
        title: title.trim(),
        titleEn: titleEn.trim(),
        kind,
        value: amount,
        maxDiscount: kind === 'percent' && Number(maxDiscount) ? Number(maxDiscount) : null,
        minSpend: Number(minSpend) || 0,
        startsOn,
        endsOn: endsOn || null,
        quota: Number(quota) || null,
        perCustomer: Number(perCustomer) || null,
        listed,
      };
      onSaved(promo ? await call<PromoRowDto[]>('PUT', `/settings/promos/${promo.id}`, { ...fields, active }) : await call<PromoRowDto[]>('POST', '/settings/promos', { id, code: promoCode(code), ...fields }));
      onClose();
    });
  return (
    <FormSheet title={promo ? t.promo.editTitle(promo.code) : t.promo.add} action={t.common.save} busy={busy} failure={failure} blocked={!ready} onSubmit={() => void save()} onClose={onClose}>
      {locked && <Alert severity="info">{t.promo.lockedHint}</Alert>}
      {!promo && (
        <TextField
          label={t.promo.code}
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 24))}
          error={badCode}
          helperText={t.promo.codeHint}
          fullWidth
          slotProps={{ htmlInput: { autoComplete: 'off', autoCapitalize: 'characters' } }}
        />
      )}
      <TextField label={t.promo.name} value={title} onChange={(e) => setTitle(e.target.value)} fullWidth slotProps={{ htmlInput: { maxLength: 80 } }} />
      <TextField label={t.promo.nameEn} value={titleEn} onChange={(e) => setTitleEn(e.target.value)} fullWidth slotProps={{ htmlInput: { maxLength: 80 } }} />
      <ToggleButtonGroup exclusive fullWidth color="primary" value={kind} disabled={locked} onChange={(_, v: PromoKind | null) => v && setKind(v)} aria-label={t.promo.kind}>
        {PROMO_KINDS.map((k) => (
          <ToggleButton key={k} value={k}>
            {t.promo.kinds[k]}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      {!locked && kind === 'percent' && <NumberField label={t.promo.percent} value={value} onValue={setValue} suffix="%" digits={3} error={badValue} />}
      {!locked && kind === 'amount' && <MoneyField label={t.promo.amount} value={value} onValue={setValue} />}
      {!locked && kind === 'percent' && <MoneyField label={t.promo.maxDiscount} value={maxDiscount} onValue={setMaxDiscount} />}
      {!locked && <MoneyField label={t.promo.minSpend} value={minSpend} onValue={setMinSpend} />}
      <Stack direction="row" spacing={1.5}>
        <TextField type="date" label={t.promo.starts} value={startsOn} disabled={locked} onChange={(e) => setStartsOn(e.target.value)} fullWidth slotProps={{ inputLabel: { shrink: true } }} />
        <TextField type="date" label={t.promo.ends} value={endsOn} onChange={(e) => setEndsOn(e.target.value)} error={badEnd} fullWidth slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: startsOn } }} />
      </Stack>
      <Stack direction="row" spacing={1.5}>
        <NumberField label={t.promo.quota} value={quota} onValue={setQuota} />
        <NumberField label={t.promo.perCustomer} value={perCustomer} onValue={setPerCustomer} digits={3} />
      </Stack>
      <Typography variant="body2" color="text.secondary">
        {t.promo.emptyMeans}
      </Typography>
      <FormControlLabel control={<Switch checked={listed} onChange={(_, on) => setListed(on)} />} label={t.promo.listed} sx={{ minHeight: 48 }} />
      {promo && <FormControlLabel control={<Switch checked={active} onChange={(_, on) => setActive(on)} />} label={t.promo.active} sx={{ minHeight: 48 }} />}
    </FormSheet>
  );
}

export function PromoSettings() {
  const { branch, f, now, call, setBoot } = useSession();
  const { t, lang } = useLanguage();
  const { notify } = useToast();
  const [promos, setPromos] = useState<PromoRowDto[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [open, setOpen] = useState<PromoRowDto | 'new' | null>(null);
  const load = useCallback(() => {
    setFailure(null);
    call<PromoRowDto[]>('GET', '/settings/promos').then(setPromos, setFailure);
  }, [call]);
  useEffect(load, [load]);
  const saved = (list: PromoRowDto[]) => {
    setPromos(list);
    notify(t.promo.saved);
    // Formulir pesanan memakai daftar promo yang ikut dimuat bersama pengaturan.
    void call<BootDto>('GET', '/me').then(setBoot, () => {});
  };
  const today = dayOf(now, branch.timezone);
  const isOver = (p: PromoRowDto) => !p.active || (p.endsOn !== null && p.endsOn < today);
  const state = (p: PromoRowDto) => (!p.active ? t.promo.turnedOff : isOver(p) ? t.promo.ended : p.startsOn > today ? t.promo.soon(f.day(p.startsOn, now)) : null);
  return (
    <SettingsPage list title={t.promo.title} hint={t.promo.hint}>
      {failure !== null && (
        <Alert severity="warning" action={<Button color="inherit" onClick={load}>{t.common.retry}</Button>}>
          {errorText(t, failure)}
        </Alert>
      )}
      {promos?.length === 0 && <Typography color="text.secondary">{t.promo.empty}</Typography>}
      <Box className="cards">
        {promos?.toSorted((a, b) => Number(isOver(a)) - Number(isOver(b))).map((p) => {
          const note = state(p);
          return (
            <Box key={p.id} className="menu-row" sx={{ opacity: note ? 0.8 : 1 }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography sx={{ fontWeight: 800, overflowWrap: 'anywhere' }}>{p.code}</Typography>
                <Typography variant="body2">{localName({ name: p.title, nameEn: p.titleEn }, lang)}</Typography>
                <Typography variant="body2" color="text.secondary">
                  {promoValueText(p, t, f)}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {p.quota ? t.promo.usedOf(p.used, p.quota, f.money(p.given)) : t.promo.used(p.used, f.money(p.given))}
                </Typography>
                {note && <Chip size="small" label={note} sx={{ mt: 0.5 }} />}
              </Box>
              <IconAction label={t.promo.editTitle(p.code)} onClick={() => setOpen(p)}>
                <EditOutlined />
              </IconAction>
            </Box>
          );
        })}
      </Box>
      <Tip title={t.promo.addTip}>
        <Button variant="contained" size="large" startIcon={<Add />} disabled={!promos} onClick={() => setOpen('new')} sx={{ mt: 2, minHeight: 56 }}>
          {t.promo.add}
        </Button>
      </Tip>
      {open && <PromoDialog promo={open === 'new' ? null : open} onClose={() => setOpen(null)} onSaved={saved} />}
    </SettingsPage>
  );
}

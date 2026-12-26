import Add from '@mui/icons-material/Add';
import ArrowBack from '@mui/icons-material/ArrowBack';
import ArrowForward from '@mui/icons-material/ArrowForward';
import CheckRounded from '@mui/icons-material/CheckRounded';
import DeleteOutlined from '@mui/icons-material/DeleteOutlined';
import EditOutlined from '@mui/icons-material/EditOutlined';
import { Alert, Box, Button, Checkbox, Stack, TextField, Typography } from '@mui/material';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { BootDto } from '../../../shared/api';
import { TIMEZONE_ABBR } from '../../../shared/domain';
import { BRAND, formatters, localName } from '../../../shared/i18n';
import { USERNAME_PATTERN } from '../../../shared/pin';
import { SERVICE_PRESETS } from '../../../shared/presets';
import type { ProfileInput, ServiceInput, StaffCreateInput } from '../../../shared/schemas';
import { api, ApiFailure, errorText, failedWith } from '../lib/api';
import { newId } from '../lib/id';
import { tab } from '../lib/storage';
import { useApp } from '../state/app';
import { useLanguage, useT } from '../state/language';
import { useToast } from '../state/toast';
import { Art, ConfirmDialog, IconAction, LanguagePicker, Tip } from '../ui/common';
import { isPinPairReady, NO_PIN, PinFields } from '../ui/PinFields';
import { isProfileReady, newProfile, ProfileFields } from '../ui/ProfileFields';
import { NEW_SERVICE, ServiceDialog } from '../ui/ServiceDialog';
import { StaffDialog, suggestUsername } from '../ui/StaffDialog';

type ServiceDraft = ServiceInput & { picked: boolean };

interface Draft {
  profile: ProfileInput;
  services: ServiceDraft[];
  owner: { name: string; username: string | null };
}

const newDraft = (): Draft => ({
  profile: newProfile(),
  services: SERVICE_PRESETS.map(({ common, ...s }) => ({ ...s, id: newId(), picked: common })),
  owner: { name: '', username: null },
});

const DRAFT = 'setup';
/** Isian bertahan bila halaman termuat ulang. Kode setup, PIN, dan staf (yang membawa PIN) sengaja tidak disimpan. */
const savedDraft = (): Draft | null => {
  const saved = tab.get(DRAFT) as Draft | null;
  return saved?.profile && Array.isArray(saved.services) && saved.owner ? saved : null;
};

function Welcome({ onStart }: { onStart: () => void }) {
  const { t, lang, setLang } = useLanguage();
  return (
    <Box component="main" sx={{ maxWidth: 420, mx: 'auto', px: 2, py: 3, textAlign: 'center' }}>
      <Art name="shop" width={220} />
      <Typography variant="h1" sx={{ mt: 2 }}>
        {t.welcome.title}
      </Typography>
      <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
        {t.welcome.subtitle}
      </Typography>
      <Typography sx={{ fontWeight: 700, mb: 1 }}>{t.common.chooseLanguage}</Typography>
      <LanguagePicker value={lang} onChange={setLang} label={t.common.chooseLanguage} />
      <Tip title={t.welcome.startTip}>
        <Button
          variant="contained"
          size="large"
          fullWidth
          endIcon={<ArrowForward />}
          onClick={() => {
            setLang(lang);
            onStart();
          }}
          sx={{ mt: 3, minHeight: 56 }}
        >
          {t.welcome.start}
        </Button>
      </Tip>
    </Box>
  );
}

const STEPS = ['code', 'profile', 'services', 'owner', 'staff', 'review'] as const;
type Step = (typeof STEPS)[number];

/** Langkahnya digambar sebagai tag klaim bernomor, bahasa visual yang sama dengan pesanan. */
function StepHead({ step }: { step: Step }) {
  const t = useT();
  const now = STEPS.indexOf(step) + 1;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus();
  }, [step]);
  return (
    <div className="step-tag">
      <span className="tag-stub" style={{ background: '#ffd75e' }} aria-hidden>
        <span className="tag-hole" />
        <span className="tag-no">{now}</span>
      </span>
      <Box sx={{ p: 1.5, minWidth: 0 }}>
        <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 700 }}>
          {t.setup.step(now, STEPS.length)}
        </Typography>
        <Typography variant="h1" ref={heading} tabIndex={-1} sx={{ outline: 0 }}>
          {t.setup[`${step}Title`]}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {t.setup[`${step}Hint`]}
        </Typography>
      </Box>
    </div>
  );
}

export function Setup() {
  const { enter, start } = useApp();
  const { lang, t, setLang } = useLanguage();
  const { notify } = useToast();
  const [welcome, setWelcome] = useState(() => savedDraft() === null);
  const [draft, setDraft] = useState(() => savedDraft() ?? newDraft());
  const [step, setStep] = useState<Step>('code');
  const [code, setCode] = useState('');
  const [pins, setPins] = useState(NO_PIN);
  const [staff, setStaff] = useState<StaffCreateInput[]>([]);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [serviceOpen, setServiceOpen] = useState<ServiceDraft | 'new' | null>(null);
  const [staffOpen, setStaffOpen] = useState(false);
  const [removing, setRemoving] = useState<StaffCreateInput | null>(null);

  useEffect(() => {
    if (!welcome) tab.set(DRAFT, draft);
  }, [draft, welcome]);

  if (welcome) return <Welcome onStart={() => setWelcome(false)} />;

  const f = formatters(lang, draft.profile.timezone);
  const picked = draft.services.filter((s) => s.picked);
  const username = draft.owner.username ?? suggestUsername(draft.owner.name);
  const usernameTaken = staff.some((s) => s.username === username);
  const patch = (next: Partial<Draft>) => setDraft((d) => ({ ...d, ...next }));

  const show = (next: Step) => {
    setTried(false);
    setFailure(null);
    setStep(next);
  };
  const ready: Record<Step, boolean> = {
    code: code.replace(/[^a-z0-9]/gi, '').length >= 8,
    profile: isProfileReady(draft.profile),
    services: picked.length > 0,
    owner: !!draft.owner.name.trim() && USERNAME_PATTERN.test(username) && !usernameTaken && isPinPairReady(t, pins),
    staff: true,
    review: true,
  };

  const finish = async () => {
    const boot = await api<BootDto>('POST', '/setup', {
      code,
      lang,
      profile: draft.profile,
      services: picked.map(({ picked: _, ...s }) => s),
      owner: { name: draft.owner.name, username, pin: pins.pin },
      staff,
    });
    tab.set(DRAFT, null);
    await enter(boot);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!ready[step] || busy) return;
    setBusy(true);
    setFailure(null);
    try {
      if (step === 'code') await api('POST', '/setup/check-code', { code });
      if (step === 'review') return await finish();
      show(STEPS[STEPS.indexOf(step) + 1]);
    } catch (error) {
      if (failedWith(error, 'SETUP_DONE')) {
        // Bisa jadi percobaan sebelumnya berhasil, hanya jawabannya yang tidak sampai.
        tab.set(DRAFT, null);
        notify(t.setup.already, 'info');
        return await start();
      }
      if (failedWith(error, 'SETUP_CODE_WRONG')) show('code');
      setFailure(error);
    } finally {
      setBusy(false);
    }
  };

  const price = (s: ServiceDraft) => t.service.price(f.money(s.priceRegular), t.units[s.unit], t.hours(s.hoursRegular));
  const setService = (next: ServiceDraft) =>
    patch({ services: draft.services.some((s) => s.id === next.id) ? draft.services.map((s) => (s.id === next.id ? next : s)) : [...draft.services, next] });

  const content: Record<Step, () => ReactNode> = {
    code: () => (
      <TextField
        label={t.setup.codeLabel}
        value={code}
        onChange={(e) => setCode(e.target.value.toUpperCase())}
        error={tried && !ready.code}
        helperText={tried && !ready.code ? t.setup.codeWrong : ' '}
        fullWidth
        slotProps={{ htmlInput: { maxLength: 20, autoComplete: 'off', autoCapitalize: 'characters', spellCheck: false, style: { letterSpacing: '0.12em', fontWeight: 800 } } }}
      />
    ),
    profile: () => <ProfileFields value={draft.profile} onChange={(profile) => patch({ profile })} tried={tried} />,
    services: () => (
      <>
        <Stack spacing={1} role="group" aria-label={t.setup.servicesTitle}>
          {draft.services.map((s) => (
            <Box key={s.id} sx={{ display: 'flex', alignItems: 'center', pr: 0.5, border: 2, borderColor: s.picked ? 'primary.main' : 'divider', borderRadius: 2, bgcolor: 'background.paper' }}>
              <Box component="label" sx={{ display: 'flex', alignItems: 'center', flex: 1, minWidth: 0, py: 0.75, pl: 0.5, cursor: 'pointer' }}>
                <Checkbox checked={s.picked} onChange={(_, on) => setService({ ...s, picked: on })} sx={{ p: 1.5 }} />
                <Box component="span" sx={{ minWidth: 0 }}>
                  <Typography component="span" sx={{ display: 'block', fontWeight: 800 }}>
                    {localName(s, lang)}
                  </Typography>
                  <Typography component="span" variant="body2" color="text.secondary" sx={{ display: 'block' }}>
                    {price(s)}
                  </Typography>
                  <Typography component="span" variant="body2" color="text.secondary" sx={{ display: 'block' }}>
                    {s.priceExpress === null ? t.service.noExpress : `${t.speeds.express} ${f.money(s.priceExpress)} · ${t.hours(s.hoursExpress!)}`}
                  </Typography>
                </Box>
              </Box>
              <IconAction label={t.service.edit(localName(s, lang))} onClick={() => setServiceOpen(s)}>
                <EditOutlined />
              </IconAction>
            </Box>
          ))}
        </Stack>
        <Tip title={t.service.addTitle}>
          <Button variant="outlined" startIcon={<Add />} onClick={() => setServiceOpen('new')} sx={{ mt: 1.5 }}>
            {t.service.addTitle}
          </Button>
        </Tip>
        <Typography role="status" sx={{ mt: 1.5, fontWeight: 700, color: picked.length ? 'text.primary' : 'error.main' }}>
          {picked.length ? t.setup.servicesPicked(picked.length) : t.setup.servicesNone}
        </Typography>
      </>
    ),
    owner: () => (
      <Stack spacing={0.5}>
        <TextField
          label={t.staff.name}
          value={draft.owner.name}
          onChange={(e) => patch({ owner: { ...draft.owner, name: e.target.value } })}
          error={tried && !draft.owner.name.trim()}
          helperText={tried && !draft.owner.name.trim() ? t.profile.required : ' '}
          fullWidth
          slotProps={{ htmlInput: { maxLength: 60, autoComplete: 'name' } }}
        />
        <TextField
          label={t.staff.username}
          value={username}
          onChange={(e) => patch({ owner: { ...draft.owner, username: e.target.value.toLowerCase().replace(/\s/g, '') } })}
          error={tried && (!USERNAME_PATTERN.test(username) || usernameTaken)}
          helperText={!tried ? t.staff.usernameHint : usernameTaken ? t.errors.USERNAME_TAKEN : USERNAME_PATTERN.test(username) ? t.staff.usernameHint : t.staff.usernameInvalid}
          fullWidth
          slotProps={{ htmlInput: { maxLength: 32, autoComplete: 'username', autoCapitalize: 'none', spellCheck: false } }}
          sx={{ pb: 1.5 }}
        />
        <PinFields value={pins} onChange={setPins} tried={tried} />
      </Stack>
    ),
    staff: () => (
      <>
        {staff.length === 0 ? (
          <Typography color="text.secondary">{t.setup.staffEmpty}</Typography>
        ) : (
          <Stack spacing={1}>
            {staff.map((s) => (
              <Box key={s.id} className="menu-row">
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 800 }}>{s.name}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    {[s.username, t.roles[s.role], s.jobTitle].filter(Boolean).join(' · ')}
                  </Typography>
                </Box>
                <IconAction label={t.staff.remove(s.name)} onClick={() => setRemoving(s)}>
                  <DeleteOutlined />
                </IconAction>
              </Box>
            ))}
          </Stack>
        )}
        <Tip title={t.staff.addTitle}>
          <Button variant="outlined" startIcon={<Add />} onClick={() => setStaffOpen(true)} disabled={staff.length >= 20} sx={{ mt: 2 }}>
            {t.staff.addTitle}
          </Button>
        </Tip>
      </>
    ),
    review: () => (
      <Stack spacing={1}>
        {(
          [
            ['profile', t.setup.profileTitle, [draft.profile.shopName, draft.profile.address, `${draft.profile.phone} · ${TIMEZONE_ABBR[draft.profile.timezone]}`]],
            ['services', t.setup.servicesTitle, picked.map((s) => `${localName(s, lang)}: ${price(s)}`)],
            ['owner', t.setup.ownerTitle, [t.setup.reviewOwner(draft.owner.name, username)]],
            ['staff', t.staff.listTitle, [t.setup.reviewStaff(staff.length), ...staff.map((s) => s.name)]],
          ] as const
        ).map(([target, title, lines]) => (
          <Box key={target} className="menu-row" sx={{ alignItems: 'flex-start !important' }}>
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography variant="h2">{title}</Typography>
              {lines.map((line, i) => (
                <Typography key={i} variant="body2" sx={{ overflowWrap: 'anywhere' }}>
                  {line}
                </Typography>
              ))}
            </Box>
            <IconAction label={`${t.common.edit}: ${title}`} onClick={() => show(target)}>
              <EditOutlined />
            </IconAction>
          </Box>
        ))}
      </Stack>
    ),
  };

  const index = STEPS.indexOf(step);
  return (
    <Box component="main" sx={{ maxWidth: 560, mx: 'auto', px: 2, pt: 2 }}>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 1.5 }}>
        <Typography variant="h2" component="p">
          {BRAND}
        </Typography>
        <LanguagePicker compact value={lang} onChange={setLang} label={t.common.language} />
      </Stack>
      <StepHead step={step} />

      <Box component="form" noValidate onSubmit={submit}>
        <Box sx={{ pt: 3, pb: 2 }}>{content[step]()}</Box>
        {failure !== null && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {errorText(t, failure)}
          </Alert>
        )}
        <Stack direction="row" spacing={1} sx={{ position: 'sticky', bottom: 0, zIndex: 2, mx: -2, px: 2, pt: 1.5, pb: 'calc(12px + env(safe-area-inset-bottom))', bgcolor: 'background.paper', borderTop: 2, borderColor: 'divider' }}>
          <Tip title={t.setup.backTip}>
            <Button variant="outlined" size="large" startIcon={<ArrowBack />} onClick={() => (index ? show(STEPS[index - 1]) : setWelcome(true))} disabled={busy} sx={{ minHeight: 56, flexShrink: 0 }}>
              {t.common.back}
            </Button>
          </Tip>
          <Tip title={step === 'review' ? t.setup.finishTip : t.setup.nextTip}>
            <Button type="submit" variant="contained" size="large" fullWidth loading={busy} loadingPosition="end" endIcon={step === 'review' ? <CheckRounded /> : <ArrowForward />} sx={{ minHeight: 56 }}>
              {step === 'review' ? t.setup.finish : t.common.next}
            </Button>
          </Tip>
        </Stack>
      </Box>

      {serviceOpen && (
        <ServiceDialog
          title={serviceOpen === 'new' ? t.service.addTitle : t.service.editTitle}
          initial={serviceOpen === 'new' ? NEW_SERVICE : { ...serviceOpen, active: true }}
          onSave={({ active: _, ...values }) => setService({ ...values, id: serviceOpen === 'new' ? newId() : serviceOpen.id, picked: true })}
          onClose={() => setServiceOpen(null)}
        />
      )}
      {staffOpen && (
        <StaffDialog
          title={t.staff.addTitle}
          onSave={(values, pin) => {
            if (values.username === username || staff.some((s) => s.username === values.username)) throw new ApiFailure('USERNAME_TAKEN');
            setStaff((list) => [...list, { ...values, id: newId(), pin }]);
          }}
          onClose={() => setStaffOpen(false)}
        />
      )}
      {removing && (
        <ConfirmDialog
          open
          title={t.staff.removeTitle(removing.name)}
          confirmLabel={t.common.remove}
          onClose={() => setRemoving(null)}
          onConfirm={() => setStaff((list) => list.filter((x) => x.id !== removing.id))}
        >
          {t.staff.removeBody}
        </ConfirmDialog>
      )}
    </Box>
  );
}

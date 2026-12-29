import ArrowForward from '@mui/icons-material/ArrowForward';
import Backspace from '@mui/icons-material/Backspace';
import LocalLaundryService from '@mui/icons-material/LocalLaundryService';
import Person from '@mui/icons-material/Person';
import PersonAdd from '@mui/icons-material/PersonAdd';
import PersonRemoveOutlined from '@mui/icons-material/PersonRemoveOutlined';
import { Alert, Box, Button, CircularProgress, Stack, TextField, Typography } from '@mui/material';
import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BootDto, StatusDto } from '../../../shared/api';
import { DEMO_ACCOUNTS } from '../../../shared/demo';
import { BRAND } from '../../../shared/i18n';
import { PIN_LENGTH } from '../../../shared/pin';
import { forgetAccount, knownAccounts, type KnownAccount } from '../lib/accounts';
import { api, errorText, failedWith } from '../lib/api';
import { deviceDb, useApp } from '../state/app';
import { useLanguage } from '../state/language';
import { ConfirmDialog, Dock, LanguagePicker, PageHead, Row, Tip } from '../ui/common';
import { lilac, stampPurple } from '../ui/theme';

/** Lama titik merahnya terlihat sebelum kosong lagi. */
const WRONG_MS = 700;

interface PinProps {
  username: string;
  name: string;
  /** Namanya dipilih dari daftar, jadi yang salah pasti PIN-nya. */
  listed: boolean;
  /** PIN akun demo, ditulis di layar. */
  hint?: string;
  onBack: () => void;
  onForget?: () => void;
}

function PinPad({ username, name, listed, hint, onBack, onForget }: PinProps) {
  const { enter } = useApp();
  const { t } = useLanguage();
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  // PIN yang ditolak tetap terlihat merah sebentar; angka baru langsung menggantikannya.
  const [rejected, setRejected] = useState(false);
  const [forgetting, setForgetting] = useState(false);

  useEffect(() => {
    if (!rejected) return;
    const timer = setTimeout(() => setRejected(false), WRONG_MS);
    return () => clearTimeout(timer);
  }, [rejected]);

  const signIn = useCallback(
    async (fullPin: string) => {
      setBusy(true);
      setFailure(null);
      try {
        await enter(await api<BootDto>('POST', '/auth/login', { username, pin: fullPin }));
      } catch (error) {
        setFailure(error);
        setRejected(failedWith(error, 'LOGIN_FAILED'));
        setPin('');
        setBusy(false);
      }
    },
    [username, enter],
  );

  const press = useCallback(
    (digit: string) => {
      if (busy) return;
      const next = (pin + digit).slice(0, PIN_LENGTH);
      setPin(next);
      setFailure(null);
      setRejected(false);
      if (next.length === PIN_LENGTH) void signIn(next);
    },
    [busy, pin, signIn],
  );
  const erase = useCallback(() => !busy && setPin((p) => p.slice(0, -1)), [busy]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Angka tidak boleh masuk ke PIN selama pertanyaan hapus terbuka.
      if (forgetting || e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^\d$/.test(e.key)) press(e.key);
      if (e.key === 'Backspace') erase();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [press, erase, forgetting]);

  return (
    <>
      <PageHead title={t.login.hello(name)} onBack={onBack} />
      <Box sx={{ pt: 2, textAlign: 'center' }}>
        <Typography role={failure === null ? undefined : 'alert'} sx={{ minHeight: 24, color: failure === null ? 'text.secondary' : 'error.main', fontWeight: failure === null ? 500 : 700, fontSize: '0.9375rem' }}>
          {failure === null ? t.login.enterPin : listed && failedWith(failure, 'LOGIN_FAILED') ? t.login.wrongPin : errorText(t, failure)}
        </Typography>
        <Stack
          direction="row"
          role="status"
          aria-label={t.login.pinFilled(pin.length, PIN_LENGTH)}
          className={rejected ? 'shake' : undefined}
          sx={{ gap: '15px', justifyContent: 'center', alignItems: 'center', height: 24, mt: 1.25, mb: 3.5 }}
        >
          {busy ? <CircularProgress size={24} aria-label={t.common.loading} /> : Array.from({ length: PIN_LENGTH }, (_, i) => <span key={i} className={rejected ? 'pin-dot bad' : i < pin.length ? 'pin-dot on' : 'pin-dot'} />)}
        </Stack>
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 70px)', justifyContent: 'center', columnGap: 3.5, rowGap: 2.25 }}>
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map((d) => (
            <button key={d} type="button" className="pin-key" style={d === '0' ? { gridColumn: 2 } : undefined} onClick={() => press(d)}>
              {d}
            </button>
          ))}
          <Tip title={t.login.eraseDigit}>
            <button type="button" className="pin-key" aria-label={t.login.eraseDigit} onClick={erase}>
              <Backspace sx={{ display: 'block', mx: 'auto' }} />
            </button>
          </Tip>
        </Box>
        {hint && (
          <Typography variant="body2" color="textSecondary" sx={{ mt: 3 }}>
            {t.login.demoPin(hint)}
          </Typography>
        )}
        {onForget && (
          <Tip title={t.login.forgetTip}>
            <Button color="inherit" startIcon={<PersonRemoveOutlined />} disabled={busy} sx={{ mt: 2, color: 'text.secondary', fontWeight: 600 }} onClick={() => setForgetting(true)}>
              {t.login.forget(name)}
            </Button>
          </Tip>
        )}
      </Box>
      <ConfirmDialog open={forgetting} title={t.login.forgetTitle(name)} confirmLabel={t.common.remove} onClose={() => setForgetting(false)} onConfirm={() => onForget?.()}>
        {t.login.forgetBody}
      </ConfirmDialog>
    </>
  );
}

/** Pilih nama dulu, baru PIN: satu layar satu keputusan. */
export function Login({ status, ended }: { status: StatusDto; ended: boolean }) {
  const { t, lang, setLang } = useLanguage();
  const [known, setKnown] = useState(knownAccounts);
  const accounts = useMemo<KnownAccount[]>(
    () => (status.demo ? DEMO_ACCOUNTS.map((a) => ({ username: a.username, name: a.name, jobTitle: a.jobTitle, role: a.role })) : known),
    [status.demo, known],
  );
  // Satu-satunya orang di perangkat ini langsung ke PIN.
  const [chosen, setChosen] = useState<string | null>(() => (accounts.length === 1 ? accounts[0].username : null));
  const [other, setOther] = useState(false);
  const [typed, setTyped] = useState('');
  const [tried, setTried] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  // Perubahan yang belum terkirim menunggu pembuatnya masuk lagi di perangkat ini.
  const unsent = useLiveQuery(() => deviceDb.ops.toArray().catch(() => []));
  const account = accounts.find((a) => a.username === chosen);
  const typing = other || accounts.length === 0;

  const notices = (
    <>
      {ended && <Alert severity="info">{t.login.sessionEnded}</Alert>}
      {!!unsent?.length && <Alert severity="warning">{t.login.unsent(unsent.length, [...new Set(unsent.map((op) => op.byName))].join(', '))}</Alert>}
    </>
  );
  const page = { maxWidth: 440, mx: 'auto', px: 'var(--pad)', py: 2 } as const;

  if (chosen !== null)
    return (
      <Box component="main" sx={page}>
        {accounts.length === 1 && account && <Stack spacing={1}>{notices}</Stack>}
        <PinPad
          key={chosen}
          username={chosen}
          name={account?.name ?? chosen}
          listed={!!account}
          hint={status.demo ? DEMO_ACCOUNTS.find((a) => a.username === chosen)?.pin : undefined}
          onBack={() => setChosen(null)}
          onForget={
            account && !status.demo
              ? () => {
                  forgetAccount(account.username);
                  setKnown(knownAccounts());
                  setChosen(null);
                }
              : undefined
          }
        />
      </Box>
    );

  return (
    <Box component="main" sx={page}>
      <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
        <LanguagePicker compact value={lang} onChange={setLang} label={t.common.language} />
      </Box>
      <Box sx={{ mt: 1, mb: 2.5, textAlign: 'center' }}>
        <Box aria-hidden sx={{ width: 80, height: 80, mx: 'auto', borderRadius: '50%', bgcolor: lilac, color: stampPurple, display: 'grid', placeItems: 'center' }}>
          <LocalLaundryService sx={{ fontSize: 38 }} />
        </Box>
        <Typography variant="h1" sx={{ mt: 2, fontSize: '1.625rem !important', overflowWrap: 'anywhere' }}>
          {status.shopName ?? BRAND}
        </Typography>
        <Typography color="textSecondary" sx={{ mt: 0.75, fontSize: '0.875rem' }}>
          {typing ? t.login.subtitleTyped : t.login.subtitle}
        </Typography>
      </Box>
      <Stack spacing={1.25} sx={{ '&:empty': { display: 'none' }, mb: 1.25 }}>{notices}</Stack>

      {typing ? (
        <Box
          component="form"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            setTried(true);
            if (typed.trim()) setChosen(typed.trim());
            else field.current?.focus();
          }}
        >
          <TextField
            inputRef={field}
            label={t.login.username}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            error={tried && !typed.trim()}
            helperText={tried && !typed.trim() ? t.login.usernameFirst : ' '}
            autoFocus={other}
            fullWidth
            slotProps={{ htmlInput: { maxLength: 32, autoComplete: 'username', autoCapitalize: 'none', spellCheck: false, enterKeyHint: 'next' } }}
          />
          {accounts.length > 0 && (
            <Button fullWidth onClick={() => setOther(false)}>
              {t.login.pickAccount}
            </Button>
          )}
          <Dock>
            <Tip title={t.login.nextTip}>
              <Button type="submit" variant="contained" size="large" fullWidth startIcon={<ArrowForward />}>
                {t.common.next}
              </Button>
            </Tip>
          </Dock>
        </Box>
      ) : (
        <Box className="rows deal" role="group" aria-label={status.demo ? t.login.demo : t.login.pickAccount}>
          {accounts.map((a) => (
            <Row key={a.username} icon={<Person />} title={a.name} sub={a.jobTitle || t.roles[a.role]} onClick={() => setChosen(a.username)} />
          ))}
          <Tip title={t.login.otherTip}>
            <Button variant="outlined" size="large" startIcon={<PersonAdd />} onClick={() => setOther(true)} sx={{ mt: 0.75 }}>
              {t.login.otherAccount}
            </Button>
          </Tip>
        </Box>
      )}
    </Box>
  );
}

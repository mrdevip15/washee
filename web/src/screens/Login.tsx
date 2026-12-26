import BackspaceOutlined from '@mui/icons-material/BackspaceOutlined';
import PersonRemoveOutlined from '@mui/icons-material/PersonRemoveOutlined';
import { Alert, Box, Button, CircularProgress, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BootDto, StatusDto } from '../../../shared/api';
import { DEMO_ACCOUNTS } from '../../../shared/demo';
import { BRAND } from '../../../shared/i18n';
import { PIN_LENGTH } from '../../../shared/pin';
import { forgetAccount, knownAccounts, type KnownAccount } from '../lib/accounts';
import { api, errorText } from '../lib/api';
import { deviceDb, useApp } from '../state/app';
import { useLanguage } from '../state/language';
import { ConfirmDialog, LanguagePicker, Tip } from '../ui/common';

/** Tidak bentrok dengan nama pengguna sungguhan, karena nama pengguna tidak boleh diawali tanda ini. */
const OTHER = '*';

export function Login({ status, ended }: { status: StatusDto; ended: boolean }) {
  const { enter } = useApp();
  const { t, lang, setLang } = useLanguage();
  const [known, setKnown] = useState(knownAccounts);
  const accounts = useMemo<KnownAccount[]>(
    () => (status.demo ? DEMO_ACCOUNTS.map((a) => ({ username: a.username, name: a.name, jobTitle: a.jobTitle, role: a.role })) : known),
    [status.demo, known],
  );
  const [selected, setSelected] = useState(() => accounts[0]?.username ?? OTHER);
  const [typed, setTyped] = useState('');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const [forgetting, setForgetting] = useState(false);
  // Perubahan yang belum terkirim menunggu pembuatnya masuk lagi di perangkat ini.
  const unsent = useLiveQuery(() => deviceDb.ops.toArray().catch(() => []));
  const usernameInput = useRef<HTMLInputElement>(null);

  const other = selected === OTHER;
  const username = (other ? typed : selected).trim();
  const selectedName = accounts.find((a) => a.username === selected)?.name ?? selected;

  const signIn = useCallback(
    async (fullPin: string) => {
      setBusy(true);
      setFailure(null);
      try {
        await enter(await api<BootDto>('POST', '/auth/login', { username, pin: fullPin }));
      } catch (error) {
        setFailure(error);
        setPin('');
        setBusy(false);
      }
    },
    [username, enter],
  );

  const press = useCallback(
    (digit: string) => {
      if (busy) return;
      if (!username) return usernameInput.current?.focus();
      const next = (pin + digit).slice(0, PIN_LENGTH);
      setPin(next);
      setFailure(null);
      if (next.length === PIN_LENGTH) void signIn(next);
    },
    [busy, username, pin, signIn],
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

  const select = (next: string) => {
    setSelected(next);
    setPin('');
    setFailure(null);
  };

  return (
    <Box component="main" sx={{ maxWidth: 400, mx: 'auto', px: 2, py: 2 }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <Typography variant="h1" sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
          {status.shopName ?? BRAND}
        </Typography>
        <LanguagePicker compact value={lang} onChange={setLang} label={t.common.language} />
      </Stack>
      <Typography color="text.secondary" sx={{ mb: 2 }}>
        {accounts.length ? t.login.subtitle : t.login.subtitleTyped}
      </Typography>

      {ended && failure === null && (
        <Alert severity="info" sx={{ mb: 2 }}>
          {t.login.sessionEnded}
        </Alert>
      )}

      {!!unsent?.length && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {t.login.unsent(unsent.length, [...new Set(unsent.map((op) => op.byName))].join(', '))}
        </Alert>
      )}

      {accounts.length > 0 && (
        <ToggleButtonGroup
          exclusive
          color="primary"
          value={selected}
          aria-label={status.demo ? t.login.demo : t.login.pickAccount}
          onChange={(_, v: string | null) => v && select(v)}
          sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 1, '& .MuiToggleButtonGroup-grouped': { border: '1px solid', borderColor: 'divider', borderRadius: '10px !important', m: 0 } }}
        >
          {accounts.map((a) => (
            <ToggleButton key={a.username} value={a.username} disabled={busy} sx={{ display: 'block', px: 0.5, lineHeight: 1.25 }}>
              <Typography noWrap component="span" sx={{ display: 'block', fontWeight: 800 }}>
                {a.name}
              </Typography>
              <Typography noWrap component="span" variant="caption" sx={{ display: 'block' }}>
                {a.jobTitle || t.roles[a.role]}
              </Typography>
            </ToggleButton>
          ))}
          <ToggleButton value={OTHER} disabled={busy} sx={{ px: 0.5, lineHeight: 1.2 }}>
            {t.login.otherAccount}
          </ToggleButton>
        </ToggleButtonGroup>
      )}

      {other && (
        <TextField
          inputRef={usernameInput}
          label={t.login.username}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && usernameInput.current?.blur()}
          helperText={username ? ' ' : t.login.usernameFirst}
          disabled={busy}
          fullWidth
          sx={{ mt: 2 }}
          slotProps={{ htmlInput: { maxLength: 32, autoComplete: 'username', autoCapitalize: 'none', spellCheck: false, enterKeyHint: 'next' } }}
        />
      )}

      <Stack direction="row" spacing={1.75} sx={{ justifyContent: 'center', alignItems: 'center', height: 24, my: 2 }} aria-label={t.login.pinFilled(pin.length, PIN_LENGTH)} role="status">
        {busy ? (
          <CircularProgress size={24} aria-label={t.common.loading} />
        ) : (
          Array.from({ length: PIN_LENGTH }, (_, i) => (
            <Box key={i} sx={{ width: 16, height: 16, borderRadius: '50%', border: 2, borderColor: 'primary.main', bgcolor: i < pin.length ? 'primary.main' : 'transparent' }} />
          ))
        )}
      </Stack>

      {failure !== null && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {errorText(t, failure)}
        </Alert>
      )}

      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 1.25 }}>
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0'].map((d) =>
          d ? (
            <button key={d} type="button" className="pin-key" onClick={() => press(d)}>
              {d}
            </button>
          ) : (
            <span key="blank" />
          ),
        )}
        <Tip title={t.login.eraseDigit}>
          <button type="button" className="pin-key" aria-label={t.login.eraseDigit} onClick={erase}>
            <BackspaceOutlined />
          </button>
        </Tip>
      </Box>

      {status.demo ? (
        <Alert severity="info" sx={{ mt: 2 }}>
          {t.login.demo}: {DEMO_ACCOUNTS.map((a) => `${a.name} ${a.pin}`).join(', ')}
        </Alert>
      ) : (
        !other && (
          <Tip title={t.login.forgetTip}>
            <Button fullWidth color="inherit" startIcon={<PersonRemoveOutlined />} disabled={busy} sx={{ mt: 1.5, color: 'text.secondary', fontWeight: 600 }} onClick={() => setForgetting(true)}>
              {t.login.forget(selectedName)}
            </Button>
          </Tip>
        )
      )}
      <ConfirmDialog
        open={forgetting}
        title={t.login.forgetTitle(selectedName)}
        confirmLabel={t.common.remove}
        onClose={() => setForgetting(false)}
        onConfirm={() => {
          forgetAccount(selected);
          const left = knownAccounts();
          setKnown(left);
          select(left[0]?.username ?? OTHER);
        }}
      >
        {t.login.forgetBody}
      </ConfirmDialog>
    </Box>
  );
}

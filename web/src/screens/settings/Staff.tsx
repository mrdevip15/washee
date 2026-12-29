import Add from '@mui/icons-material/Add';
import CheckRounded from '@mui/icons-material/CheckRounded';
import PasswordOutlined from '@mui/icons-material/PasswordOutlined';
import PersonAddAltOutlined from '@mui/icons-material/PersonAddAltOutlined';
import PersonOffOutlined from '@mui/icons-material/PersonOffOutlined';
import { Alert, Box, Button, CircularProgress, Stack, Typography } from '@mui/material';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { StaffDto } from '../../../../shared/api';
import { errorText } from '../../lib/api';
import { newId } from '../../lib/id';
import { useSession } from '../../state/app';
import { useT } from '../../state/language';
import { useToast } from '../../state/toast';
import { ConfirmDialog, Dock, Row, Sheet, Tip } from '../../ui/common';
import { isPinPairReady, NO_PIN, PinFields } from '../../ui/PinFields';
import { StaffDialog, type StaffValues } from '../../ui/StaffDialog';
import { SettingsPage } from './Page';

function ResetPin({ person, onClose }: { person: StaffDto; onClose: () => void }) {
  const { call } = useSession();
  const t = useT();
  const { notify } = useToast();
  const [pins, setPins] = useState(NO_PIN);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTried(true);
    if (!isPinPairReady(t, pins) || busy) return;
    setBusy(true);
    setFailure(null);
    try {
      await call('POST', `/settings/staff/${person.id}/pin`, { pin: pins.pin });
      notify(t.staff.pinSaved);
      onClose();
    } catch (error) {
      setFailure(error);
      setBusy(false);
    }
  };
  return (
    <Sheet
      form
      title={t.staff.resetPinTitle(person.name)}
      onClose={onClose}
      footer={
        <Tip title={t.common.save}>
          <Button type="submit" form="reset-form" variant="contained" size="large" fullWidth startIcon={<CheckRounded />} loading={busy} loadingPosition="start">
            {t.common.save}
          </Button>
        </Tip>
      }
    >
      <Typography color="textSecondary" sx={{ mb: 2 }}>
        {t.staff.resetPinHint}
      </Typography>
      <Box component="form" id="reset-form" noValidate onSubmit={submit}>
        <PinFields value={pins} onChange={setPins} tried={tried} />
        {failure !== null && <Alert severity="error">{errorText(t, failure)}</Alert>}
      </Box>
    </Sheet>
  );
}

type Open = { kind: 'new' } | { kind: 'edit' | 'pin' | 'deactivate'; person: StaffDto } | null;

export function StaffSettings() {
  const { boot, call, refresh } = useSession();
  const t = useT();
  const { notify, notifyError } = useToast();
  const [staff, setStaff] = useState<StaffDto[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [open, setOpen] = useState<Open>(null);
  const draftId = useRef('');

  const load = useCallback(async () => {
    try {
      setStaff(await call<StaffDto[]>('GET', '/settings/staff'));
      setFailure(null);
    } catch (error) {
      setFailure(error);
    }
  }, [call]);
  useEffect(() => void load(), [load]);

  const update = async (person: StaffDto, change: Partial<StaffDto>) => {
    const { id: _, ...now } = person;
    await call('PUT', `/settings/staff/${person.id}`, { ...now, ...change });
    notify(t.staff.saved);
    await load();
    // Nama sendiri juga tampil di menu.
    if (person.id === boot.me.id) await refresh();
  };
  const create = async (values: StaffValues, pin: string) => {
    await call('POST', '/settings/staff', { id: draftId.current, ...values, pin });
    notify(t.staff.saved);
    await load();
  };

  /** Urusan akun orang itu, di bawah isian datanya. */
  const more = (p: StaffDto) => (
    <Stack spacing={1.25} sx={{ pt: 1.5 }}>
      {p.id !== boot.me.id && p.active && (
        <>
          <Tip title={t.staff.resetPinTitle(p.name)}>
            <Button variant="outlined" size="large" startIcon={<PasswordOutlined />} onClick={() => setOpen({ kind: 'pin', person: p })}>
              {t.staff.resetPin}
            </Button>
          </Tip>
          <Tip title={t.staff.deactivateTip(p.name)}>
            <Button variant="outlined" size="large" color="error" startIcon={<PersonOffOutlined />} onClick={() => setOpen({ kind: 'deactivate', person: p })}>
              {t.staff.deactivate}
            </Button>
          </Tip>
        </>
      )}
      {!p.active && (
        <Tip title={t.staff.activateTip(p.name)}>
          <Button variant="outlined" size="large" startIcon={<PersonAddAltOutlined />} onClick={() => void update(p, { active: true }).then(() => setOpen(null), notifyError)}>
            {t.staff.activate}
          </Button>
        </Tip>
      )}
    </Stack>
  );

  return (
    <SettingsPage list title={t.staff.listTitle} hint={t.staff.listHint}>
      {failure !== null ? (
        <Alert severity="error" action={<Button color="inherit" onClick={() => void load()}>{t.common.retry}</Button>}>
          {errorText(t, failure)}
        </Alert>
      ) : !staff ? (
        <Box sx={{ py: 4, textAlign: 'center' }}>
          <CircularProgress aria-label={t.common.loading} />
        </Box>
      ) : (
        <>
          <Box className="cards">
            {staff.map((p) => (
              <Row
                key={p.id}
                onClick={() => setOpen({ kind: 'edit', person: p })}
                icon={p.name.trim().slice(0, 1).toUpperCase()}
                tint={p.active ? undefined : 'plain'}
                title={p.name}
                sub={[p.username, p.jobTitle || t.roles[p.role]].join(' · ')}
                value={p.id === boot.me.id ? t.staff.you : p.active ? undefined : t.staff.inactive}
              />
            ))}
          </Box>
          <Dock>
            <Tip title={t.staff.addTip}>
              <Button
                fullWidth
                variant="contained"
                size="large"
                startIcon={<Add />}
                onClick={() => {
                  draftId.current = newId();
                  setOpen({ kind: 'new' });
                }}
              >
                {t.staff.addTitle}
              </Button>
            </Tip>
          </Dock>
        </>
      )}

      {open?.kind === 'new' && <StaffDialog title={t.staff.addTitle} onSave={create} onClose={() => setOpen(null)} />}
      {open?.kind === 'edit' && <StaffDialog title={t.staff.editTitle} initial={open.person} onSave={(values) => update(open.person, values)} onClose={() => setOpen(null)}>{more(open.person)}</StaffDialog>}
      {open?.kind === 'pin' && <ResetPin person={open.person} onClose={() => setOpen(null)} />}
      {open?.kind === 'deactivate' && (
        <ConfirmDialog
          open
          title={t.staff.deactivateTitle(open.person.name)}
          confirmLabel={t.staff.deactivate}
          onClose={() => setOpen(null)}
          onConfirm={() => void update(open.person, { active: false }).catch(notifyError)}
        >
          {t.staff.deactivateBody}
        </ConfirmDialog>
      )}
    </SettingsPage>
  );
}

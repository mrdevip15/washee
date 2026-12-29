import Add from '@mui/icons-material/Add';
import EditOutlined from '@mui/icons-material/EditOutlined';
import PasswordOutlined from '@mui/icons-material/PasswordOutlined';
import PersonAddAltOutlined from '@mui/icons-material/PersonAddAltOutlined';
import PersonOffOutlined from '@mui/icons-material/PersonOffOutlined';
import { Alert, Box, Button, Chip, CircularProgress, Stack, Typography } from '@mui/material';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { StaffDto } from '../../../../shared/api';
import { errorText } from '../../lib/api';
import { newId } from '../../lib/id';
import { useSession } from '../../state/app';
import { useT } from '../../state/language';
import { useToast } from '../../state/toast';
import { ConfirmDialog, IconAction, Sheet, Tip } from '../../ui/common';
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
        <Button type="submit" form="reset-form" variant="contained" size="large" fullWidth loading={busy} sx={{ minHeight: 56 }}>
          {t.common.save}
        </Button>
      }
    >
      <Typography color="text.secondary" sx={{ mb: 2 }}>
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
        <Box className="cards">
          {staff.map((p) => {
            const me = p.id === boot.me.id;
            return (
              <Box key={p.id} className="menu-row" sx={{ flexWrap: 'wrap', columnGap: 1, rowGap: 0 }}>
                <Box sx={{ flex: '1 1 150px', minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 800 }}>
                    {p.name} {me && <Chip component="span" size="small" color="primary" label={t.staff.you} />} {!p.active && <Chip component="span" size="small" label={t.staff.inactive} />}
                  </Typography>
                  <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
                    {[p.username, t.roles[p.role], p.jobTitle].filter(Boolean).join(' · ')}
                  </Typography>
                </Box>
                <Stack direction="row" sx={{ ml: 'auto' }}>
                  <IconAction label={t.staff.edit(p.name)} onClick={() => setOpen({ kind: 'edit', person: p })}>
                    <EditOutlined />
                  </IconAction>
                  {!me && p.active && (
                    <>
                      <IconAction label={t.staff.resetPinTitle(p.name)} onClick={() => setOpen({ kind: 'pin', person: p })}>
                        <PasswordOutlined />
                      </IconAction>
                      <IconAction label={`${t.staff.deactivate} ${p.name}`} color="error" onClick={() => setOpen({ kind: 'deactivate', person: p })}>
                        <PersonOffOutlined />
                      </IconAction>
                    </>
                  )}
                  {!p.active && (
                    <IconAction label={`${t.staff.activate}: ${p.name}`} color="primary" onClick={() => void update(p, { active: true }).catch(notifyError)}>
                      <PersonAddAltOutlined />
                    </IconAction>
                  )}
                </Stack>
              </Box>
            );
          })}
          <Tip title={t.staff.addTitle}>
            <Button
              variant="contained"
              size="large"
              startIcon={<Add />}
              onClick={() => {
                draftId.current = newId();
                setOpen({ kind: 'new' });
              }}
              sx={{ alignSelf: 'flex-start', mt: '16px !important', minHeight: 56 }}
            >
              {t.staff.addTitle}
            </Button>
          </Tip>
        </Box>
      )}

      {open?.kind === 'new' && <StaffDialog title={t.staff.addTitle} onSave={create} onClose={() => setOpen(null)} />}
      {open?.kind === 'edit' && <StaffDialog title={t.staff.editTitle} initial={open.person} onSave={(values) => update(open.person, values)} onClose={() => setOpen(null)} />}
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

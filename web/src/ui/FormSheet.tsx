import CheckRounded from '@mui/icons-material/CheckRounded';
import { Alert, Button, Stack } from '@mui/material';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { errorText } from '../lib/api';
import { useT } from '../state/language';
import { ConfirmDialog, Sheet, Tip } from './common';

interface Props {
  title: string;
  /** Tulisan tombol utamanya. */
  action: string;
  /** Ikon tombol utamanya; bawaannya centang. */
  icon?: ReactNode;
  busy: boolean;
  failure: unknown;
  /** Isian wajibnya belum lengkap. */
  blocked?: boolean;
  /** Aksi yang tidak bisa ditarik kembali: ditanyakan sekali lagi sebelum dikirim. */
  confirm?: { title: string; body: ReactNode };
  onSubmit: () => void;
  onClose: () => void;
  children: ReactNode;
}

/** Lembar isian dengan satu tombol di bawah; kegagalannya tampil tepat di atas tombol itu. */
export function FormSheet({ title, action, icon = <CheckRounded />, busy, failure, blocked, confirm, onSubmit, onClose, children }: Props) {
  const t = useT();
  const id = useId();
  const [asking, setAsking] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (blocked || busy) return;
    if (confirm) setAsking(true);
    else onSubmit();
  };
  return (
    <Sheet
      form
      title={title}
      onClose={onClose}
      footer={
        <>
          {failure !== null && (
            <Alert severity="error" sx={{ mb: 1.5 }}>
              {errorText(t, failure)}
            </Alert>
          )}
          <Tip title={action}>
            <Button type="submit" form={id} fullWidth variant="contained" size="large" color={confirm ? 'error' : 'primary'} startIcon={icon} disabled={blocked} loading={busy} loadingPosition="start">
              {action}
            </Button>
          </Tip>
        </>
      }
    >
      <Stack component="form" id={id} noValidate spacing={2} onSubmit={submit}>
        {children}
        {confirm && (
          <ConfirmDialog open={asking} title={confirm.title} confirmLabel={action} onClose={() => setAsking(false)} onConfirm={onSubmit}>
            {confirm.body}
          </ConfirmDialog>
        )}
      </Stack>
    </Sheet>
  );
}

import { Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Tooltip, type IconButtonProps } from '@mui/material';
import type { ReactElement, ReactNode } from 'react';

/** Tooltip custom (muncul saat hover dan focus-visible) untuk tombol berikon yang sudah punya teks. */
export function Tip({ title, children }: { title: string; children: ReactElement }) {
  return (
    <Tooltip title={title} describeChild>
      {children}
    </Tooltip>
  );
}

/** Tombol ikon saja: tooltip + aria-label wajib. */
export function IconAction({ label, children, ...props }: IconButtonProps & { label: string; href?: string }) {
  return (
    <Tooltip title={label}>
      <IconButton aria-label={label} {...props}>
        {children}
      </IconButton>
    </Tooltip>
  );
}

interface ConfirmProps {
  open: boolean;
  title: string;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
  children: ReactNode;
}

/** Konfirmasi aksi berbahaya: fokus awal di Batal, Esc dan klik latar menutup. */
export function ConfirmDialog({ open, title, confirmLabel, onConfirm, onClose, children }: ConfirmProps) {
  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>{children}</DialogContent>
      <DialogActions sx={{ p: 2, pt: 0 }}>
        <Button variant="outlined" autoFocus onClick={onClose}>
          Batal
        </Button>
        <Button
          variant="contained"
          color="error"
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          {confirmLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

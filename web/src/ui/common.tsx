import Close from '@mui/icons-material/Close';
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, ToggleButton, ToggleButtonGroup, Tooltip, Typography, useMediaQuery, type IconButtonProps } from '@mui/material';
import type { ReactElement, ReactNode } from 'react';
import { LANGS, type Lang } from '../../../shared/domain';
import { LANG_NAMES } from '../../../shared/i18n';
import { useSheetOpen, type LeaveGuard } from '../lib/router';
import { useT } from '../state/language';

/** Tooltip custom (muncul saat hover dan focus-visible) untuk tombol berikon yang sudah punya teks. */
export function Tip({ title, children }: { title: string; children: ReactElement<{ disabled?: boolean; loading?: boolean | null }> }) {
  // Judul kosong mematikan tooltip tanpa membuat ulang tombolnya, jadi fokusnya tidak hilang.
  const off = children.props.disabled || children.props.loading;
  return (
    <Tooltip title={off ? '' : title} describeChild>
      {children}
    </Tooltip>
  );
}

/** Tombol ikon saja: tooltip + aria-label wajib. */
export function IconAction({ label, children, disabled, ...props }: IconButtonProps & { label: string; href?: string }) {
  return (
    <Tooltip title={disabled ? '' : label}>
      <IconButton aria-label={label} disabled={disabled} {...props}>
        {children}
      </IconButton>
    </Tooltip>
  );
}

interface ConfirmProps {
  open: boolean;
  title: string;
  confirmLabel: string;
  /** Pengganti "Batal" bila yang ditanyakan sendiri sebuah pembatalan. */
  stayLabel?: string;
  /** false untuk konfirmasi yang bukan aksi berbahaya. */
  danger?: boolean;
  /** Tombolnya mati selama ada isian wajib yang masih kosong. */
  blocked?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  children: ReactNode;
}

/** Konfirmasi: fokus awal di Batal, Esc dan klik latar menutup. */
export function ConfirmDialog({ open, title, confirmLabel, stayLabel, danger = true, blocked, onConfirm, onClose, children }: ConfirmProps) {
  const t = useT();
  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>{children}</DialogContent>
      <DialogActions sx={{ p: 2, pt: 0, flexWrap: 'wrap', gap: 1, '& > :not(style) ~ :not(style)': { ml: 0 } }}>
        <Button variant="outlined" autoFocus onClick={onClose}>
          {stayLabel ?? t.common.cancel}
        </Button>
        <Button
          variant="contained"
          color={danger ? 'error' : 'primary'}
          disabled={blocked}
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

/** Pertanyaan sebelum isian yang belum disimpan dibuang. */
export function LeaveDialog({ guard }: { guard: LeaveGuard }) {
  const t = useT();
  return (
    <ConfirmDialog open={guard.target !== null} title={t.leave.title} confirmLabel={t.leave.confirm} onClose={guard.stay} onConfirm={guard.confirm}>
      {t.leave.body}
    </ConfirmDialog>
  );
}

interface SheetProps {
  title: string;
  onClose: () => void;
  footer?: ReactNode;
  /** Formulir tidak tertutup karena salah ketuk di luar kotaknya. */
  form?: boolean;
  children: ReactNode;
}

/** Lembar penuh di HP, dialog di layar lebar. */
export function Sheet({ title, onClose, footer, form, children }: SheetProps) {
  const t = useT();
  const phone = useMediaQuery('(max-width:599px)');
  useSheetOpen(!!form);
  return (
    <Dialog open onClose={(_, reason) => !(form && reason === 'backdropClick') && onClose()} fullScreen={phone} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ px: { xs: 2, sm: 3 }, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
        {title}
        <IconAction label={t.common.close} onClick={onClose}>
          <Close />
        </IconAction>
      </DialogTitle>
      <DialogContent sx={{ bgcolor: 'background.default', px: { xs: 2, sm: 3 }, pt: '16px !important' }}>{children}</DialogContent>
      {footer && <DialogActions sx={{ display: 'block', p: 2, borderTop: 2, borderColor: 'divider' }}>{footer}</DialogActions>}
    </Dialog>
  );
}

interface LanguagePickerProps {
  value: Lang;
  onChange: (lang: Lang) => void;
  label: string;
  /** Hanya ID / EN, untuk pojok layar yang sempit. */
  compact?: boolean;
}

export function LanguagePicker({ value, onChange, label, compact }: LanguagePickerProps) {
  return (
    <ToggleButtonGroup exclusive fullWidth={!compact} color="primary" value={value} onChange={(_, v: Lang | null) => v && onChange(v)} aria-label={label}>
      {LANGS.map((lang) => {
        const button = (
          <ToggleButton key={lang} value={lang} lang={lang} aria-label={LANG_NAMES[lang]} sx={compact ? { minWidth: 52 } : undefined}>
            {compact ? lang.toUpperCase() : LANG_NAMES[lang]}
          </ToggleButton>
        );
        return compact ? (
          <Tooltip key={lang} title={LANG_NAMES[lang]}>
            {button}
          </Tooltip>
        ) : (
          button
        );
      })}
    </ToggleButtonGroup>
  );
}

/** Ilustrasi hiasan di kartu kertas; maknanya sudah ada di teks di dekatnya, jadi alt-nya kosong. */
export function Art({ name, width = 240 }: { name: 'shop' | 'prices' | 'ready' | 'empty'; width?: number }) {
  // Ukuran asli ditulis supaya tempatnya sudah ada sebelum gambarnya termuat.
  return <img className="art" src={`/img/${name}.webp`} alt="" width={640} height={name === 'empty' ? 484 : 640} style={{ width }} />;
}

/** Judul kecil di atas satu kelompok isian. */
export function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section style={{ marginTop: 24 }}>
      <Typography variant="h2" sx={{ mb: 1 }}>
        {title}
      </Typography>
      {children}
    </section>
  );
}

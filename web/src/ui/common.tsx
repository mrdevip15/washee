import ArrowBack from '@mui/icons-material/ArrowBack';
import ChevronRight from '@mui/icons-material/ChevronRight';
import Close from '@mui/icons-material/Close';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Slide, ToggleButton, ToggleButtonGroup, Tooltip, Typography, useMediaQuery, type IconButtonProps, type SlideProps } from '@mui/material';
import { cloneElement, type ReactElement, type ReactNode, type Ref } from 'react';
import { LANGS, type Lang } from '../../../shared/domain';
import { LANG_NAMES } from '../../../shared/i18n';
import { useSheetOpen, type LeaveGuard } from '../lib/router';
import { useT } from '../state/language';
import { stampPurple } from './theme';

/** Tooltip custom (muncul saat hover dan focus-visible) untuk tombol berikon yang sudah punya teks. */
export function Tip({ title, children }: { title: string; children: ReactElement<{ disabled?: boolean; loading?: boolean | null; children?: ReactNode; 'aria-label'?: string }> }) {
  // Judul kosong mematikan tooltip tanpa membuat ulang tombolnya, jadi fokusnya tidak hilang.
  const off = children.props.disabled || children.props.loading;
  const label = children.props.children;
  return (
    <Tooltip title={off ? '' : title} describeChild disableInteractive>
      {typeof label === 'string' && !children.props['aria-label'] ? cloneElement(children, { 'aria-label': label }) : children}
    </Tooltip>
  );
}

/** Tombol ikon saja: tooltip + aria-label wajib. */
export function IconAction({ label, children, disabled, ...props }: IconButtonProps & { label: string; href?: string; target?: string; rel?: string; ref?: Ref<HTMLButtonElement> }) {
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
  /** Tombol kedua juga sebuah pilihan, bukan sekadar menutup. Esc dan klik latar tetap hanya menutup. */
  onStay?: () => void;
  onClose: () => void;
  children: ReactNode;
}

/** Konfirmasi: tombol bertumpuk selebar kotak, fokus awal di Batal, Esc dan klik latar menutup. */
export function ConfirmDialog({ open, title, confirmLabel, stayLabel, danger = true, blocked, onConfirm, onStay, onClose, children }: ConfirmProps) {
  const t = useT();
  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle sx={{ pb: 1 }}>{title}</DialogTitle>
      <DialogContent sx={{ fontSize: '0.9375rem', color: 'text.secondary', overflowWrap: 'anywhere' }}>{children}</DialogContent>
      <DialogActions disableSpacing sx={{ px: 3, pb: 3, pt: 0, flexDirection: 'column', gap: 1.25 }}>
        <Button
          fullWidth
          variant="contained"
          size="large"
          color={danger ? 'error' : 'primary'}
          disabled={blocked}
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          {confirmLabel}
        </Button>
        <Button
          fullWidth
          variant="outlined"
          size="large"
          autoFocus
          onClick={() => {
            onStay?.();
            onClose();
          }}
        >
          {stayLabel ?? t.common.cancel}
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
  /** Mengisi seluruh layar HP, dengan panah kembali di kiri judulnya. */
  page?: boolean;
  children: ReactNode;
}

const SlideUp = ({ ref, ...props }: SlideProps & { ref?: Ref<unknown> }) => <Slide ref={ref} direction="up" {...props} />;

/** Lembar yang naik dari bawah di HP, dialog di layar lebar. */
export function Sheet({ title, onClose, footer, form, page, children }: SheetProps) {
  const t = useT();
  const phone = useMediaQuery('(max-width:599px)');
  useSheetOpen(!!form);
  return (
    <Dialog
      open
      onClose={(_, reason) => !(form && reason === 'backdropClick') && onClose()}
      maxWidth="xs"
      fullWidth
      fullScreen={phone && page}
      slots={phone ? { transition: SlideUp } : undefined}
      sx={phone && !page ? { '& .MuiDialog-container': { alignItems: 'flex-end' }, '& .MuiDialog-paper': { m: 0, width: '100%', maxWidth: '100%', maxHeight: '94dvh', borderRadius: '24px 24px 0 0' } } : undefined}
    >
      {phone && !page && <span className="sheet-handle" aria-hidden />}
      <DialogTitle sx={{ pl: { xs: phone && page ? 0.5 : 'var(--pad)', sm: 3 }, pr: { xs: 1, sm: 2 }, py: { xs: 1, sm: 2 }, display: 'flex', alignItems: 'center', justifyContent: phone && page ? 'flex-start' : 'space-between', gap: phone && page ? 0.5 : 1 }}>
        {phone && page && (
          <IconAction label={t.common.back} onClick={onClose}>
            <ArrowBack />
          </IconAction>
        )}
        {title}
        {!(phone && page) && (
          <IconAction label={t.common.close} onClick={onClose}>
            <Close />
          </IconAction>
        )}
      </DialogTitle>
      <DialogContent sx={{ px: { xs: 'var(--pad)', sm: 3 }, pt: '4px !important', pb: footer ? 2 : 3 }}>{children}</DialogContent>
      {footer && <DialogActions disableSpacing sx={{ display: 'block', px: { xs: 'var(--pad)', sm: 3 }, pt: 1.5, pb: 'calc(16px + env(safe-area-inset-bottom))', borderTop: 1, borderColor: 'divider', bgcolor: 'background.paper' }}>{footer}</DialogActions>}
    </Dialog>
  );
}

interface PageHeadProps {
  title: string;
  sub?: ReactNode;
  /** Tombol panah kembali di kiri judul. */
  onBack?: () => void;
  /** Judul dan keterangannya menjadi tautan, misalnya ke halaman pelanggan. */
  href?: string;
  /** Tombol bulat di kanan. */
  actions?: ReactNode;
}

/** Kepala halaman: panah kembali, judul, dan paling banyak satu dua tombol bulat. */
export function PageHead({ title, sub, onBack, href, actions }: PageHeadProps) {
  const t = useT();
  return (
    <Box component="header" sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minHeight: 48, mb: 1.5 }}>
      {onBack && (
        <Box sx={{ ml: -1.5 }}>
          <IconAction label={t.common.back} onClick={onBack}>
            <ArrowBack />
          </IconAction>
        </Box>
      )}
      <Box {...(href ? { component: 'a', href } : {})} sx={{ flex: 1, minWidth: 0, ...(href && { display: 'flex', flexDirection: 'column', justifyContent: 'center', minHeight: 48, color: 'inherit', textDecoration: 'none', borderRadius: 1, '&:focus-visible': { outline: `3px solid ${stampPurple}`, outlineOffset: 2 } }) }}>
        <Typography variant="h1" sx={{ overflowWrap: 'anywhere' }}>
          {title}
        </Typography>
        {sub && (
          <Typography component="p" sx={{ color: 'text.secondary', fontSize: '0.8125rem', lineHeight: 1.35, overflowWrap: 'anywhere' }}>
            {sub}
          </Typography>
        )}
      </Box>
      {actions}
    </Box>
  );
}

/** Garis langkah di bawah judul: yang sudah dan sedang dikerjakan berwarna. */
export const StepBar = ({ at, of }: { at: number; of: number }) => (
  <div className="step-bar" aria-hidden>
    {Array.from({ length: of }, (_, i) => (
      <span key={i} className={i < at ? 'on' : undefined} />
    ))}
  </div>
);

/** Tombol ikon bulat bergaris, untuk kanan atas halaman. */
export const roundAction = { bgcolor: 'background.paper', border: 1, borderColor: 'divider', color: 'text.primary', flex: '0 0 auto' } as const;

interface RowProps {
  title: ReactNode;
  sub?: ReactNode;
  icon?: ReactNode;
  tint?: 'red' | 'amber' | 'green' | 'plain';
  value?: ReactNode;
  href?: string;
  onClick?: () => void;
  external?: boolean;
  tip?: string;
}

/** Satu baris menu: ikon berkotak, judul, keterangan, nilai, dan panah. */
export function Row({ title, sub, icon, tint, value, href, onClick, external, tip }: RowProps) {
  const inside = (
    <>
      {icon && <span className={tint ? `row-icon tint-${tint}` : 'row-icon'}>{icon}</span>}
      <span className="row-text">
        <span className="row-title">{title}</span>
        {sub && <span className="row-sub">{sub}</span>}
      </span>
      {value !== undefined && <span className="row-value">{value}</span>}
      {(href || onClick) && <ChevronRight />}
    </>
  );
  if (!href && !onClick) return <div className="menu-row">{inside}</div>;
  const label = tip && typeof title === 'string' ? title : undefined;
  const action = href ? (
    <a className="menu-row" aria-label={label} href={href} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
      {inside}
    </a>
  ) : (
    <button type="button" className="menu-row" aria-label={label} onClick={onClick}>
      {inside}
    </button>
  );
  return tip ? <Tip title={tip}>{action}</Tip> : action;
}

/** Bilah tetap di bawah HP dengan satu tombol utama; di layar lebar menempel di akhir halamannya. `second` = tombol pendamping di bawahnya. */
export function Dock({ note, second, children }: { note?: ReactNode; second?: ReactNode; children: ReactNode }) {
  const side = useMediaQuery('(min-width:700px)');
  return (
    <>
      {!side && <Box aria-hidden sx={{ height: 100 + (note ? 32 : 0) + (second ? 62 : 0) }} />}
      <div className="dock">
        {note && <div className="dock-note">{note}</div>}
        {children}
        {second && <Box sx={{ mt: 1.25, '& > .MuiButton-root': { maxWidth: { sm: 420 } } }}>{second}</Box>}
      </div>
    </>
  );
}

interface EmptyProps {
  /** Gambar buatan untuk layar kosong. */
  art?: 'kosong-beres' | 'kosong-cari' | 'offline' | 'hanger' | 'bahan';
  icon?: ReactNode;
  tone?: 'ok' | 'bad';
  title: string;
  body?: ReactNode;
  level?: 'h1' | 'h2';
  children?: ReactNode;
}

/** Keadaan kosong atau gagal: satu gambar, satu kalimat, dan paling banyak satu tombol. */
export function Empty({ art, icon, tone, title, body, level = 'h2', children }: EmptyProps) {
  return (
    <div className="empty">
      <span className={`empty-art${tone ? ` empty-${tone}` : ''}`}>{art ? <img src={`/img/${art}.webp`} alt="" /> : icon}</span>
      <Typography variant={level} component={level} sx={{ fontSize: '1.1875rem', overflowWrap: 'anywhere' }}>
        {title}
      </Typography>
      {body && <Typography sx={{ mt: 0.75, maxWidth: 320, color: 'text.secondary', fontSize: '0.875rem' }}>{body}</Typography>}
      {children && <Box sx={{ mt: 2.5, width: '100%', maxWidth: 420, display: 'grid', gap: 1.25 }}>{children}</Box>}
    </div>
  );
}

/** Kartu rincian: label di kiri, nilai di kanan. */
export function Facts({ rows }: { rows: { label: ReactNode; value: ReactNode; color?: string; strong?: boolean }[] }) {
  return (
    <dl className="facts">
      {rows.map((r, i) => (
        <div key={i} className={r.strong ? 'strong' : undefined}>
          <dt>{r.label}</dt>
          <dd style={r.color ? { color: r.color } : undefined}>{r.value}</dd>
        </div>
      ))}
    </dl>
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
    <section style={{ marginTop: 20 }}>
      <Typography variant="h2" sx={{ mb: 1.25 }}>
        {title}
      </Typography>
      {children}
    </section>
  );
}

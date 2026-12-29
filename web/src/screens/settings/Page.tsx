import ArrowBack from '@mui/icons-material/ArrowBack';
import { Box, Typography } from '@mui/material';
import { createContext, useCallback, useContext, type ReactNode } from 'react';
import { useLand } from '../../lib/layout';
import { go } from '../../lib/router';
import { useT } from '../../state/language';
import { IconAction, PageHead } from '../../ui/common';

/** Ikon dan keterangan dari menunya, untuk kepala panel rincian. Null = halamannya berdiri sendiri. */
export const Panel = createContext<{ icon: ReactNode; hint: string } | null>(null);

/** Sesudah tersimpan: kembali ke menunya, kecuali menunya memang masih terlihat di samping rinciannya. */
export function useAfterSave(): () => void {
  const land = useLand();
  return useCallback(() => {
    if (!land) go('/settings');
  }, [land]);
}

export interface Chip {
  tone: 'ready' | 'late' | 'plain';
  text: string;
  /** Sambungan yang sedang hidup: ikon judulnya ikut hijau. */
  live?: boolean;
}

interface Props {
  title: string;
  hint?: string;
  list?: boolean;
  /** Keadaan sekarang, di kanan judul panel. */
  chip?: Chip;
  /** Bukan halaman pertama bagian ini, jadi di dalam panel pun tetap ada panah kembalinya. */
  inner?: boolean;
  onBack?: () => void;
  children: ReactNode;
}

/** Kerangka halaman di bawah Pengaturan. Isinya selalu di tempat yang sama, jadi memutar layar tidak mengulang isian yang terbuka. */
export function SettingsPage({ title, hint, list, chip, inner, onBack = () => go('/settings'), children }: Props) {
  const panel = useContext(Panel);
  const t = useT();
  return (
    <Box className={panel ? 'panel' : undefined} sx={panel ? undefined : { maxWidth: list ? 1080 : 640, mx: 'auto' }}>
      {panel ? (
        <header className="panel-head">
          {inner ? (
            <IconAction label={t.common.back} onClick={onBack}>
              <ArrowBack />
            </IconAction>
          ) : (
            <span className={chip?.live ? 'row-icon tint-green' : 'row-icon'}>{panel.icon}</span>
          )}
          <div>
            <h2>{title}</h2>
            <p>{hint ?? panel.hint}</p>
          </div>
          {chip && <span className={`panel-chip pill-${chip.tone}`}>{chip.text}</span>}
        </header>
      ) : (
        <PageHead title={title} onBack={onBack} />
      )}
      {!panel && hint && (
        <Typography color="textSecondary" sx={{ mt: -0.5, mb: 2, fontSize: '0.8125rem' }}>
          {hint}
        </Typography>
      )}
      <div className={panel ? 'panel-body' : undefined}>{children}</div>
    </Box>
  );
}

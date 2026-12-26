/** Layar yang hanya berisi satu hal, dan pita tanda demo. */
import { Box, Button, CircularProgress, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { useT } from '../state/language';
import { ink } from './theme';

/** Tinggi pita satu baris; bilah samping dikurangi sebesar ini supaya kakinya tidak terpotong. */
export const STRIP = 27;

export function Strip({ children }: { children: ReactNode }) {
  return <Box sx={{ bgcolor: ink, color: '#fff', textAlign: 'center', minHeight: STRIP, lineHeight: '19px', py: 0.5, px: 1, fontSize: '0.78rem', fontWeight: 700 }}>{children}</Box>;
}

/** Layar yang hanya berisi satu pesan dan satu tombol. */
export function Notice({ title, body, action, onAction }: { title: string; body: string; action: string; onAction: () => void }) {
  return (
    <Center>
      <Box sx={{ maxWidth: 360 }}>
        <Typography variant="h1">{title}</Typography>
        <Typography sx={{ my: 2 }}>{body}</Typography>
        <Button variant="contained" size="large" onClick={onAction}>
          {action}
        </Button>
      </Box>
    </Center>
  );
}

function Center({ children }: { children: ReactNode }) {
  return <Box sx={{ minHeight: '70dvh', display: 'grid', placeItems: 'center', p: 3, textAlign: 'center' }}>{children}</Box>;
}

export function Spinner() {
  const t = useT();
  return (
    <Center>
      <CircularProgress aria-label={t.common.loading} />
    </Center>
  );
}

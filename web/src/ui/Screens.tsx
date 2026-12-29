/** Layar yang hanya berisi satu hal. */
import { Box, Button, CircularProgress, Skeleton, Stack } from '@mui/material';
import type { ReactNode } from 'react';
import { useT } from '../state/language';
import { Empty } from './common';

/** Layar yang hanya berisi satu pesan dan satu tombol. */
export function Notice({ title, body, action, onAction }: { title: string; body: string; action: string; onAction: () => void }) {
  return (
    <Center>
      <Box sx={{ width: '100%', maxWidth: 400 }}>
        <Empty art="offline" level="h1" title={title} body={body}>
          <Button variant="contained" size="large" onClick={onAction}>
            {action}
          </Button>
        </Empty>
      </Box>
    </Center>
  );
}

function Center({ children }: { children: ReactNode }) {
  return <Box sx={{ minHeight: '70dvh', display: 'grid', placeItems: 'center', p: 2 }}>{children}</Box>;
}

export function Spinner() {
  const t = useT();
  return (
    <Center>
      <CircularProgress aria-label={t.common.loading} />
    </Center>
  );
}

/** Kerangka daftar kartu selama data pertama dimuat. */
export function CardBones({ count = 4 }: { count?: number }) {
  const t = useT();
  return (
    <Stack spacing={1.25} role="status" aria-label={t.common.loading}>
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} variant="rounded" animation="wave" height={86} sx={{ borderRadius: '18px', bgcolor: '#efe8da' }} />
      ))}
    </Stack>
  );
}

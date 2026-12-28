/** Layar yang hanya berisi satu hal. */
import { Box, Button, CircularProgress, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { useT } from '../state/language';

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

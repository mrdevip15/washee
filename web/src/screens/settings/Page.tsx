import ArrowBack from '@mui/icons-material/ArrowBack';
import { Box, Stack, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { go } from '../../lib/router';
import { useT } from '../../state/language';
import { IconAction } from '../../ui/common';

/** Kerangka halaman di bawah Pengaturan. */
export function SettingsPage({ title, hint, list, onBack = () => go('/settings'), children }: { title: string; hint?: string; list?: boolean; onBack?: () => void; children: ReactNode }) {
  const t = useT();
  return (
    <Box sx={{ maxWidth: list ? 1080 : 640, mx: 'auto' }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        <IconAction label={t.common.back} onClick={onBack}>
          <ArrowBack />
        </IconAction>
        <Typography variant="h1">{title}</Typography>
      </Stack>
      {hint && (
        <Typography color="text.secondary" sx={{ mt: 0.5 }}>
          {hint}
        </Typography>
      )}
      <Box sx={{ mt: 2.5 }}>{children}</Box>
    </Box>
  );
}

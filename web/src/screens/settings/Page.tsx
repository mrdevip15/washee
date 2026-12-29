import { Box, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import { go } from '../../lib/router';
import { PageHead } from '../../ui/common';

/** Kerangka halaman di bawah Pengaturan. */
export function SettingsPage({ title, hint, list, onBack = () => go('/settings'), children }: { title: string; hint?: string; list?: boolean; onBack?: () => void; children: ReactNode }) {
  return (
    <Box sx={{ maxWidth: list ? 1080 : 640, mx: 'auto' }}>
      <PageHead title={title} onBack={onBack} />
      {hint && (
        <Typography color="textSecondary" sx={{ mt: -0.5, mb: 2, fontSize: '0.8125rem' }}>
          {hint}
        </Typography>
      )}
      {children}
    </Box>
  );
}

import { Alert, Box, Button, CircularProgress } from '@mui/material';
import type { ReactNode } from 'react';
import { errorText, failedWith } from '../lib/api';
import { useT } from '../state/language';

/** Keadaan memuat dan gagal untuk data dari `useRemote`. Isi lama tetap tampil dengan keterangan di atasnya. */
export function Remote<T>({ of, children }: { of: { data?: T; failure: unknown; reload: () => void }; children: (data: T) => ReactNode }) {
  const t = useT();
  const { data, failure, reload } = of;
  return (
    <>
      {failure !== null && (
        <Alert severity="warning" sx={{ my: 2 }} action={<Button color="inherit" onClick={reload}>{t.common.retry}</Button>}>
          {failedWith(failure, 'NETWORK', 'UNAVAILABLE') ? (data ? t.app.staleData : t.app.needsServer) : errorText(t, failure)}
        </Alert>
      )}
      {data ? (
        children(data)
      ) : (
        failure === null && (
          <Box sx={{ py: 6, textAlign: 'center' }}>
            <CircularProgress aria-label={t.common.loading} />
          </Box>
        )
      )}
    </>
  );
}

/** QR dari payload yang sudah jadi. Tidak memakai sesi staf, jadi halaman pelanggan bisa memakainya. */
import { Alert, Box, CircularProgress, Stack, Typography } from '@mui/material';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { readQris } from '../../../shared/qris';
import { useT } from '../state/language';

/** SVG QR. `failed` hanya true setelah perpustakaan menolak payload yang ada. */
export function useQrisSvg(payload: string): { svg: string; failed: boolean } {
  const [svg, setSvg] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!payload) {
      setSvg('');
      setFailed(false);
      return;
    }
    let live = true;
    void QRCode.toString(payload, { type: 'svg', errorCorrectionLevel: 'M', margin: 2, width: 220, color: { dark: '#000000', light: '#ffffff' } })
      .then((next) => {
        if (!live) return;
        setSvg(next.replace(/^<\?xml[^>]*>\s*/i, ''));
        setFailed(false);
      })
      .catch(() => {
        if (!live) return;
        setSvg('');
        setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [payload]);
  return { svg, failed };
}

/** PNG untuk dibagikan. Null bila payload-nya kosong atau gambarnya gagal dibuat. */
export async function qrisPng(payload: string): Promise<File | null> {
  if (!payload) return null;
  try {
    const dataUrl = await QRCode.toDataURL(payload, { errorCorrectionLevel: 'M', margin: 2, width: 512, color: { dark: '#000000', light: '#ffffff' } });
    const blob = await (await fetch(dataUrl)).blob();
    return new File([blob], 'qris.png', { type: 'image/png' });
  } catch {
    return null;
  }
}

/** `plain` = hanya QR dan nama tokonya; jumlahnya sudah tertulis besar di atasnya. */
export function QrisPicture({ payload, money, staff = false, plain = false }: { payload: string; money: (amount: number) => string; staff?: boolean; plain?: boolean }) {
  const t = useT();
  const fields = payload ? readQris(payload) : null;
  const { svg, failed } = useQrisSvg(fields ? payload : '');
  if (!payload) return null;
  if (!fields || failed) return <Alert severity="warning">{t.pay.qrisBad}</Alert>;
  const amount = Number(fields['54'] ?? 0);
  const name = (fields['59'] ?? '').trim();
  const city = (fields['60'] ?? '').trim();
  const amountLabel = Number.isSafeInteger(amount) && amount > 0 ? money(amount) : '';
  if (!svg)
    return (
      <Box sx={{ display: 'grid', placeItems: 'center', minHeight: 220 }}>
        <CircularProgress />
      </Box>
    );
  return (
    <Stack spacing={1} sx={{ alignItems: 'center' }}>
      <Box
        role="img"
        aria-label={name && amountLabel ? t.pay.qrisFor(name, amountLabel) : t.payMethods.qris}
        sx={{ width: 220, maxWidth: '100%', lineHeight: 0, bgcolor: '#fff', p: 1, borderRadius: 2, '& svg': { width: '100%', height: 'auto', display: 'block' } }}
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      {name && (
        <Typography sx={{ fontWeight: 700, textAlign: 'center' }}>
          {name}
          {city ? ` · ${city}` : ''}
        </Typography>
      )}
      {amountLabel && !plain && (
        <Typography variant="body2" color="textSecondary" sx={{ textAlign: 'center' }}>
          {amountLabel}
        </Typography>
      )}
      {!plain && (
        <Typography variant="body2" color="textSecondary" sx={{ textAlign: 'center' }}>
          {t.pay.qrisAmount}
        </Typography>
      )}
      {staff && (
        <Alert severity="info" sx={{ width: '100%' }}>
          {t.pay.qrisHint}
        </Alert>
      )}
    </Stack>
  );
}

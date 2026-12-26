import { Box, Typography } from '@mui/material';
import type { PackageDto } from '../../../shared/api';
import { isUsable } from '../../../shared/charge';
import { localName, type Formatters } from '../../../shared/i18n';
import { useLanguage } from '../state/language';

/** Satu paket kiloan: sisa isinya dan masa berlakunya. */
export function PackageLine({ owned, f, now }: { owned: PackageDto; f: Formatters; now: Date }) {
  const { t, lang } = useLanguage();
  const usable = isUsable(owned, now);
  return (
    <>
      <div className="receipt-row">
        <b>{localName(owned, lang)}</b>
        <b>{t.wallet.left(f.qty(owned.leftCenti), f.qty(owned.qtyCenti))}</b>
      </div>
      <Box aria-hidden sx={{ height: 8, my: 0.5, borderRadius: 4, bgcolor: 'divider', overflow: 'hidden' }}>
        <Box sx={{ height: '100%', width: `${(owned.leftCenti / owned.qtyCenti) * 100}%`, bgcolor: usable ? 'primary.main' : 'text.secondary' }} />
      </Box>
      <Typography variant="body2" color={usable ? 'text.secondary' : 'error'}>
        {owned.expiresAt ? (usable ? t.wallet.until(f.date(owned.expiresAt)) : t.wallet.expired(f.date(owned.expiresAt))) : t.wallet.noExpiry}
      </Typography>
    </>
  );
}

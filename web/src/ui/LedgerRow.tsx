import { Box, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import type { WalletEntryDto } from '../../../shared/api';
import { localName, tagNumber, type Formatters } from '../../../shared/i18n';
import { changeText } from '../lib/wallet-text';
import { useLanguage } from '../state/language';

type Entry = Pick<WalletEntryDto, 'kind' | 'balance' | 'points' | 'pointHold' | 'qtyCenti' | 'packageName' | 'packageNameEn' | 'tagNo'>;

/** Satu baris buku saldo. Bila ada pesanannya, seluruh barisnya membuka pesanan itu. */
export function LedgerRow({ entry, href, f, trace, first }: { entry: Entry; href?: string; f: Formatters; trace: ReactNode; first?: boolean }) {
  const { t, lang } = useLanguage();
  return (
    <Box
      {...(href ? { component: 'a', href } : {})}
      sx={{ display: 'block', py: 1, minHeight: 48, color: 'inherit', textDecoration: 'none', borderTop: first ? 0 : 1, borderColor: 'divider', '&:hover .ledger-tag, &:focus-visible .ledger-tag': { textDecorationThickness: 2 } }}
    >
      <Box component="span" className="receipt-row">
        <span>
          {t.wallet.kinds[entry.kind]}
          {entry.packageName && ` · ${localName({ name: entry.packageName, nameEn: entry.packageNameEn ?? '' }, lang)}`}
          {entry.tagNo !== null && (
            <>
              {' · '}
              <Box component="span" className="ledger-tag" sx={href ? { color: 'primary.main', textDecoration: 'underline' } : undefined}>
                {t.order.title(tagNumber(entry.tagNo))}
              </Box>
            </>
          )}
        </span>
        <b>{changeText(entry, t, f)}</b>
      </Box>
      <Typography component="span" variant="caption" color="text.secondary" sx={{ display: 'block' }}>
        {trace}
      </Typography>
    </Box>
  );
}

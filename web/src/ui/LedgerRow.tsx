import Add from '@mui/icons-material/Add';
import Remove from '@mui/icons-material/Remove';
import type { ReactNode } from 'react';
import type { WalletEntryDto } from '../../../shared/api';
import { localName, tagNumber, type Formatters } from '../../../shared/i18n';
import { changeText } from '../lib/wallet-text';
import { useLanguage } from '../state/language';
import { Row } from './common';
import { useDisplay } from './display';
import { green } from './theme';

type Entry = Pick<WalletEntryDto, 'kind' | 'balance' | 'points' | 'pointHold' | 'qtyCenti' | 'packageName' | 'packageNameEn' | 'tagNo'>;

/** Satu baris buku saldo. Bila ada pesanannya, seluruh barisnya membuka pesanan itu. */
export function LedgerRow({ entry, href, f, trace }: { entry: Entry; href?: string; f: Formatters; trace: ReactNode }) {
  const { t, lang } = useLanguage();
  const { tags } = useDisplay();
  const more = entry.balance > 0 || (entry.balance === 0 && (entry.points > 0 || entry.qtyCenti > 0));
  const title = [t.wallet.kinds[entry.kind], entry.packageName && localName({ name: entry.packageName, nameEn: entry.packageNameEn ?? '' }, lang), entry.tagNo !== null && tags && t.order.title(tagNumber(entry.tagNo))].filter(Boolean).join(' · ');
  return <Row href={href} icon={more ? <Add /> : <Remove />} tint={more ? 'green' : undefined} title={title} sub={trace} value={<span style={more ? { color: green } : undefined}>{changeText(entry, t, f)}</span>} />;
}

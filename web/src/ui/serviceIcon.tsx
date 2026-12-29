import Air from '@mui/icons-material/Air';
import Checkroom from '@mui/icons-material/Checkroom';
import Iron from '@mui/icons-material/Iron';
import KingBed from '@mui/icons-material/KingBed';
import LocalLaundryService from '@mui/icons-material/LocalLaundryService';
import SquareFoot from '@mui/icons-material/SquareFoot';
import type { ReactNode } from 'react';
import type { Unit } from '../../../shared/domain';

/** Ikon layanan ditebak dari namanya; nama yang tidak dikenal memakai ikon satuannya. */
export function serviceIcon({ name, unit }: { name: string; unit: Unit }): ReactNode {
  if (/bed|cover|selimut|sprei|kasur|duvet|blanket/i.test(name)) return <KingBed />;
  if (/kering|dry/i.test(name)) return <Air />;
  if (/setrika|iron/i.test(name) && !/cuci|wash/i.test(name)) return <Iron />;
  return unit === 'kg' ? <LocalLaundryService /> : unit === 'm2' ? <SquareFoot /> : <Checkroom />;
}

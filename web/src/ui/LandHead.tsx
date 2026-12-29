import ArrowBack from '@mui/icons-material/ArrowBack';
import type { ReactNode } from 'react';
import { useT } from '../state/language';
import { IconAction } from './common';
import { StatusBar } from './StatusBar';

/** Kepala layar di tablet mendatar: judul besar, satu kalimat di bawahnya, lalu pita sambungan bila sedang perlu. */
export function LandHead({ title, sub, onBack }: { title: string; sub?: ReactNode; onBack?: () => void }) {
  const t = useT();
  return (
    <header className="land-head">
      {onBack && (
        <IconAction label={t.common.back} onClick={onBack}>
          <ArrowBack />
        </IconAction>
      )}
      <h1>{title}</h1>
      {sub && <p>{sub}</p>}
      <StatusBar />
    </header>
  );
}

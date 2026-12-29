import Check from '@mui/icons-material/Check';
import type { Stage } from '../../../shared/domain';

export interface Step {
  /** Tahap siap berwarna hijau. */
  stage?: Stage;
  name: string;
  time?: string;
}

/** Perjalanan cucian dari atas ke bawah: yang sudah lewat bercentang, yang sekarang ditebalkan; `live` = berdenyut. */
export function Steps({ steps, now, label, live }: { steps: Step[]; now: number; label: string; live?: boolean }) {
  return (
    <ol className={live ? 'steps steps-live' : 'steps'} aria-label={label}>
      {steps.map((s, i) => (
        <li key={s.name} className={[i < now ? 'passed' : '', i === now && s.stage === 'ready' ? 'step-ready' : ''].join(' ').trim() || undefined} aria-current={i === now ? 'step' : undefined}>
          <span className="step-knot">{i <= now && <Check />}</span>
          <span>{s.name}</span>
          <span className="step-time">{s.time}</span>
        </li>
      ))}
    </ol>
  );
}

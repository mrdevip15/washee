import CheckRounded from '@mui/icons-material/CheckRounded';
import TwoWheeler from '@mui/icons-material/TwoWheeler';
import { Typography } from '@mui/material';
import { isOpenTrip } from '../../../shared/domain';
import { useSession } from '../state/app';
import { useT } from '../state/language';

interface Props {
  value: string | null;
  onChange: (id: string | null) => void;
  /** Hari tugasnya, untuk menghitung siapa yang masih kosong. */
  day: string | null;
  /** Tanpa judul bila judul lembarnya sudah menanyakannya. */
  bare?: boolean;
}

/** Siapa kurirnya: satu ketukan memilih, ketukan kedua melepas. */
export function CourierField({ value, onChange, day, bare }: Props) {
  const { boot, trips } = useSession();
  const t = useT();
  const tasks = (id: string) => trips.filter((x) => x.courierId === id && x.day === day && isOpenTrip(x.status)).length;
  return (
    <div>
      {!bare && (
        <Typography sx={{ mb: 0.75, color: 'text.secondary', fontSize: '0.8125rem', fontWeight: 700 }}>{t.trip.courier}</Typography>
      )}
      <div className="rows" role="group" aria-label={t.trip.courier}>
        {boot.people.map((p) => {
          const on = p.id === value;
          return (
            <button key={p.id} type="button" className={on ? 'menu-row on' : 'menu-row'} aria-pressed={on} onClick={() => onChange(on ? null : p.id)}>
              <span className="row-icon">
                <TwoWheeler />
              </span>
              <span className="row-text">
                <span className="row-title">{p.name}</span>
                <span className="row-sub">{[p.jobTitle, day && t.trip.dayTasks(tasks(p.id))].filter(Boolean).join(' · ')}</span>
              </span>
              {on && <CheckRounded />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

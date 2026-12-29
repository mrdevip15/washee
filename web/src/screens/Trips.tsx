import { Alert, Box, ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useState } from 'react';
import { addDays, dayOf } from '../../../shared/days';
import { isOpenTrip } from '../../../shared/domain';
import { device } from '../lib/storage';
import type { TripView } from '../offline/project';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { Block } from '../ui/common';
import { TripCard } from '../ui/TripCard';
import { OnlineTabs } from './Bookings';

const bySchedule = (a: TripView, b: TripView) => `${a.day ?? '9'}${a.slot ?? ''}`.localeCompare(`${b.day ?? '9'}${b.slot ?? ''}`) || a.name.localeCompare(b.name);

/** Layar kurir: semua yang harus dijemput dan diantar, urut menurut jadwal. */
export function Trips() {
  const { boot, branch, trips, order, now } = useSession();
  const t = useT();
  // Kurir biasanya hanya ingin melihat bagiannya sendiri; pilihannya diingat di perangkat ini.
  const [mine, setMine] = useState(() => device.get('my-trips') === true);
  const today = dayOf(now, branch.timezone);
  const shown = trips.filter((x) => !mine || x.courierId === boot.me.id).sort(bySchedule);
  const open = shown.filter((x) => isOpenTrip(x.status));
  // Antaran yang cuciannya belum siap belum menjadi urusan kurir.
  const waits = (x: TripView) => x.kind === 'delivery' && (x.orderId ? order(x.orderId)?.stage !== 'ready' : true) && x.status !== 'on_way';
  const ready = open.filter((x) => !waits(x) && x.status !== 'asked');
  const groups = [
    { id: 'asked', title: t.trip.askedTitle, list: open.filter((x) => x.status === 'asked') },
    { id: 'late', title: t.trip.lateTitle, list: ready.filter((x) => x.day && x.day < today) },
    { id: 'today', title: t.common.today, list: ready.filter((x) => x.day === today) },
    { id: 'tomorrow', title: t.common.tomorrow, list: ready.filter((x) => x.day === addDays(today, 1)) },
    { id: 'later', title: t.trip.laterTitle, list: ready.filter((x) => x.day && x.day > addDays(today, 1)) },
    { id: 'undated', title: t.trip.undatedTitle, list: ready.filter((x) => !x.day) },
    { id: 'waiting', title: t.trip.waitingTitle, list: open.filter((x) => waits(x) && x.status !== 'asked') },
    { id: 'done', title: t.trip.doneTitle, list: shown.filter((x) => !isOpenTrip(x.status) && dayOf(new Date(x.statusAt), branch.timezone) === today) },
  ].filter((g) => g.list.length > 0);

  return (
    <Box sx={{ maxWidth: 1080, mx: 'auto' }}>
      <OnlineTabs current="trips" />
      <ToggleButtonGroup
        exclusive
        fullWidth
        color="primary"
        value={mine ? 'mine' : 'all'}
        onChange={(_, v: string | null) => {
          if (!v) return;
          device.set('my-trips', v === 'mine');
          setMine(v === 'mine');
        }}
        aria-label={t.trip.whose}
        sx={{ mt: 2, maxWidth: 480, display: 'flex' }}
      >
        <ToggleButton value="all">{t.trip.everyone}</ToggleButton>
        <ToggleButton value="mine">{t.trip.mine}</ToggleButton>
      </ToggleButtonGroup>
      {groups.length === 0 && (
        <Typography color="text.secondary" sx={{ mt: 3 }}>
          {mine ? t.trip.noneMine : t.trip.none}
        </Typography>
      )}
      {groups.map((g) => (
        <Block key={g.id} title={t.today.section(g.title, g.list.length)}>
          {g.id === 'late' && (
            <Alert severity="warning" sx={{ mb: 1 }}>
              {t.trip.lateHint}
            </Alert>
          )}
          <Box className="cards" sx={{ alignItems: 'start' }}>
            {g.list.map((x) => (
              <TripCard key={x.id} trip={x} />
            ))}
          </Box>
        </Block>
      ))}
    </Box>
  );
}

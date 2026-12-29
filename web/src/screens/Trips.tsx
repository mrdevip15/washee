import { Box, Stack, ToggleButton, ToggleButtonGroup, Tooltip, Typography, useMediaQuery } from '@mui/material';
import { useState } from 'react';
import { addDays, dayOf } from '../../../shared/days';
import { isOpenTrip } from '../../../shared/domain';
import { device } from '../lib/storage';
import type { TripView } from '../offline/project';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { Block, Empty } from '../ui/common';
import { TripCard } from '../ui/TripCard';
import { OnlineTabs } from './Bookings';

const bySchedule = (a: TripView, b: TripView) => `${a.day ?? '9'}${a.slot ?? ''}`.localeCompare(`${b.day ?? '9'}${b.slot ?? ''}`) || a.name.localeCompare(b.name);

/** Layar kurir: semua yang harus dijemput dan diantar, urut menurut jadwal. */
export function Trips() {
  const { boot, branch, trips, order, now, f } = useSession();
  const t = useT();
  const side = useMediaQuery('(min-width:700px)');
  // Yang punya tugas langsung melihat bagiannya sendiri; pilihannya diingat di perangkat ini.
  const [mine, setMine] = useState(() => {
    const kept = device.get('my-trips');
    return typeof kept === 'boolean' ? kept : trips.some((x) => x.courierId === boot.me.id && isOpenTrip(x.status));
  });
  const today = dayOf(now, branch.timezone);
  const shown = trips.filter((x) => !mine || x.courierId === boot.me.id).sort(bySchedule);
  const open = shown.filter((x) => isOpenTrip(x.status));
  // Antaran yang cuciannya belum siap belum menjadi urusan kurir.
  const waits = (x: TripView) => x.kind === 'delivery' && (x.orderId ? order(x.orderId)?.stage !== 'ready' : true) && x.status !== 'on_way';
  const riding = open.filter((x) => x.status === 'on_way');
  const ready = open.filter((x) => !waits(x) && x.status !== 'asked' && x.status !== 'on_way');
  const groups = [
    { id: 'riding', title: t.trip.statuses.on_way, list: riding },
    { id: 'asked', title: t.trip.askedTitle, list: open.filter((x) => x.status === 'asked') },
    { id: 'late', title: t.trip.lateTitle, list: ready.filter((x) => x.day && x.day < today) },
    { id: 'today', title: t.common.today, list: ready.filter((x) => x.day === today) },
    { id: 'tomorrow', title: t.common.tomorrow, list: ready.filter((x) => x.day === addDays(today, 1)) },
    { id: 'later', title: t.trip.laterTitle, list: ready.filter((x) => x.day && x.day > addDays(today, 1)) },
    { id: 'undated', title: t.trip.undatedTitle, list: ready.filter((x) => !x.day) },
    { id: 'waiting', title: t.trip.waitingTitle, list: open.filter((x) => waits(x) && x.status !== 'asked') },
    { id: 'done', title: t.trip.doneTitle, list: shown.filter((x) => !isOpenTrip(x.status) && dayOf(new Date(x.statusAt), branch.timezone) === today) },
  ].filter((g) => g.list.length > 0);
  const busyToday = riding.length + ready.filter((x) => x.day && x.day <= today).length;

  return (
    <Box sx={{ maxWidth: 1080, mx: 'auto' }}>
      {mine && !side ? (
        // Kurir tidak perlu melihat permintaan: yang penting tugasnya hari ini.
        <Stack component="header" direction="row" spacing={1.25} sx={{ alignItems: 'center', mb: 1.75 }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography noWrap color="textSecondary" sx={{ fontSize: '0.8125rem' }}>
              {t.today.hello(boot.me.name)}
            </Typography>
            <Typography variant="h1">{busyToday ? t.trip.todayTasks(busyToday) : f.longDate(now)}</Typography>
          </Box>
          <Tooltip title={t.nav.settings}>
            <a className="avatar" href="#/settings" aria-label={t.nav.me(boot.me.name)}>
              {boot.me.name.trim().slice(0, 1).toUpperCase()}
            </a>
          </Tooltip>
        </Stack>
      ) : (
        <OnlineTabs current="trips" />
      )}
      <ToggleButtonGroup
        exclusive
        fullWidth
        value={mine ? 'mine' : 'all'}
        onChange={(_, v: string | null) => {
          if (!v) return;
          device.set('my-trips', v === 'mine');
          setMine(v === 'mine');
        }}
        aria-label={t.trip.whose}
        sx={{ mt: mine && !side ? 0 : 1.5, maxWidth: 560, display: 'flex' }}
      >
        <ToggleButton value="mine">{t.trip.mine}</ToggleButton>
        <ToggleButton value="all">{t.trip.everyone}</ToggleButton>
      </ToggleButtonGroup>
      {groups.length === 0 && <Empty art="kosong-beres" title={t.trip.none} body={t.trip.noneBody} />}
      {groups.map((g) => (
        <Block key={g.id} title={`${g.title} ${g.list.length}`}>
          {g.id === 'late' && (
            <Typography color="textSecondary" sx={{ mt: -0.75, mb: 1.25, fontSize: '0.8125rem' }}>
              {t.trip.lateHint}
            </Typography>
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

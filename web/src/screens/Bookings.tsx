import Add from '@mui/icons-material/Add';
import ChevronRight from '@mui/icons-material/ChevronRight';
import { Alert, Box, Button, Chip, Stack, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import type { BookingDto } from '../../../shared/api';
import { isOpenBooking } from '../../../shared/domain';
import { localName } from '../../../shared/i18n';
import { useSession } from '../state/app';
import { useLanguage, useT } from '../state/language';
import { Block, Tip } from '../ui/common';
import { go } from '../lib/router';

/** Permintaan yang pesanannya sudah dibuat di perangkat ini tetapi belum sampai ke server. */
export const useBecoming = () => {
  const { ops } = useSession();
  return new Set(ops.flatMap((op) => (op.kind === 'create' && op.body.bookingId ? [op.body.bookingId] : [])));
};

/** Dua halaman yang berpasangan: permintaan dari rumah, dan perjalanan kurirnya. */
export function OnlineTabs({ current }: { current: 'bookings' | 'trips' }) {
  const { bookings, trips } = useSession();
  const t = useT();
  const waiting = bookings.filter((b) => b.status === 'new').length;
  const asked = trips.filter((x) => x.status === 'asked').length;
  const tabs = [
    { id: 'bookings', label: t.booking.tab, n: waiting },
    { id: 'trips', label: t.trip.tab, n: asked },
  ];
  return (
    <>
      <Typography variant="h1">{t.booking.title}</Typography>
      <nav className="sub-tabs" aria-label={t.booking.title} style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
        {tabs.map((x) => (
          <a key={x.id} href={`#/${x.id}`} aria-current={x.id === current ? 'page' : undefined}>
            {x.n ? t.today.section(x.label, x.n) : x.label}
          </a>
        ))}
      </nav>
    </>
  );
}

export function useItemsText() {
  const { boot, f } = useSession();
  const { t, lang } = useLanguage();
  return (booking: BookingDto) =>
    booking.items
      .map((i) => {
        const service = boot.services.find((s) => s.id === i.serviceId);
        if (!service) return '';
        return i.qtyCenti ? `${localName(service, lang)} ${f.qty(i.qtyCenti)} ${t.units[service.unit]}` : localName(service, lang);
      })
      .filter(Boolean)
      .join(' · ');
}

function Row({ booking, mark }: { booking: BookingDto; mark?: ReactNode }) {
  const { f, now } = useSession();
  const t = useT();
  const items = useItemsText();
  const when = f.schedule(booking.day, booking.slot, now);
  return (
    <a className="menu-row" href={`#/bookings/${booking.id}`}>
      <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
        <Typography component="span" sx={{ display: 'block', fontWeight: 800, overflowWrap: 'anywhere' }}>
          {booking.name}
        </Typography>
        <Typography component="span" variant="body2" sx={{ display: 'block' }}>
          {booking.pickup ? t.booking.pickupAt(when ?? t.schedule.none) : t.booking.selfDrop}
        </Typography>
        <Typography component="span" variant="body2" color="text.secondary" sx={{ display: 'block', overflowWrap: 'anywhere' }}>
          {items(booking)}
        </Typography>
        <Box component="span" sx={{ display: 'flex', gap: 0.75, mt: 0.5, flexWrap: 'wrap' }}>
          <Chip component="span" size="small" variant="outlined" label={t.booking.sources[booking.source]} />
          {booking.delivery && <Chip component="span" size="small" variant="outlined" label={t.booking.alsoDelivery} />}
          {!isOpenBooking(booking.status) && <Chip component="span" size="small" label={t.booking.statuses[booking.status]} />}
          {mark}
        </Box>
        <Typography component="span" variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5 }}>
          {t.booking.askedAt(f.when(booking.createdAt, now))}
        </Typography>
      </Box>
      <ChevronRight />
    </a>
  );
}

export function Bookings() {
  const { bookings, boot, online, isOwner } = useSession();
  const t = useT();
  const becoming = useBecoming();
  const fresh = bookings.filter((b) => b.status === 'new' && !becoming.has(b.id)).reverse();
  const accepted = bookings.filter((b) => b.status === 'accepted' && !becoming.has(b.id)).sort((a, b) => `${a.day ?? '9'}${a.slot ?? ''}`.localeCompare(`${b.day ?? '9'}${b.slot ?? ''}`));
  const closed = bookings.filter((b) => !isOpenBooking(b.status) || becoming.has(b.id)).slice(0, 20);
  const list = (rows: BookingDto[], empty: string) =>
    rows.length === 0 ? (
      <Typography color="text.secondary">{empty}</Typography>
    ) : (
      <Stack spacing={1}>
        {rows.map((b) => (
          <Row key={b.id} booking={b} mark={becoming.has(b.id) && <Chip component="span" size="small" label={t.tag.waiting} />} />
        ))}
      </Stack>
    );
  return (
    <Box sx={{ maxWidth: 720, mx: 'auto' }}>
      <OnlineTabs current="bookings" />
      {!boot.rules.bookingOpen && (
        <Alert severity="info" sx={{ mt: 2 }} action={isOwner ? <Button color="inherit" href="#/settings/rules">{t.booking.openIt}</Button> : undefined}>
          {t.booking.closedNow}
        </Alert>
      )}
      <Block title={t.today.section(t.booking.fresh, fresh.length)}>{list(fresh, t.booking.noFresh)}</Block>
      <Block title={t.today.section(t.booking.accepted, accepted.length)}>{list(accepted, t.booking.noAccepted)}</Block>
      <Tip title={t.booking.addTip}>
        <Button variant="outlined" size="large" startIcon={<Add />} disabled={!online} onClick={() => go('/bookings/new')} sx={{ mt: 2, minHeight: 56 }}>
          {t.booking.add}
        </Button>
      </Tip>
      {closed.length > 0 && <Block title={t.booking.closed}>{list(closed, '')}</Block>}
    </Box>
  );
}

import AddIcCall from '@mui/icons-material/AddIcCall';
import MoveToInbox from '@mui/icons-material/MoveToInbox';
import Schedule from '@mui/icons-material/Schedule';
import Storefront from '@mui/icons-material/Storefront';
import { Alert, Box, Button, useMediaQuery } from '@mui/material';
import type { BookingDto } from '../../../shared/api';
import { isOpenBooking } from '../../../shared/domain';
import { localName } from '../../../shared/i18n';
import { go } from '../lib/router';
import { useSession } from '../state/app';
import { useLanguage, useT } from '../state/language';
import { Block, Empty, PageHead, Row, Tip } from '../ui/common';

/** Permintaan yang pesanannya sudah dibuat di perangkat ini tetapi belum sampai ke server. */
export const useBecoming = () => {
  const { ops } = useSession();
  return new Set(ops.flatMap((op) => (op.kind === 'create' && op.body.bookingId ? [op.body.bookingId] : [])));
};

/** Dua halaman yang berpasangan: permintaan dari rumah, dan perjalanan kurirnya. */
export function OnlineTabs({ current }: { current: 'bookings' | 'trips' }) {
  const { bookings, trips } = useSession();
  const t = useT();
  // Di layar lebar halaman ini ada di menu samping, jadi tidak perlu panah kembali.
  const side = useMediaQuery('(min-width:700px)');
  const becoming = useBecoming();
  const waiting = bookings.filter((b) => b.status === 'new' && !becoming.has(b.id)).length;
  const asked = trips.filter((x) => x.status === 'asked').length;
  const tabs = [
    { id: 'bookings', label: t.booking.tab, n: waiting },
    { id: 'trips', label: t.trip.tab, n: asked },
  ];
  return (
    <>
      <PageHead title={t.booking.title} onBack={side ? undefined : () => go('/')} />
      <nav className="sub-tabs" aria-label={t.booking.title} style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', marginTop: 0 }}>
        {tabs.map((x) => (
          <a key={x.id} href={`#/${x.id}`} aria-current={x.id === current ? 'page' : undefined}>
            {x.n ? `${x.label} ${x.n}` : x.label}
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
      .join(', ');
}

export function Bookings() {
  const { bookings, boot, online, isOwner, f, now } = useSession();
  const t = useT();
  const items = useItemsText();
  const becoming = useBecoming();
  const fresh = bookings.filter((b) => b.status === 'new' && !becoming.has(b.id)).reverse();
  const accepted = bookings.filter((b) => b.status === 'accepted' && !becoming.has(b.id)).sort((a, b) => `${a.day ?? '9'}${a.slot ?? ''}`.localeCompare(`${b.day ?? '9'}${b.slot ?? ''}`));
  const closed = bookings.filter((b) => !isOpenBooking(b.status) || becoming.has(b.id)).slice(0, 20);
  const when = (b: BookingDto) => f.schedule(b.day, b.slot, now) ?? t.schedule.none;
  const icon = (b: BookingDto) => (b.pickup ? <MoveToInbox /> : <Storefront />);
  return (
    <Box sx={{ maxWidth: 1080, mx: 'auto' }}>
      <OnlineTabs current="bookings" />
      {!boot.rules.bookingOpen && (
        <Alert severity="info" sx={{ mt: 2 }} action={isOwner ? <Button color="inherit" href="#/settings/rules">{t.booking.openIt}</Button> : undefined}>
          {t.booking.closedNow}
        </Alert>
      )}
      {fresh.length > 0 && (
        <Block title={t.booking.fresh}>
          <Box className="cards deal">
            {fresh.map((b) => (
              <Row key={b.id} icon={icon(b)} tint="red" title={b.name} sub={[b.pickup ? t.booking.pickupAt(f.mid(when(b))) : t.booking.selfDrop, items(b)].filter(Boolean).join(' · ')} href={`#/bookings/${b.id}`} />
            ))}
          </Box>
        </Block>
      )}
      {accepted.length > 0 && (
        <Block title={t.booking.accepted}>
          <Box className="cards">
            {accepted.map((b) => (
              <Row key={b.id} icon={<Schedule />} title={b.name} sub={b.pickup ? t.booking.plannedAt(f.mid(when(b))) : [t.booking.selfDrop, items(b)].filter(Boolean).join(' · ')} href={`#/bookings/${b.id}`} />
            ))}
          </Box>
        </Block>
      )}
      {fresh.length + accepted.length === 0 && <Empty art="kosong-beres" title={t.booking.noFresh} body={t.booking.noFreshBody} />}
      <Tip title={t.booking.addTip}>
        <Button variant="outlined" size="large" fullWidth startIcon={<AddIcCall />} disabled={!online} onClick={() => go('/bookings/new')} sx={{ mt: 2, maxWidth: { sm: 420 } }}>
          {t.booking.add}
        </Button>
      </Tip>
      {closed.length > 0 && (
        <Block title={t.booking.closed}>
          <Box className="cards">
            {closed.map((b) => (
              <Row key={b.id} icon={icon(b)} tint="plain" title={b.name} sub={becoming.has(b.id) ? t.tag.waiting : t.booking.statuses[b.status]} href={`#/bookings/${b.id}`} />
            ))}
          </Box>
        </Block>
      )}
    </Box>
  );
}

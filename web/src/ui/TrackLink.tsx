import AddLink from '@mui/icons-material/AddLink';
import ContentCopyOutlined from '@mui/icons-material/ContentCopyOutlined';
import LinkOffOutlined from '@mui/icons-material/LinkOffOutlined';
import { Alert, Box, Button, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import { isOpenBooking } from '../../../shared/domain';
import { TRACK_CLOSED_MS } from '../../../shared/links';
import type { BookingDto, CustomerDto, OrderDto, OrderResultDto, TripResultDto } from '../../../shared/api';
import { trackText } from '../../../shared/messages';
import { tagText } from '../../../shared/temp-code';
import { newId } from '../lib/id';
import { linksAreLocal, trackLink } from '../lib/links';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { useToast } from '../state/toast';
import { ConfirmDialog, IconAction, Tip } from './common';
import { useDisplay } from './display';
import { ChatButton } from './WhatsAppButton';

/** Link lacak satu pesanan: kirim, salin, matikan, atau buat yang baru. */
type Props = { order: OrderDto; customer?: CustomerDto; booking?: never } | { booking: BookingDto; order?: never; customer?: never };
export function TrackLink({ order, customer, booking }: Props) {
  const { boot, branch, online, call, keep, keepTrips, now } = useSession();
  const t = useT();
  const { tags } = useDisplay();
  const { notify, notifyError } = useToast();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const turn = async (on: boolean) => {
    setBusy(true);
    try {
      const change = { eventId: newId(), on };
      if (booking) {
        await keepTrips(await call<TripResultDto>('POST', `/branches/${branch.id}/bookings/${booking.id}/track`, change));
      } else {
        const { order: fresh, customer: owner } = await call<OrderResultDto>('POST', `/branches/${branch.id}/orders/${order.id}/track`, change);
        await keep({ orders: [fresh], customers: [owner] });
      }
      notify(on ? t.track.made : t.track.stopped);
    } catch (error) {
      notifyError(error);
    }
    setBusy(false);
  };
  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      notify(t.track.copied);
    } catch {
      // Di http biasa papan klip tidak tersedia; alamatnya tetap tampil dan bisa ditandai sendiri.
      notify(t.track.copyFailed, 'warning');
    }
  };
  if (order?.tagNo === null) return <Typography color="textSecondary">{t.track.afterSent}</Typography>;
  const token = booking ? booking.track : order.track;
  const closed = order?.cancelledAt ?? (order?.stage === 'picked_up' ? order.stageAt : booking && !isOpenBooking(booking.status) ? booking.handledAt : null);
  if (closed && now.getTime() >= Date.parse(closed) + TRACK_CLOSED_MS)
    return <Typography color="textSecondary">{t.track.expired}</Typography>;
  if (!token)
    return (
      <>
        <Typography color="textSecondary" sx={{ mb: 1 }}>
          {t.track.none}
        </Typography>
        <Tip title={t.track.make}>
          <Button startIcon={<AddLink />} aria-label={t.track.make} variant="outlined" disabled={!online} loading={busy} onClick={() => void turn(true)}>
            {t.track.make}
          </Button>
        </Tip>
      </>
    );
  const url = trackLink(token);
  const shop = { shopName: boot.shop.name, demo: boot.shop.demo, lang: boot.shop.noteLang, branch };
  return (
    <>
      <Typography variant="body2" color="textSecondary">
        {booking ? t.track.requestHint : t.track.hint}
      </Typography>
      <Box component="a" href={url} target="_blank" rel="noopener noreferrer" sx={{ display: 'block', minHeight: 48, my: 1, overflowWrap: 'anywhere', color: 'primary.main', fontWeight: 700 }}>
        {url}
      </Box>
      {linksAreLocal && (
        <Alert severity="info" sx={{ mb: 1 }}>
          {t.track.localOnly}
        </Alert>
      )}
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
        {customer && <ChatButton phone={customer.phone} text={trackText(shop, customer.name, tags ? tagText(order) : null, url)} label={t.track.send} tip={t.track.sendTip} sx={{ flex: 1 }} />}
        <IconAction label={t.track.copy} onClick={() => void copy(url)}>
          <ContentCopyOutlined />
        </IconAction>
        <Tip title={t.track.stopTip}>
          <Button color="error" aria-label={t.track.stop} startIcon={<LinkOffOutlined />} disabled={!online || busy} onClick={() => setAsking(true)}>
            {t.track.stop}
          </Button>
        </Tip>
      </Stack>
      <ConfirmDialog open={asking} title={t.track.stopTitle} confirmLabel={t.track.stop} onClose={() => setAsking(false)} onConfirm={() => void turn(false)}>
        {t.track.stopBody}
      </ConfirmDialog>
    </>
  );
}

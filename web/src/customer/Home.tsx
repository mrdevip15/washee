import ChevronRight from '@mui/icons-material/ChevronRight';
import EventBusyOutlined from '@mui/icons-material/EventBusyOutlined';
import LocalLaundryServiceOutlined from '@mui/icons-material/LocalLaundryServiceOutlined';
import LocalOfferOutlined from '@mui/icons-material/LocalOfferOutlined';
import { Box, Button, Stack, Typography } from '@mui/material';
import { useState } from 'react';
import type { PublicBookingDto } from '../../../shared/api';
import { localName } from '../../../shared/i18n';
import { go } from '../lib/router';
import { promoValueText } from '../lib/wallet-text';
import { useLanguage } from '../state/language';
import { useToast } from '../state/toast';
import { Art, Block, ConfirmDialog, Tip } from '../ui/common';
import { card, OrderTag, RequestCard } from './parts';
import { useMine } from './state';

export function Home() {
  const { my, f, now, orders, more, act, loadOlder } = useMine();
  const { t, lang } = useLanguage();
  const { notify, notifyError } = useToast();
  const [closing, setClosing] = useState<PublicBookingDto | null>(null);
  const [busy, setBusy] = useState(false);
  const running = orders.filter((o) => !o.cancelledAt && o.stage !== 'picked_up');
  const finished = orders.filter((o) => o.cancelledAt || o.stage === 'picked_up');
  const { rules } = my;
  const showPoints = rules.pointsEvery !== null || my.points > 0;

  const cancel = async (booking: PublicBookingDto) => {
    try {
      await act(`/bookings/${booking.id}/cancel`);
      notify(t.my.cancelledNow);
    } catch (error) {
      notifyError(error);
    }
  };
  const next = async () => {
    setBusy(true);
    try {
      await loadOlder(finished[finished.length - 1].receivedAt);
    } catch (error) {
      notifyError(error);
    }
    setBusy(false);
  };

  return (
    <>
      <Typography variant="h1" sx={{ overflowWrap: 'anywhere' }}>
        {t.my.hello(my.me.name)}
      </Typography>

      {(my.balance > 0 || showPoints || my.packages.length > 0) && (
        <Box component="a" href="#/wallet" className="menu-row" sx={{ mt: 2 }}>
          <Stack component="span" direction="row" spacing={3} sx={{ flex: 1, minWidth: 0 }}>
            <span>
              <Typography component="span" variant="body2" sx={{ display: 'block' }}>
                {t.wallet.balance}
              </Typography>
              <Typography component="span" variant="h2" sx={{ display: 'block' }}>
                {f.money(my.balance)}
              </Typography>
            </span>
            {showPoints && (
              <span>
                <Typography component="span" variant="body2" sx={{ display: 'block' }}>
                  {t.my.points}
                </Typography>
                <Typography component="span" variant="h2" sx={{ display: 'block' }}>
                  {f.int(my.points)}
                </Typography>
              </span>
            )}
          </Stack>
          <ChevronRight />
        </Box>
      )}

      {rules.bookingOpen && (
        <Tip title={t.my.bookNowTip}>
          <Button variant="contained" size="large" fullWidth startIcon={<LocalLaundryServiceOutlined />} onClick={() => go('/book')} sx={{ minHeight: 56, mt: 2 }}>
            {t.my.bookNow}
          </Button>
        </Tip>
      )}

      {my.bookings.length > 0 && (
        <Block title={t.my.requests}>
          <Stack spacing={1.25}>
            {my.bookings.map((b) => (
              <RequestCard key={b.id} booking={b} branch={my.branch} f={f} now={now}>
                {b.canCancel && (
                  <Tip title={t.my.cancelRequestTip}>
                    <Button color="error" variant="outlined" startIcon={<EventBusyOutlined />} onClick={() => setClosing(b)} sx={{ mt: 1.5 }}>
                      {t.my.cancelRequest}
                    </Button>
                  </Tip>
                )}
              </RequestCard>
            ))}
          </Stack>
        </Block>
      )}

      {running.length > 0 && (
        <Block title={t.my.running}>
          <Stack spacing={1.25}>
            {running.map((o) => (
              <OrderTag key={o.id} order={o} f={f} now={now} />
            ))}
          </Stack>
        </Block>
      )}

      {orders.length === 0 && my.bookings.length === 0 && (
        <Box sx={{ textAlign: 'center', mt: 4 }}>
          <Art name="empty" width={220} />
          <Typography variant="h2" sx={{ mt: 2 }}>
            {t.my.emptyTitle}
          </Typography>
          <Typography>{t.my.emptyBody}</Typography>
        </Box>
      )}

      {my.promos.length > 0 && (
        <Block title={t.my.promos}>
          <Stack spacing={1}>
            {my.promos.map((p) => (
              <Stack key={p.id} direction="row" spacing={1.5} sx={{ ...card, alignItems: 'center' }}>
                <Box sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
                  <Typography sx={{ fontWeight: 800 }}>{localName({ name: p.title, nameEn: p.titleEn }, lang)}</Typography>
                  <Typography variant="body2">{promoValueText(p, t, f)}</Typography>
                  <Typography variant="body2" color="text.secondary">
                    <b>{p.code}</b>
                    {p.endsOn && ` · ${t.my.promoUntil(f.day(p.endsOn, null))}`}
                  </Typography>
                </Box>
                {rules.bookingOpen && (
                  <Tip title={t.my.promoUseTip}>
                    <Button variant="outlined" startIcon={<LocalOfferOutlined />} onClick={() => go(`/book/${p.code}`)}>
                      {t.my.promoUse}
                    </Button>
                  </Tip>
                )}
              </Stack>
            ))}
          </Stack>
        </Block>
      )}

      {finished.length > 0 && (
        <Block title={t.my.finished}>
          <Stack spacing={1.25}>
            {finished.map((o) => (
              <OrderTag key={o.id} order={o} f={f} now={now} />
            ))}
            {more && (
              <Button loading={busy} onClick={() => void next()}>
                {t.my.more}
              </Button>
            )}
          </Stack>
        </Block>
      )}

      <ConfirmDialog open={closing !== null} title={t.my.cancelTitle} confirmLabel={t.my.cancelRequest} stayLabel={t.common.dontCancel} onClose={() => setClosing(null)} onConfirm={() => closing && void cancel(closing)}>
        {t.my.cancelBody}
      </ConfirmDialog>
    </>
  );
}

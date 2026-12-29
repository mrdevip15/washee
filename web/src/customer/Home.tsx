import AccountBalanceWallet from '@mui/icons-material/AccountBalanceWallet';
import EventBusyOutlined from '@mui/icons-material/EventBusyOutlined';
import LocalOffer from '@mui/icons-material/LocalOffer';
import LocalShipping from '@mui/icons-material/LocalShipping';
import { Box, Button, Typography } from '@mui/material';
import { useState } from 'react';
import type { PublicBookingDto } from '../../../shared/api';
import { localName } from '../../../shared/i18n';
import { go } from '../lib/router';
import { promoValueText } from '../lib/wallet-text';
import { useLanguage } from '../state/language';
import { useToast } from '../state/toast';
import { Block, ConfirmDialog, Empty, Row, Tip } from '../ui/common';
import { NowCard, PastRow, RequestCard } from './parts';
import { useMine } from './state';

/** Yang selesai cukup beberapa; sisanya dibuka lewat "Semua". */
const RECENT = 3;

export function Home() {
  const { my, f, now, orders, more, act, loadOlder } = useMine();
  const { t, lang } = useLanguage();
  const { notify, notifyError } = useToast();
  const [closing, setClosing] = useState<PublicBookingDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  const running = orders.filter((o) => !o.cancelledAt && o.stage !== 'picked_up').sort((a, b) => Number(b.stage === 'ready') - Number(a.stage === 'ready'));
  const finished = orders.filter((o) => o.cancelledAt || o.stage === 'picked_up');
  const { rules } = my;
  const showPoints = rules.pointsEvery !== null || my.points > 0;
  const none = orders.length === 0 && my.bookings.length === 0;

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
  const book = rules.bookingOpen && (
    <Tip title={t.my.bookNowTip}>
      <Button variant="contained" size="large" fullWidth startIcon={<LocalShipping />} onClick={() => go('/book')}>
        {t.my.bookNow}
      </Button>
    </Tip>
  );

  return (
    <>
      <Box component="header" sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 2 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography color="textSecondary" sx={{ fontSize: '0.875rem', overflowWrap: 'anywhere' }}>
            {t.my.hello(my.me.name)}
          </Typography>
          <Typography variant="h1">{t.my.mine}</Typography>
        </Box>
        <a className="avatar" href="#/account" aria-label={t.my.nav.account}>
          {my.me.name.replace(/^(bu|pak|mbak|mas|kak)\s+/i, '').slice(0, 1).toUpperCase()}
        </a>
      </Box>

      {none && (
        <Empty art="kosong-cari" title={t.my.emptyTitle} body={rules.bookingOpen ? t.my.emptyBook : t.my.emptyBody}>
          {book}
        </Empty>
      )}

      <Box className="rows deal">
        {running.map((o) => (
          <NowCard key={o.id} order={o} f={f} now={now} />
        ))}
        {my.bookings.map((b) => (
          <RequestCard key={b.id} booking={b} branch={my.branch} f={f} now={now}>
            {b.canCancel && (
              <Tip title={t.my.cancelRequestTip}>
                <Button color="error" fullWidth startIcon={<EventBusyOutlined />} onClick={() => setClosing(b)} sx={{ mt: 1 }}>
                  {t.my.cancelRequest}
                </Button>
              </Tip>
            )}
          </RequestCard>
        ))}
        {(my.balance > 0 || showPoints || my.packages.length > 0) && (
          <Row href="#/wallet" icon={<AccountBalanceWallet />} title={t.wallet.balanceOf(f.money(my.balance))} sub={[showPoints && t.wallet.points(f.int(my.points)), my.packages.length > 0 && t.my.packageCount(my.packages.length)].filter(Boolean).join(' · ')} />
        )}
      </Box>

      {finished.length > 0 && (
        <Box component="section" sx={{ mt: 2 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', minHeight: 48 }}>
            <Typography variant="h2">{t.my.finished}</Typography>
            {!all && (finished.length > RECENT || more) && (
              <Tip title={t.my.allTip}>
                <Button onClick={() => setAll(true)} sx={{ mr: -1 }}>
                  {t.my.all}
                </Button>
              </Tip>
            )}
          </Box>
          <div className="rows">
            {finished.slice(0, all ? undefined : RECENT).map((o) => (
              <PastRow key={o.id} order={o} f={f} now={now} />
            ))}
            {all && more && (
              <Button loading={busy} onClick={() => void next()}>
                {t.my.more}
              </Button>
            )}
          </div>
        </Box>
      )}

      {!none && book && <Box sx={{ mt: 2 }}>{book}</Box>}

      {my.promos.length > 0 && (
        <Block title={t.my.promos}>
          <div className="rows">
            {my.promos.map((p) => (
              <Row
                key={p.id}
                icon={<LocalOffer />}
                title={localName({ name: p.title, nameEn: p.titleEn }, lang)}
                sub={[promoValueText(p, t, f), p.code, p.endsOn && t.my.promoUntil(f.day(p.endsOn, null))].filter(Boolean).join(' · ')}
                value={rules.bookingOpen ? t.my.promoUse : undefined}
                href={rules.bookingOpen ? `#/book/${p.code}` : undefined}
              />
            ))}
          </div>
        </Block>
      )}

      <ConfirmDialog open={closing !== null} title={t.my.cancelTitle} confirmLabel={t.my.cancelRequest} stayLabel={t.common.dontCancel} onClose={() => setClosing(null)} onConfirm={() => closing && void cancel(closing)}>
        {t.my.cancelBody}
      </ConfirmDialog>
    </>
  );
}

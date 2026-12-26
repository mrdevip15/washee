import ChevronRight from '@mui/icons-material/ChevronRight';
import LocalShippingOutlined from '@mui/icons-material/LocalShippingOutlined';
import MoveToInboxOutlined from '@mui/icons-material/MoveToInboxOutlined';
import { Alert, Box, Button, CircularProgress, Typography } from '@mui/material';
import type { ReactNode } from 'react';
import type { ReportDto } from '../../../shared/api';
import { isOpenTrip } from '../../../shared/domain';
import { dayKey } from '../../../shared/i18n';
import { profitOf } from '../../../shared/money';
import { isLate } from '../../../shared/nota';
import { useRemote } from '../lib/remote';
import type { OrderView } from '../offline/project';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { ClaimTag } from '../ui/ClaimTag';
import { Art, Block } from '../ui/common';
import { ReadyTag } from '../ui/ReadyContact';
import { condensed, stageColor } from '../ui/theme';
import { useBecoming } from './Bookings';

/** Khusus Owner: uang hari ini, dengan tautan ke laporan lengkap. */
function MoneyToday({ today }: { today: string }) {
  const { branch, f } = useSession();
  const t = useT();
  const { data } = useRemote<ReportDto>(`/branches/${branch.id}/reports?from=${today}&to=${today}`);
  return (
    <a className="menu-row" href="#/money/report" style={{ maxWidth: 560, marginTop: 12 }}>
      <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
        <Typography component="span" sx={{ display: 'block', fontWeight: 800 }}>
          {t.today.money}
        </Typography>
        <Typography component="span" variant="body2" color="text.secondary" sx={{ display: 'block' }}>
          {data ? t.today.moneyLine(f.money(data.totals.paidIn), f.money(data.totals.refunded + data.totals.spent)) : t.today.moneyWaiting}
        </Typography>
      </Box>
      {data && (
        <Box component="span" sx={{ textAlign: 'right' }}>
          <Typography component="span" variant="body2" sx={{ display: 'block' }}>
            {t.money.profit}
          </Typography>
          <b>{f.money(profitOf(data.totals))}</b>
        </Box>
      )}
      <ChevronRight />
    </a>
  );
}

/** Permintaan yang menunggu jawaban toko, dan perjalanan kurir hari ini. */
function OnlineToday({ today }: { today: string }) {
  const { boot, bookings, trips, order } = useSession();
  const t = useT();
  const becoming = useBecoming();
  const fresh = bookings.filter((b) => b.status === 'new' && !becoming.has(b.id)).length + trips.filter((x) => x.status === 'asked').length;
  const due = trips.filter((x) => isOpenTrip(x.status) && x.status !== 'asked' && x.day !== null && x.day <= today && (x.kind === 'pickup' || (x.orderId && order(x.orderId)?.stage === 'ready')));
  const mine = due.filter((x) => x.courierId === boot.me.id).length;
  const rows = [
    ...(fresh ? [{ href: '#/bookings', icon: <MoveToInboxOutlined color="error" />, title: t.today.requests(fresh), hint: t.today.requestsHint }] : []),
    ...(due.length ? [{ href: '#/trips', icon: <LocalShippingOutlined color="primary" />, title: t.today.trips(due.length), hint: mine ? t.today.tripsMine(mine) : t.today.tripsHint }] : []),
  ];
  return rows.map((r) => (
    <a key={r.href} className="menu-row" href={r.href} style={{ maxWidth: 560, marginTop: 12 }}>
      {r.icon}
      <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
        <Typography component="span" sx={{ display: 'block', fontWeight: 800 }}>
          {r.title}
        </Typography>
        <Typography component="span" variant="body2" color="text.secondary" sx={{ display: 'block' }}>
          {r.hint}
        </Typography>
      </Box>
      <ChevronRight />
    </a>
  ));
}

function Section({ title, orders, empty, tag }: { title: string; orders: OrderView[]; empty: string; tag?: (order: OrderView) => ReactNode }) {
  const t = useT();
  return (
    <Block title={t.today.section(title, orders.length)}>
      {orders.length === 0 ? (
        <Typography color="text.secondary">{empty}</Typography>
      ) : (
        <Box sx={{ display: 'grid', gap: 1.25, gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))' }}>
          {orders.map((o) => (
            <div key={o.id}>{tag ? tag(o) : <ClaimTag order={o} />}</div>
          ))}
        </Box>
      )}
    </Block>
  );
}

export function Today() {
  const { orders, customers, bookings, unpaid, boot, branch, isOwner, f, now, loaded, online, refresh } = useSession();
  const t = useT();
  const open = orders.filter((o) => !o.cancelledAt && o.stage !== 'picked_up').sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const today = dayKey(now, branch.timezone);

  const late = open.filter((o) => isLate(o, now));
  const dueToday = open.filter((o) => o.stage !== 'ready' && !isLate(o, now) && dayKey(new Date(o.dueAt), branch.timezone) === today);
  // Yang paling lama menunggu diambil di atas.
  const ready = open.filter((o) => o.stage === 'ready').sort((a, b) => a.stageAt.localeCompare(b.stageAt));

  const stats = [
    { label: t.today.late, value: late.length, color: stageColor.washing },
    { label: t.today.dueTodayShort, value: dueToday.length, color: stageColor.received },
    { label: t.today.ready, value: ready.length, color: stageColor.ready },
  ];

  return (
    <>
      <Typography variant="h1">{t.today.title}</Typography>
      <Typography color="text.secondary">{t.today.greeting(f.longDate(now), boot.me.name)}</Typography>

      {!loaded && !online ? (
        <Alert severity="warning" sx={{ mt: 2 }} action={<Button color="inherit" onClick={() => void refresh().catch(() => {})}>{t.common.retry}</Button>}>
          {t.today.noCopy}
        </Alert>
      ) : !loaded ? (
        <Box sx={{ py: 6, textAlign: 'center' }}>
          <CircularProgress aria-label={t.common.loading} />
        </Box>
      ) : orders.length + customers.length + bookings.length === 0 ? (
        <Box sx={{ py: 3, textAlign: 'center' }}>
          <Art name="empty" width={320} />
          <Typography variant="h2" sx={{ mt: 2 }}>
            {t.today.emptyTitle}
          </Typography>
          <Typography color="text.secondary">{t.today.emptyHint}</Typography>
        </Box>
      ) : (
        <>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 1, mt: 2, maxWidth: 560 }}>
            {stats.map((s) => (
              <Box key={s.label} sx={{ bgcolor: s.color, borderRadius: 2, p: 1.25 }}>
                <Typography sx={{ fontFamily: condensed, fontWeight: 700, fontSize: '2rem', lineHeight: 1 }}>{f.int(s.value)}</Typography>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>
                  {s.label}
                </Typography>
              </Box>
            ))}
          </Box>
          <Typography variant="body2" sx={{ mt: 1 }}>
            {t.today.unpaid} <b>{f.money(unpaid)}</b>
          </Typography>
          <OnlineToday today={today} />
          {isOwner && <MoneyToday today={today} />}

          <Section title={t.today.late} orders={late} empty={t.today.noLate} />
          <Section title={t.today.dueToday} orders={dueToday} empty={t.today.noDue} />
          <Section title={t.today.ready} orders={ready} empty={t.today.noReady} tag={(o) => <ReadyTag order={o} />} />
        </>
      )}
    </>
  );
}

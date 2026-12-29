import ChevronRight from '@mui/icons-material/ChevronRight';
import Inventory2Outlined from '@mui/icons-material/Inventory2Outlined';
import ExpandLess from '@mui/icons-material/ExpandLess';
import ExpandMore from '@mui/icons-material/ExpandMore';
import LocalShippingOutlined from '@mui/icons-material/LocalShippingOutlined';
import MoveToInboxOutlined from '@mui/icons-material/MoveToInboxOutlined';
import { Alert, Box, Button, CircularProgress, Typography } from '@mui/material';
import { useState, type ReactNode } from 'react';
import type { ReportDto, SupplyDto } from '../../../shared/api';
import { isOpenTrip } from '../../../shared/domain';
import { dayKey } from '../../../shared/i18n';
import { profitOf } from '../../../shared/money';
import { isLate } from '../../../shared/nota';
import { useRemote } from '../lib/remote';
import type { OrderView } from '../offline/project';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { ClaimTag } from '../ui/ClaimTag';
import { Art, Block, Tip } from '../ui/common';
import { ReadyTag } from '../ui/ReadyContact';
import { useBecoming } from './Bookings';

/** Khusus Owner: uang hari ini, dengan tautan ke laporan lengkap. */
function MoneyToday({ today }: { today: string }) {
  const { branch, f } = useSession();
  const t = useT();
  const { data } = useRemote<ReportDto>(`/branches/${branch.id}/reports?from=${today}&to=${today}`);
  return (
    <a className="menu-row" href="#/money/report" style={{ marginTop: 8 }}>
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
    ...(fresh ? [{ href: '#/bookings', icon: <MoveToInboxOutlined color="error" />, title: t.today.requests(fresh), hint: null }] : []),
    ...(due.length ? [{ href: '#/trips', icon: <LocalShippingOutlined color="primary" />, title: t.today.trips(due.length), hint: mine ? t.today.tripsMine(mine) : null }] : []),
  ];
  return rows.map((r) => (
    <a key={r.href} className="menu-row" href={r.href} style={{ marginTop: 8, minHeight: 48, paddingBlock: 6 }}>
      {r.icon}
      <Box component="span" sx={{ flex: 1, minWidth: 0 }}>
        <Typography component="span" sx={{ display: 'block', fontWeight: 800 }}>
          {r.title}
        </Typography>
        {r.hint && (
          <Typography component="span" variant="body2" color="text.secondary" sx={{ display: 'block' }}>
            {r.hint}
          </Typography>
        )}
      </Box>
      <ChevronRight />
    </a>
  ));
}

/** Stok yang menipis ikut muncul di Hari Ini, jadi tidak perlu dicari di tab Uang. */
function LowStock() {
  const { branch } = useSession();
  const t = useT();
  const { data } = useRemote<SupplyDto[]>(`/branches/${branch.id}/supplies`);
  const low = data?.filter((s) => s.active && s.low).length ?? 0;
  if (!low) return null;
  return (
    <a className="menu-row" href="#/money/stock" style={{ marginTop: 8, minHeight: 48, paddingBlock: 6 }}>
      <Inventory2Outlined color="warning" />
      <Typography component="span" sx={{ flex: 1, fontWeight: 800 }}>
        {t.flow.lowStock(low)}
      </Typography>
      <ChevronRight />
    </a>
  );
}

function Cards({ orders, tag }: { orders: OrderView[]; tag?: (order: OrderView) => ReactNode }) {
  return (
    <Box sx={{ display: 'grid', gap: 1.25, gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 290px), 1fr))' }}>
      {orders.map((o) => (
        <div key={o.id}>{tag ? tag(o) : <ClaimTag order={o} />}</div>
      ))}
    </Box>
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
  const queues: { id: string; title: string; orders: OrderView[]; tag?: (order: OrderView) => ReactNode }[] = [
    { id: 'late', title: t.today.late, orders: late },
    { id: 'ready', title: t.today.ready, orders: ready, tag: (o: OrderView) => <ReadyTag order={o} /> },
    { id: 'due', title: t.today.dueToday, orders: dueToday },
  ].filter((q) => q.orders.length > 0);
  const [primary, ...rest] = queues;
  const [extra, setExtra] = useState<string | null>(null);

  return (
    <Box sx={{ maxWidth: 1080, mx: 'auto' }}>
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
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 1fr) 320px' }, gridTemplateAreas: { xs: '"online" "queue" "more"', lg: '"queue online" "queue more"' }, gridTemplateRows: { lg: 'auto 1fr' }, columnGap: 3, alignItems: 'start' }}>
          <Box sx={{ gridArea: 'online', minWidth: 0 }}>
            <OnlineToday today={today} />
          </Box>
          <Box sx={{ gridArea: 'queue', minWidth: 0, '& > section': { mt: { lg: 1 } } }}>
          {primary ? (
            <Block title={t.today.section(primary.title, primary.orders.length)}>
              <Cards orders={primary.orders} tag={primary.tag} />
            </Block>
          ) : (
            <Typography color="text.secondary" sx={{ mt: 2 }}>
              {t.today.clear}
            </Typography>
          )}
          {rest.map((q) => (
            <Box key={q.id} sx={{ mt: 1.5 }}>
              <Tip title={q.title}>
                <Button
                  fullWidth
                  variant="outlined"
                  endIcon={extra === q.id ? <ExpandLess /> : <ExpandMore />}
                  onClick={() => setExtra(extra === q.id ? null : q.id)}
                  aria-expanded={extra === q.id}
                  sx={{ justifyContent: 'space-between', minHeight: 48, textTransform: 'none', color: 'text.primary' }}
                >
                  {t.today.section(q.title, q.orders.length)}
                </Button>
              </Tip>
              {extra === q.id && (
                <Box sx={{ mt: 1.25 }}>
                  <Cards orders={q.orders} tag={q.tag} />
                </Box>
              )}
            </Box>
          ))}
          </Box>
          <Box sx={{ gridArea: 'more', minWidth: 0, mt: { xs: 2, lg: 0 } }}>
            {unpaid > 0 && (
              <a className="menu-row" href="#/money/owed" style={{ marginTop: 8, minHeight: 48, paddingBlock: 6 }}>
                <Typography component="span" sx={{ flex: 1 }}>
                  {t.today.unpaid} <b>{f.money(unpaid)}</b>
                </Typography>
                <ChevronRight />
              </a>
            )}
            {isOwner && <MoneyToday today={today} />}
            {isOwner && <LowStock />}
          </Box>
        </Box>
      )}
    </Box>
  );
}

import { Box, CircularProgress, Typography } from '@mui/material';
import type { OrderDto } from '../../../shared/api';
import { dayKey } from '../../../shared/i18n';
import { isLate } from '../../../shared/nota';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { ClaimTag } from '../ui/ClaimTag';
import { Art, Block } from '../ui/common';
import { condensed, stageColor } from '../ui/theme';

function Section({ title, orders, empty }: { title: string; orders: OrderDto[]; empty: string }) {
  const t = useT();
  return (
    <Block title={t.today.section(title, orders.length)}>
      {orders.length === 0 ? (
        <Typography color="text.secondary">{empty}</Typography>
      ) : (
        <Box sx={{ display: 'grid', gap: 1.25, gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))' }}>
          {orders.map((o) => (
            <ClaimTag key={o.id} order={o} />
          ))}
        </Box>
      )}
    </Block>
  );
}

export function Today() {
  const { orders, customers, unpaid, boot, branch, f, now, loaded } = useSession();
  const t = useT();
  const open = orders.filter((o) => !o.cancelledAt && o.stage !== 'picked_up').sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const today = dayKey(now, branch.timezone);

  const late = open.filter((o) => isLate(o, now));
  const dueToday = open.filter((o) => o.stage !== 'ready' && !isLate(o, now) && dayKey(new Date(o.dueAt), branch.timezone) === today);
  const ready = open.filter((o) => o.stage === 'ready');

  const stats = [
    { label: t.today.late, value: late.length, color: stageColor.washing },
    { label: t.today.dueTodayShort, value: dueToday.length, color: stageColor.received },
    { label: t.today.ready, value: ready.length, color: stageColor.ready },
  ];

  return (
    <>
      <Typography variant="h1">{t.today.title}</Typography>
      <Typography color="text.secondary">{t.today.greeting(f.longDate(now), boot.me.name)}</Typography>

      {!loaded ? (
        <Box sx={{ py: 6, textAlign: 'center' }}>
          <CircularProgress aria-label={t.common.loading} />
        </Box>
      ) : orders.length + customers.length === 0 ? (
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

          <Section title={t.today.late} orders={late} empty={t.today.noLate} />
          <Section title={t.today.dueToday} orders={dueToday} empty={t.today.noDue} />
          <Section title={t.today.ready} orders={ready} empty={t.today.noReady} />
        </>
      )}
    </>
  );
}

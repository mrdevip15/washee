import { Box, Typography } from '@mui/material';
import { isLate, isOpen, orderDue, rp, sameDay } from '../model/format';
import { useStore } from '../model/store';
import type { Order } from '../model/types';
import { ClaimTag } from '../ui/ClaimTag';

function Section({ title, orders, empty }: { title: string; orders: Order[]; empty: string }) {
  return (
    <Box component="section" sx={{ mt: 3 }}>
      <Typography variant="h2" sx={{ mb: 1 }}>
        {title} ({orders.length})
      </Typography>
      {orders.length === 0 ? (
        <Typography color="text.secondary">{empty}</Typography>
      ) : (
        <Box sx={{ display: 'grid', gap: 1.25, gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))' }}>
          {orders.map((o) => (
            <ClaimTag key={o.id} order={o} />
          ))}
        </Box>
      )}
    </Box>
  );
}

export function Today() {
  const { orders, staff } = useStore();
  const now = new Date();
  const byDue = (a: Order, b: Order) => a.dueAt.localeCompare(b.dueAt);
  const open = orders.filter(isOpen).sort(byDue);

  const late = open.filter((o) => isLate(o, now));
  const dueToday = open.filter((o) => o.stage !== 'siap' && !isLate(o, now) && sameDay(new Date(o.dueAt), now));
  const ready = open.filter((o) => o.stage === 'siap');
  const unpaid = orders.filter((o) => !o.cancelledAt).reduce((s, o) => s + orderDue(o), 0);

  const stats = [
    { label: 'Terlambat', value: String(late.length), color: '#ffa3c4' },
    { label: 'Hari ini', value: String(dueToday.length), color: '#ffd75e' },
    { label: 'Siap diambil', value: String(ready.length), color: '#8fdc9b' },
  ];

  return (
    <>
      <Typography variant="h1">Hari Ini</Typography>
      <Typography color="text.secondary">
        {now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' })} · Halo, {staff?.name}
      </Typography>

      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 1, mt: 2, maxWidth: 560 }}>
        {stats.map((s) => (
          <Box key={s.label} sx={{ bgcolor: s.color, borderRadius: 2, p: 1.25 }}>
            <Typography sx={{ fontFamily: '"Barlow Condensed"', fontWeight: 700, fontSize: '2rem', lineHeight: 1 }}>{s.value}</Typography>
            <Typography variant="body2" sx={{ fontWeight: 700 }}>
              {s.label}
            </Typography>
          </Box>
        ))}
      </Box>
      <Typography variant="body2" sx={{ mt: 1 }}>
        Belum dibayar pelanggan: <b>{rp(unpaid)}</b>
      </Typography>

      <Section title="Terlambat" orders={late} empty="Tidak ada yang terlambat." />
      <Section title="Jatuh tempo hari ini" orders={dueToday} empty="Tidak ada tenggat lain hari ini." />
      <Section title="Siap diambil" orders={ready} empty="Belum ada yang menunggu diambil." />
    </>
  );
}

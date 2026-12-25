import { Box, Chip, Typography } from '@mui/material';
import { isLate, orderDue, rp, stageColor, stageLabel, summary, tagNumber, when } from '../model/format';
import { useStore } from '../model/store';
import type { Order } from '../model/types';

export function TagStub({ order }: { order: Order }) {
  return (
    <span className="tag-stub" style={{ background: order.cancelledAt ? '#d9d3c7' : stageColor[order.stage] }}>
      <span className="tag-hole" aria-hidden />
      <span className="tag-no">{tagNumber(order.tagNo)}</span>
      <span className="tag-stage">{order.cancelledAt ? 'Batal' : stageLabel[order.stage]}</span>
    </span>
  );
}

export function ClaimTag({ order, compact = false }: { order: Order; compact?: boolean }) {
  const { customers } = useStore();
  const customer = customers.find((c) => c.id === order.customerId);
  const due = orderDue(order);
  const late = isLate(order);

  return (
    <a className={compact ? 'tag tag-compact' : 'tag'} href={`#/pesanan/${order.id}`}>
      <TagStub order={order} />
      <Box component="span" sx={{ display: 'block', p: 1.25, minWidth: 0 }}>
        <Typography component="span" noWrap sx={{ display: 'block', fontWeight: 800 }}>
          {customer?.name}
        </Typography>
        <Typography component="span" noWrap variant="body2" color="text.secondary" sx={{ display: 'block' }}>
          {summary(order)}
        </Typography>
        <Typography
          component="span"
          variant="body2"
          sx={{ display: 'block', mt: 0.5, fontWeight: 700, color: late ? 'error.main' : 'text.primary' }}
        >
          {late ? 'Terlambat · ' : ''}
          {when(order.dueAt)}
        </Typography>
        <Box component="span" sx={{ display: 'flex', gap: 0.75, mt: 0.75, flexWrap: 'wrap' }}>
          {order.speed === 'express' && <Chip component="span" size="small" color="primary" label="Express" />}
          <Chip
            component="span"
            size="small"
            variant="outlined"
            color={due ? 'error' : 'success'}
            label={due ? `Kurang ${rp(due)}` : 'Lunas'}
          />
        </Box>
      </Box>
    </a>
  );
}

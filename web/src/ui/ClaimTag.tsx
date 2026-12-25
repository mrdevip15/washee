import { Box, Chip, Typography } from '@mui/material';
import type { OrderDto } from '../../../shared/api';
import { localName, tagNumber } from '../../../shared/i18n';
import { isLate } from '../../../shared/nota';
import { useSession } from '../state/app';
import { useLanguage } from '../state/language';
import { mutedTag, stageColor } from './theme';

export function TagStub({ order }: { order: OrderDto }) {
  const { t } = useLanguage();
  return (
    <span className="tag-stub" style={{ background: order.cancelledAt ? mutedTag : stageColor[order.stage] }}>
      <span className="tag-hole" aria-hidden />
      <span className="tag-no">{tagNumber(order.tagNo)}</span>
      <span className="tag-stage">{order.cancelledAt ? t.tag.cancelled : t.stages[order.stage]}</span>
    </span>
  );
}

export function ClaimTag({ order, compact = false }: { order: OrderDto; compact?: boolean }) {
  const { customer, f, now } = useSession();
  const { t, lang } = useLanguage();
  const due = order.total - order.paid;
  const late = isLate(order, now);
  // Setelah siap, yang berguna adalah sudah berapa lama menunggu, bukan tenggatnya.
  const finished = order.stage === 'ready' || order.stage === 'picked_up';
  const summary = order.lines.map((l) => `${f.qty(l.qtyCenti)} ${t.units[l.unit]} ${localName(l, lang)}`).join(' · ');

  return (
    <a className={compact ? 'tag tag-compact' : 'tag'} href={`#/order/${order.id}`}>
      <TagStub order={order} />
      <Box component="span" sx={{ display: 'block', p: 1.25, minWidth: 0 }}>
        <Typography component="span" noWrap sx={{ display: 'block', fontWeight: 800 }}>
          {customer(order.customerId)?.name}
        </Typography>
        <Typography component="span" noWrap variant="body2" color="text.secondary" sx={{ display: 'block' }}>
          {summary}
        </Typography>
        <Typography component="span" variant="body2" sx={{ display: 'block', mt: 0.5, fontWeight: 700, color: late ? 'error.main' : 'text.primary' }}>
          {finished ? `${t.stages[order.stage]} · ${f.when(order.stageAt, now)}` : late ? t.tag.late(f.when(order.dueAt, now)) : f.when(order.dueAt, now)}
        </Typography>
        <Box component="span" sx={{ display: 'flex', gap: 0.75, mt: 0.75, flexWrap: 'wrap' }}>
          {order.speed === 'express' && <Chip component="span" size="small" color="primary" label={t.speeds.express} />}
          <Chip component="span" size="small" variant="outlined" color={due ? 'error' : 'success'} label={due ? t.tag.owed(f.money(due)) : t.tag.paid} />
        </Box>
      </Box>
    </a>
  );
}

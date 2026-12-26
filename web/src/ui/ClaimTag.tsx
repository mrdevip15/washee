import CloudOffOutlined from '@mui/icons-material/CloudOffOutlined';
import ReportOutlined from '@mui/icons-material/ReportOutlined';
import { Box, Chip, Typography } from '@mui/material';
import type { OrderDto } from '../../../shared/api';
import { localName } from '../../../shared/i18n';
import { dueOf, owedBackOf } from '../../../shared/money';
import { isLate } from '../../../shared/nota';
import { tagText } from '../../../shared/temp-code';
import type { OrderView } from '../offline/project';
import { useSession } from '../state/app';
import { useLanguage } from '../state/language';
import { mutedTag, stageColor } from './theme';

export function TagStub({ order }: { order: OrderDto }) {
  const { t } = useLanguage();
  return (
    <span className="tag-stub" style={{ background: order.cancelledAt ? mutedTag : stageColor[order.stage] }}>
      <span className="tag-hole" aria-hidden />
      <span className="tag-no">{tagText(order)}</span>
      {order.tagNo === null && <span className="tag-temp">{t.tag.temporary}</span>}
      <span className="tag-stage">{order.cancelledAt ? t.tag.cancelled : t.stages[order.stage]}</span>
    </span>
  );
}

/** `title` menggantikan nama pelanggan, misalnya di halaman pelanggan itu sendiri. */
export function ClaimTag({ order, compact = false, title }: { order: OrderView; compact?: boolean; title?: string }) {
  const { customer, f, now } = useSession();
  const { t, lang } = useLanguage();
  const due = dueOf(order);
  const back = owedBackOf(order);
  const late = isLate(order, now);
  // Setelah siap, yang berguna adalah sudah berapa lama menunggu, bukan tenggatnya.
  const finished = order.stage === 'ready' || order.stage === 'picked_up';
  const summary = order.lines.map((l) => `${f.qty(l.qtyCenti)} ${t.units[l.unit]} ${localName(l, lang)}`).join(' · ');

  return (
    <a className={compact ? 'tag tag-compact' : 'tag'} href={`#/order/${order.id}`}>
      <TagStub order={order} />
      <Box component="span" sx={{ display: 'block', p: 1.25, minWidth: 0 }}>
        <Typography component="span" noWrap sx={{ display: 'block', fontWeight: 800 }}>
          {title ?? customer(order.customerId)?.name}
        </Typography>
        <Typography component="span" noWrap variant="body2" color="text.secondary" sx={{ display: 'block' }}>
          {summary}
        </Typography>
        <Typography component="span" variant="body2" sx={{ display: 'block', mt: 0.5, fontWeight: 700, color: late ? 'error.main' : 'text.primary' }}>
          {finished ? `${t.stages[order.stage]} · ${f.when(order.stageAt, now)}` : late ? t.tag.late(f.when(order.dueAt, now)) : f.when(order.dueAt, now)}
        </Typography>
        <Box component="span" sx={{ display: 'flex', gap: 0.75, mt: 0.75, flexWrap: 'wrap' }}>
          {order.speed === 'express' && <Chip component="span" size="small" color="primary" label={t.speeds.express} />}
          {(due > 0 || !order.cancelledAt) && <Chip component="span" size="small" variant="outlined" color={due ? 'error' : 'success'} label={due ? t.tag.owed(f.money(due)) : t.tag.paid} />}
          {back > 0 && <Chip component="span" size="small" color="error" label={t.tag.owedBack(f.money(back))} />}
          {order.check > 0 ? (
            <Chip component="span" size="small" color="error" icon={<ReportOutlined />} label={t.tag.check} />
          ) : (
            order.waiting > 0 && <Chip component="span" size="small" color="default" icon={<CloudOffOutlined />} label={t.tag.waiting} />
          )}
        </Box>
      </Box>
    </a>
  );
}

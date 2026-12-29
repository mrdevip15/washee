import CloudOffOutlined from '@mui/icons-material/CloudOffOutlined';
import ReportOutlined from '@mui/icons-material/ReportOutlined';
import { Box, Chip, Typography } from '@mui/material';
import { localName } from '../../../shared/i18n';
import { dueOf, owedBackOf } from '../../../shared/money';
import { isLate } from '../../../shared/nota';
import type { OrderView } from '../offline/project';
import { useSession } from '../state/app';
import { useLanguage } from '../state/language';
import { TagStub } from './TagStub';
import { useStages } from './stages';

/**
 * `title` menggantikan nama pelanggan, misalnya di halaman pelanggan itu sendiri. `quiet` dipakai di bawah judul antrean:
 * kata yang sudah ada di judul atau di tag tidak diulang, dan "Lunas" tidak ditulis karena tidak meminta tindakan.
 */
export function ClaimTag({ order, compact = false, title, quiet = false }: { order: OrderView; compact?: boolean; title?: string; quiet?: boolean }) {
  const { customer, f, now } = useSession();
  const stages = useStages();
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
          {finished ? (quiet ? f.when(order.stageAt, now) : `${stages.names[order.stage]} · ${f.when(order.stageAt, now)}`) : late && !quiet ? t.tag.late(f.when(order.dueAt, now)) : f.when(order.dueAt, now)}
        </Typography>
        <Box component="span" sx={{ display: 'flex', gap: 0.75, mt: 0.75, flexWrap: 'wrap' }}>
          {order.speed === 'express' && <Chip component="span" size="small" color="primary" label={t.speeds.express} />}
          {(due > 0 || (!quiet && !order.cancelledAt)) && <Chip component="span" size="small" variant="outlined" color={due ? 'error' : 'success'} label={due ? t.tag.owed(f.money(due)) : t.tag.paid} />}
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

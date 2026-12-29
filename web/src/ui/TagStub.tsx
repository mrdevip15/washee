import type { OrderDto } from '../../../shared/api';
import { tagText } from '../../../shared/temp-code';
import { useT } from '../state/language';
import { mutedTag, stageColor } from './theme';
import { useStages } from './stages';

/** Pangkal tag klaim: nomor besar di atas warna tahapnya. */
export function TagStub({ order }: { order: Pick<OrderDto, 'id' | 'tagNo' | 'stage' | 'cancelledAt'> }) {
  const t = useT();
  const stages = useStages();
  return (
    <span className="tag-stub" style={{ background: order.cancelledAt ? mutedTag : stageColor[order.stage] }}>
      <span className="tag-hole" aria-hidden />
      <span className="tag-no">{tagText(order)}</span>
      {order.tagNo === null && <span className="tag-temp">{t.tag.temporary}</span>}
      <span className="tag-stage">{order.cancelledAt ? t.tag.cancelled : stages.names[order.stage]}</span>
    </span>
  );
}

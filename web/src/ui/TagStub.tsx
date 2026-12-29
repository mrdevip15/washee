import type { OrderDto } from '../../../shared/api';
import type { CardTime } from '../../../shared/card';
import { tagText } from '../../../shared/temp-code';
import { useT } from '../state/language';
import { useDisplay } from './display';

/** Sobekan kiri kartu: nomor tag, atau lama terlambat dan jamnya bila toko tidak memakai nomor tag. */
export function TagStub({ order, time }: { order: Pick<OrderDto, 'id' | 'tagNo' | 'stage' | 'cancelledAt'>; time: CardTime }) {
  const t = useT();
  const { tags } = useDisplay();
  const unsent = order.tagNo === null;
  const head = tags ? (unsent ? t.tag.headTemp : t.tag.head) : unsent ? t.tag.stub.unsent : time.head;
  const body = tags ? tagText(order) : unsent ? t.tag.stub.unsentBody : time.num;
  const tone = tags ? (time.tone === 'ready' || time.tone === 'done' ? time.tone : 'plain') : unsent ? 'plain' : time.tone;
  return (
    <span className={`tag-stub stub-${tone}`}>
      <span className="tag-head">{head}</span>
      <span className={body.length > 6 ? 'tag-no tag-no-long' : 'tag-no'}>{body}</span>
    </span>
  );
}

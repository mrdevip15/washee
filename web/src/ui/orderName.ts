import type { OrderDto } from '../../../shared/api';
import { tagText } from '../../../shared/temp-code';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { useDisplay } from './display';

/** Sebutan satu pesanan di judul dan kabar: "Tag 0141", atau nama pemiliknya bila toko tidak memakai nomor tag. */
export function useOrderName() {
  const { customer } = useSession();
  const { tags } = useDisplay();
  const t = useT();
  return (order: Pick<OrderDto, 'id' | 'tagNo'> & { customerId?: string }): string => (!tags && order.customerId && customer(order.customerId)?.name) || t.order.title(tagText(order));
}

import PhoneDisabledOutlined from '@mui/icons-material/PhoneDisabledOutlined';
import WhatsApp from '@mui/icons-material/WhatsApp';
import { contactKind, lastContact, readyText } from '../../../shared/nota';
import { waLink, waNumber } from '../../../shared/phone';
import { sharedTrackLink } from '../lib/links';
import type { OrderView } from '../offline/project';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { ClaimTag } from './ClaimTag';
import { IconAction } from './common';
import { useDisplay } from './display';

/** Kartu siap ambil dengan satu tombol bulat yang membuka chat WhatsApp berisi pesannya. Staf sendiri yang menekan kirim. */
export function ReadyTag({ order }: { order: OrderView }) {
  const { boot, branch, customer: find, contacted } = useSession();
  const { tags } = useDisplay();
  const t = useT();
  const customer = find(order.customerId);
  const number = customer && waNumber(customer.phone);
  const about = contactKind(order);
  const inside = 'round-soft';
  return (
    <ClaimTag
      order={order}
      action={
        customer && number ? (
          <IconAction
            label={lastContact(order) ? t.contact.remind : t.contact.ready}
            href={waLink(number, readyText({ order, customer, branch, shopName: boot.shop.name, demo: boot.shop.demo, lang: boot.shop.noteLang, track: sharedTrackLink(order.track), tags }, about))}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => contacted(order, about)}
          >
            <span className={inside}>
              <WhatsApp fontSize="small" />
            </span>
          </IconAction>
        ) : (
          <IconAction label={t.contact.fixNumber} href={`#/customers/${order.customerId}`}>
            <span className={inside}>
              <PhoneDisabledOutlined fontSize="small" />
            </span>
          </IconAction>
        )
      }
    />
  );
}

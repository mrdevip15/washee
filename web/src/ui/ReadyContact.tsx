import WhatsApp from '@mui/icons-material/WhatsApp';
import { Button, Stack, Typography } from '@mui/material';
import { calendarDays } from '../../../shared/days';
import { contactKind, lastContact, readyText } from '../../../shared/nota';
import { waLink, waNumber } from '../../../shared/phone';
import { sharedTrackLink } from '../lib/links';
import type { OrderView } from '../offline/project';
import { useSession } from '../state/app';
import { useT } from '../state/language';
import { ClaimTag } from './ClaimTag';
import { Tip } from './common';

/** Tag siap ambil dengan satu tombol yang membuka chat WhatsApp berisi pesannya. Staf sendiri yang menekan kirim. */
export function ReadyTag({ order }: { order: OrderView }) {
  const { boot, branch, customer: find, contacted, f, now } = useSession();
  const t = useT();
  const customer = find(order.customerId);
  const last = lastContact(order);
  const number = customer && waNumber(customer.phone);
  const about = contactKind(order);
  return (
    <Stack spacing={0.5}>
      <ClaimTag order={order} quiet />
      {customer && number ? (
        <Tip title={t.contact.tip}>
          <Button
            variant={last ? 'text' : 'outlined'}
            startIcon={<WhatsApp />}
            href={waLink(number, readyText({ order, customer, branch, shopName: boot.shop.name, demo: boot.shop.demo, lang: boot.shop.noteLang, track: sharedTrackLink(order.track) }, about))}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => contacted(order, about)}
          >
            {last ? t.contact.remind : t.contact.ready}
          </Button>
        </Tip>
      ) : (
        <Button variant="text" href={`#/customers/${order.customerId}`}>
          {t.contact.fixNumber}
        </Button>
      )}
      <Typography variant="caption" color="text.secondary" sx={{ textAlign: 'center' }}>
        {last ? t.contact.last(f.when(last.at, now)) : t.contact.never(calendarDays(new Date(order.stageAt), now, branch.timezone))}
      </Typography>
    </Stack>
  );
}

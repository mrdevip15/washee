/** Pesan WhatsApp untuk urusan di luar nota. Aplikasi hanya membuka chat-nya; staf sendiri yang menekan kirim. */
import type { BookingDto, BranchDto, TripDto } from './api';
import type { Lang } from './domain';
import { DICTIONARIES, formatters } from './i18n';

interface Shop {
  shopName: string;
  demo: boolean;
  lang: Lang;
  branch: BranchDto;
}

const write = ({ demo, lang }: Shop, ...parts: (string | false | null | undefined)[]) => [...(demo ? [`_${DICTIONARIES[lang].nota.demoMark}_`] : []), ...parts].filter(Boolean).join('\n\n');
const wordsOf = (shop: Shop) => ({ t: DICTIONARIES[shop.lang].message, f: formatters(shop.lang, shop.branch.timezone), name: `*${shop.shopName}*` });

/** Link lacak satu pesanan. */
export function trackText(shop: Shop, customer: string, tag: string | null, url: string): string {
  const { t, name } = wordsOf(shop);
  return write(shop, tag === null ? t.trackPlain(customer, name) : t.track(customer, tag, name), url);
}

/** Permintaan dari rumah: sudah diterima, atau ditolak beserta alasannya. */
export function bookingText(shop: Shop, booking: BookingDto, pickup: Pick<TripDto, 'day' | 'slot'> | undefined, url: string | null): string {
  const { t, f, name } = wordsOf(shop);
  if (booking.status === 'rejected' || booking.status === 'cancelled') return write(shop, t.bookingRefused(booking.name, name), booking.reason);
  if (booking.status === 'new') return write(shop, t.bookingAsk(booking.name, name));
  const when = pickup && f.schedule(pickup.day, pickup.slot, null);
  return write(shop, t.bookingAccepted(booking.name, name), booking.pickup ? when && t.bookingPickup(when, booking.address) : t.bookingDrop(shop.branch.address), url && t.follow(url));
}

export function tripText(shop: Shop, trip: Pick<TripDto, 'name' | 'kind' | 'day' | 'slot' | 'status'>, url: string | null): string {
  const { t, f, name } = wordsOf(shop);
  const when = f.schedule(trip.day, trip.slot, null);
  const body = trip.status === 'on_way' ? t.tripLeaving[trip.kind](trip.name, name) : when ? t.tripPlanned[trip.kind](trip.name, name, when) : t.tripAsk[trip.kind](trip.name, name);
  return write(shop, body, url && t.follow(url));
}

/** Link sekali pakai untuk membuat PIN aplikasi pelanggan. */
export function activationText(shop: Shop, customer: string, url: string, expiresAt: string): string {
  const { t, f, name } = wordsOf(shop);
  return write(shop, t.activation(customer, name), url, t.activationNote(f.dateTime(expiresAt)));
}

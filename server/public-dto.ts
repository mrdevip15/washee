/** Yang boleh dilihat pelanggan: tanpa nama staf, catatan dalam, foto, atau pelanggan lain. */
import type { PublicBookingDto, PublicOrderDto, PublicTripDto } from '../shared/api';
import { isOpenBooking, STAGES, type Stage } from '../shared/domain';
import type { Slot } from '../shared/slots';
import { bookingDto, orderDto, orderInclude, type BookingRow } from './dto';
import type { Prisma, Trip } from './generated/prisma/client';

const asc = 'asc' as const;
const tripsInOrder = { where: { status: { not: 'cancelled' as const } }, orderBy: [{ createdAt: asc }, { id: asc }] };
export const publicOrderInclude = { ...orderInclude, trips: tripsInOrder } satisfies Prisma.OrderInclude;
export const publicBookingInclude = { handledBy: { select: { name: true } }, trips: tripsInOrder } satisfies Prisma.BookingInclude;
export type PublicOrderRow = Prisma.OrderGetPayload<{ include: typeof publicOrderInclude }>;

const publicTripDto = (t: Trip): PublicTripDto => ({ id: t.id, kind: t.kind, status: t.status, address: t.address, day: t.day, slot: t.slot as Slot | null, fee: t.fee, statusAt: t.statusAt.toISOString() });

/** Kapan tiap tahap terakhir kali tercapai. Tahap yang dimundurkan staf menghapus tahap sesudahnya. */
function reachedOf(order: PublicOrderRow): Partial<Record<Stage, string>> {
  const reached: Partial<Record<Stage, string>> = { received: order.receivedAt.toISOString() };
  for (const event of order.events) {
    if (event.kind !== 'stage_changed') continue;
    const { to } = event.data as { to: Stage };
    for (const later of STAGES.slice(STAGES.indexOf(to))) delete reached[later];
    reached[to] = event.at.toISOString();
  }
  return reached;
}

export function publicOrderDto(order: PublicOrderRow): PublicOrderDto {
  const { id, tagNo, speed, stage, lines, contents, subtotal, covered, discount, fee, total, promoCode, cover, paid, refunded, receivedAt, dueAt, stageAt, cancelledAt } = orderDto(order);
  return {
    ...{ id, tagNo, speed, stage, lines, contents, subtotal, covered, discount, fee, total, promoCode, cover, paid, refunded, receivedAt, dueAt, stageAt, cancelledAt },
    reached: reachedOf(order),
    // Jemputan milik orang sebelumnya tidak ikut bila pesanannya dipindah ke pelanggan lain.
    trips: order.trips.filter((t) => t.customerId === order.customerId).map(publicTripDto),
  };
}

export interface Named {
  id: string;
  name: string;
  nameEn: string;
  unit: PublicBookingDto['items'][number]['unit'];
}

/** `byToken`: dibuka lewat link, jadi hanya permintaan dari formulir umum yang belum ditanggapi yang boleh dibatalkan. */
export function publicBookingDto(booking: BookingRow & { trips: Trip[] }, services: Named[], byToken = false): PublicBookingDto {
  const { id, status, speed, items, note, promoCode, pickup, delivery, address, day, slot, tripFee, reason, createdAt } = bookingDto(booking);
  return {
    ...{ id, status, speed, note, promoCode, pickup, delivery, address, day, slot, tripFee, reason, createdAt },
    items: items.flatMap(({ serviceId, qtyCenti }) => services.filter((s) => s.id === serviceId).map(({ name, nameEn, unit }) => ({ name, nameEn, unit, qtyCenti }))),
    canCancel: byToken ? booking.source === 'public' && status === 'new' : booking.source !== 'public' && isOpenBooking(status) && !booking.trips.some((t) => t.kind === 'pickup' && (t.status === 'on_way' || t.status === 'done')),
    trips: booking.trips.map(publicTripDto),
  };
}

/** Link lacak bisa diteruskan ke siapa saja, jadi alamat rumahnya tidak ikut. */
export const withoutAddress = <T extends { trips: PublicTripDto[] }>(dto: T): T => ({ ...dto, ...('address' in dto ? { address: '' } : {}), trips: dto.trips.map((t) => ({ ...t, address: '' })) });

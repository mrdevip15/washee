/** Bagian pelanggan dari data demo: saldo, paket, poin, promo, pesanan online, dan antar-jemput. */
import { randomUUID } from 'node:crypto';
import { discountOf } from '../shared/charge';
import { DEMO_CUSTOMER_PHONE } from '../shared/demo';
import { DEMO_CUSTOMER_PIN } from '../shared/demo-pins';
import { addDays, dayOf } from '../shared/days';
import { EMPTY_CONTENTS } from '../shared/domain';
import { isSlotOpen, SLOTS } from '../shared/slots';
import { phoneUsername } from '../server/access';
import { acceptBooking, askBooking, createStaffBooking } from '../server/bookings';
import type { Context } from '../server/context';
import type { Db } from '../server/db';
import { askMyBooking } from '../server/my';
import { changeStage, createOrder } from '../server/orders';
import { createPlan, createPromo } from '../server/promos';
import { hashPin, type PinConfig } from '../server/security/pin';
import { askDelivery, changeTripStatus, createDelivery } from '../server/trips';
import { buyPackage, topUp } from '../server/wallet';

const ZONE = 'Asia/Makassar';
const HOUR = 3_600_000;
export const DEMO_RULES = { pointsEvery: 10_000, pointValue: 200, redeemMin: 10, bookingOpen: true, bookingPublic: true, tripFee: 8_000 };

interface Demo {
  db: Db;
  now: Date;
  owner: string;
  cashier: string;
  courier: string;
  people: { id: string; name: string; phone: string }[];
  serviceId: (name: string) => string;
  /** Pelaku dan jamnya; jam lalu dihitung dari `now`. */
  at: (ms: number, accountId: string) => Context;
}

/** Sebelum pesanan contohnya dibuat, karena sebagian memakai promo. */
export async function seedOffers({ db, now, owner, serviceId }: Demo): Promise<void> {
  const day = (n: number) => addDays(dayOf(now, ZONE), n);
  const promo = { titleEn: '', maxDiscount: null, minSpend: 0, startsOn: day(-14), endsOn: null, quota: null, perCustomer: null, listed: true };
  await createPromo(db, owner, { ...promo, id: randomUUID(), code: 'HEMAT10', title: 'Hemat akhir bulan', titleEn: 'Month-end saver', kind: 'percent', value: 10, maxDiscount: 15_000, minSpend: 30_000, endsOn: day(20), quota: 100 });
  await createPromo(db, owner, { ...promo, id: randomUUID(), code: 'KENALAN', title: 'Pelanggan baru', titleEn: 'New customers', kind: 'amount', value: 5_000, perCustomer: 1, listed: false });
  await createPromo(db, owner, { ...promo, id: randomUUID(), code: 'LIBURAN', title: 'Promo liburan', titleEn: 'Holiday promo', kind: 'percent', value: 15, startsOn: day(-60), endsOn: day(-30) });
  const plan = { serviceId: serviceId('Cuci setrika'), validDays: 60 };
  await createPlan(db, owner, { ...plan, id: randomUUID(), name: 'Paket 20 kg', nameEn: '20 kg package', qtyCenti: 2000, price: 144_000 });
  await createPlan(db, owner, { ...plan, id: randomUUID(), name: 'Paket 50 kg', nameEn: '50 kg package', qtyCenti: 5000, price: 340_000, validDays: null });
}

export async function seedOnline(demo: Demo, config: PinConfig): Promise<void> {
  const { db, now, owner, cashier, courier, people, serviceId, at } = demo;
  const [melati, bima, , kenanga, , tiara, , damar] = people;
  const ago = (hours: number, who: string) => at(now.getTime() - hours * HOUR, who);
  /** Jam antar-jemput berikutnya yang masih terbuka; 0 = yang paling dekat. */
  const today = dayOf(now, ZONE);
  const open = [0, 1, 2].flatMap((n) => SLOTS.map((slot) => ({ day: addDays(today, n), slot }))).filter(({ day, slot }) => isSlotOpen(day, slot, now, ZONE));
  const home = 'Jl. Contoh No. 27, pagar hijau, sebelah warung';
  // Contoh di sekitar pusat Makassar, bukan rumah sungguhan. Dipasang sebelum pesanan supaya kurir demo punya arah.
  await db.customer.update({ where: { id: melati.id }, data: { address: home, lat: -5.147665, lng: 119.432732 } });
  const work = { speed: 'regular' as const, note: '', promoCode: null, pickup: true, delivery: true, address: home, ...open[4] };

  await db.account.create({
    data: { id: randomUUID(), username: phoneUsername(DEMO_CUSTOMER_PHONE)!, name: melati.name, role: 'CUSTOMER', customerId: melati.id, pinHash: await hashPin(DEMO_CUSTOMER_PIN, config) },
  });

  await topUp(ago(70, cashier), melati.id, { id: randomUUID(), method: 'transfer', amount: 100_000, note: '' });
  const plan = await db.packagePlan.findFirstOrThrow({ where: { name: 'Paket 20 kg' } });
  await buyPackage(ago(69, cashier), melati.id, { id: randomUUID(), planId: plan.id, method: 'qris', expectedPrice: plan.price });

  // Dipesan dari rumah, dijemput Yoga, ditimbang memakai paket dan promo, dan dibayar dari saldo.
  const asked = randomUUID();
  await askMyBooking(ago(30, cashier), melati.id, { ...work, id: asked, items: [{ serviceId: serviceId('Cuci setrika'), qtyCenti: null }, { serviceId: serviceId('Bed cover'), qtyCenti: 100 }], promoCode: 'HEMAT10', note: 'Tolong lipat rapi', ...open[0] });
  await acceptBooking(ago(29, cashier), asked, { customer: { id: melati.id }, ...open[0], fee: DEMO_RULES.tripFee, courierId: courier });
  const pickup = await db.trip.findFirstOrThrow({ where: { bookingId: asked, kind: 'pickup' } });
  await changeTripStatus(ago(26, courier), pickup.id, { eventId: randomUUID(), from: 'planned', to: 'on_way', note: '' });
  await changeTripStatus(ago(25.5, courier), pickup.id, { eventId: randomUUID(), from: 'on_way', to: 'done', note: '' });
  const kilo = { serviceId: serviceId('Cuci setrika'), qtyCenti: 600 };
  const spread = await db.service.findFirstOrThrow({ where: { name: 'Bed cover' } });
  const washed = randomUUID();
  await createOrder(ago(25, cashier), {
    id: washed,
    bookingId: asked,
    customer: { id: melati.id },
    speed: 'regular',
    lines: [kilo, { serviceId: spread.id, qtyCenti: 100 }],
    cover: [kilo],
    contents: { ...EMPTY_CONTENTS, tops: 14, bottoms: 6, underwear: 9 },
    note: 'Tolong lipat rapi',
    promoCode: 'HEMAT10',
    expectedTotal: spread.priceRegular - discountOf(spread.priceRegular, { kind: 'percent', value: 10, maxDiscount: 15_000 }),
    payment: { id: randomUUID(), method: 'balance', amount: null },
  });
  await changeStage(ago(22, courier), washed, { eventId: randomUUID(), from: 'received', to: 'washing' });
  await changeStage(ago(20, courier), washed, { eventId: randomUUID(), from: 'washing', to: 'drying' });

  // Satu permintaan baru lewat akun, satu lewat formulir umum, dan satu lewat telepon yang sudah dijadwalkan.
  await askMyBooking(ago(0.6, cashier), melati.id, { ...work, id: randomUUID(), items: [{ serviceId: serviceId('Selimut'), qtyCenti: 200 }] });
  await askBooking(ago(0.4, ''), { customerId: null, name: 'Bu Intan (contoh)', phone: '0800-0000-0011' }, { ...work, id: randomUUID(), items: [{ serviceId: serviceId('Cuci setrika'), qtyCenti: 400 }], delivery: false, address: 'Jl. Contoh No. 8, lantai 2', ...open[1] });
  await createStaffBooking(ago(3, cashier), { ...work, id: randomUUID(), customer: { id: damar.id }, items: [{ serviceId: serviceId('Karpet'), qtyCenti: null }], address: 'Jl. Contoh No. 14', note: 'Telepon dulu sebelum datang', ...open[0], fee: DEMO_RULES.tripFee, courierId: courier });

  // Antaran: yang siap diantar Yoga, yang baru diminta pelanggan, dan yang gagal karena rumahnya kosong.
  const running = (customerId: string, stage: 'ready' | 'washing') => db.order.findFirstOrThrow({ where: { customerId, stage, cancelledAt: null }, orderBy: { receivedAt: 'desc' } });
  const trip = { fee: DEMO_RULES.tripFee, note: '', courierId: courier };
  await createDelivery(ago(2, cashier), { ...trip, id: randomUUID(), orderId: (await running(kenanga.id, 'ready')).id, address: 'Jl. Contoh No. 31', ...open[0] });
  await askDelivery(ago(1, cashier), bima.id, (await running(bima.id, 'washing')).id, { id: randomUUID(), address: 'Jl. Contoh No. 5', ...open[2] });
  const missed = randomUUID();
  await createDelivery(ago(5, owner), { ...trip, id: missed, orderId: (await running(tiara.id, 'ready')).id, address: 'Jl. Contoh No. 40', ...open[0] });
  await changeTripStatus(ago(4, courier), missed, { eventId: randomUUID(), from: 'planned', to: 'on_way', note: '' });
  await changeTripStatus(ago(3.5, courier), missed, { eventId: randomUUID(), from: 'on_way', to: 'failed', note: 'Rumahnya kosong' });
}

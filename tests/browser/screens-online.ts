/** Layar toko dan kurir Milestone 3 di 360 px dan desktop, dua bahasa: pesanan online, antar-jemput, saldo, dan promo. SHOTS=folder menyimpan gambarnya. */
import assert from 'node:assert/strict';
import { DEMO_CUSTOMER_PHONE } from '../../shared/demo';
import type { Lang } from '../../shared/domain';
import { formatters } from '../../shared/i18n';
import { press, visit, type Shot } from './gallery';
import { DESKTOP, finish, PHONE, startSite, type Device } from './site';

const site = await startSite(5418);
const { db } = site;
const booking = (where: object) => db.booking.findFirstOrThrow({ where });
const fresh = await booking({ status: 'new', source: 'account' });
const open = await booking({ status: 'new', source: 'public' });
const accepted = await booking({ status: 'accepted' });
const melati = await db.customer.findFirstOrThrow({ where: { phone: DEMO_CUSTOMER_PHONE } });
const washed = await db.order.findFirstOrThrow({ where: { customerId: melati.id, promoCode: { not: null } } });
const ready = await db.order.findFirstOrThrow({ where: { stage: 'ready', customer: { name: 'Pak Bima (contoh)' } } });

/** Membuka baris yang isinya lembar sendiri, lalu tombol di dalamnya. */
const inside = (row: (d: Device) => string, name: (d: Device) => string) => async (d: Device) => {
  await press(row)(d);
  await d.page.getByRole('dialog').getByRole('button', { name: name(d) }).first().click();
  await d.page.mouse.move(0, 0);
  await d.page.waitForTimeout(300);
};
const inWallet = (name: (d: Device) => string) => inside((d) => d.t.wallet.more, name);

/** Aksi yang tidak bisa ditarik kembali: isian dulu, lalu pertanyaan yang fokus awalnya di Batal dan bisa ditutup dengan Esc atau klik latar. */
const asksAgain = (open: (d: Device) => string, action: (d: Device) => string | RegExp): Pick<Shot, 'act' | 'after'> => {
  const ask = async (d: Device) => {
    await d.page.getByRole('dialog').last().getByRole('button', { name: action(d) }).click();
    await d.page.waitForFunction(() => document.querySelectorAll('[role=dialog]').length === 2);
    await d.page.waitForTimeout(250);
    assert.equal(await d.page.evaluate(() => document.activeElement?.textContent), d.t.common.cancel, 'fokus awal di Batal');
  };
  const closed = (d: Device) => d.page.waitForFunction(() => document.querySelectorAll('[role=dialog]').length === 1);
  return {
    act: async (d) => (await inWallet(open)(d), await ask(d)),
    after: async (d) => {
      await d.page.keyboard.press('Escape');
      await closed(d);
      await ask(d);
      await d.page.mouse.click(4, 4);
      await closed(d);
    },
  };
};

const shared: Shot[] = [
  { name: 'online-permintaan', route: '/bookings' },
  { name: 'online-permintaan-akun', route: `/bookings/${fresh.id}` },
  { name: 'online-permintaan-umum', route: `/bookings/${open.id}` },
  { name: 'online-permintaan-diterima', route: `/bookings/${accepted.id}` },
  { name: 'online-terima', route: `/bookings/${open.id}`, act: press((d) => d.t.booking.accept) },
  { name: 'online-tolak', route: `/bookings/${fresh.id}`, act: press((d) => d.t.booking.refuse) },
  { name: 'online-catat', route: '/bookings/new' },
  { name: 'online-timbang', route: `/new/booking/${accepted.id}` },
  { name: 'kurir', route: '/trips' },
  { name: 'kurir-setujui', route: '/trips', act: async (d) => (await d.page.getByRole('button', { name: d.t.trip.everyone, exact: true }).click(), await press((x) => x.t.trip.approve)(d)) },
  { name: 'pesanan-antar-promo', route: `/order/${washed.id}` },
  { name: 'antaran-baru', route: `/order/${ready.id}`, act: press((d) => d.t.order.deliver) },
  { name: 'pelanggan-saldo', route: `/customers/${melati.id}` },
  { name: 'pelanggan-saldo-paket', route: `/customers/${melati.id}`, act: press((d) => d.t.wallet.more) },
  { name: 'saldo-isi', route: `/customers/${melati.id}`, act: press((d) => d.t.wallet.topUp) },
  { name: 'paket-jual', route: `/customers/${melati.id}`, act: inWallet((d) => d.t.wallet.buy) },
  { name: 'poin-tukar', route: `/customers/${melati.id}`, act: inWallet((d) => d.t.wallet.redeem) },
  { name: 'saldo-tarik', route: `/customers/${melati.id}`, ...asksAgain((d) => d.t.wallet.withdraw, (d) => d.t.wallet.withdrawAction(formatters(d.lang, 'Asia/Makassar').money(melati.balance))) },
  { name: 'paket-tutup', route: `/customers/${melati.id}`, ...asksAgain((d) => d.t.wallet.close, (d) => d.t.wallet.close) },
  { name: 'akun-link', route: `/customers/${ready.customerId}`, act: inside((d) => d.t.access.title, (d) => d.t.access.make) },
];
const ownerOnly: Shot[] = [
  { name: 'atur-promo', route: '/settings/deals' },
  { name: 'atur-promo-baru', route: '/settings/deals', act: inside((d) => d.t.common.add, (d) => d.t.promo.title) },
  { name: 'atur-paket-baru', route: '/settings/deals', act: inside((d) => d.t.common.add, (d) => d.t.plan.title) },
  { name: 'atur-aturan', route: '/settings/rules' },
];

const make = (lang: Lang, phone: boolean) => site.device({ lang, viewport: phone ? PHONE : DESKTOP });
const devices = await Promise.all([make('id', true), make('en', true), make('id', false), make('en', false)]);
await Promise.all([
  visit(devices[0], 'sari', [...shared, ...ownerOnly], '360-id-owner', true),
  visit(devices[1], 'yoga', shared, '360-en-kurir', true),
  visit(devices[2], 'yoga', shared, 'desktop-id-kurir', false),
  visit(devices[3], 'sari', [...shared, ...ownerOnly], 'desktop-en-owner', false),
]);

const after = await db.customer.findFirstOrThrow({ where: { id: melati.id } });
assert.deepEqual([after.balance, after.points], [melati.balance, melati.points], 'saldo tidak berubah selama hanya ditanya');

await site.close();
finish('layar online', site, ...devices);

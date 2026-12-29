/** Seluruh aplikasi pelanggan di 360 px dan desktop, dua bahasa, dengan dan tanpa akun. SHOTS=folder menyimpan gambarnya. */
import assert from 'node:assert/strict';
import type { Lang } from '../../shared/domain';
import { DEMO_CUSTOMER_PHONE } from '../../shared/demo';
import { audit, press, walk, type Shot } from './gallery';
import { DESKTOP, finish, PHONE, startSite, step } from './site';

const site = await startSite(5419);
const { db } = site;
const open = await db.booking.findFirstOrThrow({ where: { status: 'new', source: 'public' } });
const melati = await db.customer.findFirstOrThrow({ where: { phone: DEMO_CUSTOMER_PHONE } });
const washed = await db.order.findFirstOrThrow({ where: { customerId: melati.id, promoCode: { not: null } } });
const owed = await db.order.findFirstOrThrow({ where: { customerId: melati.id, stage: 'ironing' } });
const ready = await db.order.findFirstOrThrow({ where: { stage: 'ready', customer: { name: 'Pak Bima (contoh)' } } });

/** Yang sudah masuk. */
const mine: Shot[] = [
  { name: 'beranda', route: '/' },
  { name: 'batalkan-permintaan', route: '/', act: press((d) => d.t.my.cancelRequest) },
  { name: 'pesanan', route: `/order/${washed.id}` },
  { name: 'pesanan-bayar', route: `/order/${owed.id}`, act: press((d) => d.t.my.payBalance(d.lang === 'id' ? 'Rp36.000' : 'Rp36,000')) },
  { name: 'minta-antar', route: `/order/${owed.id}`, act: press((d) => d.t.my.askDelivery) },
  {
    name: 'pesan',
    route: '/book/HEMAT10',
    act: async (d) => (await d.page.getByRole('checkbox', { name: d.lang === 'id' ? /^Bed cover/ : /^Bed cover|^Duvet/ }).check(), await d.page.getByLabel(d.t.schedule.day).waitFor()),
    after: async (d) => (await d.go('/'), await d.page.getByRole('button', { name: d.t.leave.confirm }).click()),
  },
  { name: 'saldo', route: '/wallet' },
  { name: 'saldo-tukar', route: '/wallet', act: press((d) => d.t.wallet.redeem) },
  { name: 'akun', route: '/account' },
  { name: 'akun-pin', route: '/account', act: press((d) => d.t.settings.changePin) },
];
/** Yang bisa dibuka siapa saja tanpa akun. */
const guest: Shot[] = [
  { name: 'depan', route: '/' },
  { name: 'masuk', route: '/login' },
  { name: 'pesan-umum', route: '/book' },
  { name: 'lacak-pesanan', route: `/t/${washed.trackToken}` },
  { name: 'lacak-permintaan', route: `/t/${open.trackToken}` },
  { name: 'link-mati', route: '/t/abcdefghijklmnopqrstuvwxyz' },
  { name: 'aktivasi-mati', route: '/a/abcdefghijklmnopqrstuvwxyz' },
];

const views: { lang: Lang; phone: boolean }[] = [{ lang: 'id', phone: true }, { lang: 'en', phone: true }, { lang: 'id', phone: false }, { lang: 'en', phone: false }];
const [staff, ...devices] = await Promise.all([site.device(), ...views.map(({ lang, phone }) => site.device({ lang, viewport: phone ? PHONE : DESKTOP }))]);
const prefixes = views.map(({ lang, phone }) => `${phone ? '360' : 'desktop'}-${lang}-pelanggan`);
await Promise.all([
  staff.open().then(() => staff.signIn('sari')),
  ...devices.map(async (device, i) => {
    await device.open('/', '/c/');
    await device.page.reload();
    await walk(device, guest, prefixes[i], views[i].phone);
    await device.signInCustomer();
    await walk(device, mine, prefixes[i], views[i].phone);
  }),
]);

await step('halaman aktivasi yang masih berlaku, di keempat tampilan', async () => {
  await staff.go(`/customers/${ready.customerId}`);
  await press((d) => d.t.access.title)(staff);
  await staff.page.getByRole('dialog').getByRole('button', { name: staff.t.access.make }).click();
  const url = (await staff.page.getByRole('dialog').getByText(/#\/a\//).innerText()).trim();
  for (const [i, device] of devices.entries()) {
    await device.page.goto(url);
    await device.page.getByRole('heading', { level: 1, name: /Pak Bima/ }).waitFor();
    const found = await audit(device, views[i].phone);
    await device.shoot(`${prefixes[i]}-aktivasi`);
    assert.deepEqual(found, []);
  }
});

await site.close();
finish('layar pelanggan', site, staff, ...devices);

/**
 * Satu cucian dari sudut pelanggan, staf, dan kurir di tiga HP: link aktivasi, pesan dari rumah, dijemput, ditimbang,
 * dibayar dari saldo, diantar, dan dilacak tanpa akun. Lalu pesanan dari orang yang belum punya akun.
 */
import assert from 'node:assert/strict';
import { arrived, finish, startSite, step, type Device } from './site';

const site = await startSite(5417);
const { db } = site;
const [phone, staff, courier, stranger] = await Promise.all([site.device(), site.device(), site.device(), site.device()]);
const { t } = phone;
const PIN = '580274';
const press = (d: Device, name: string | RegExp) => d.page.getByRole('button', { name }).first().click();
const confirm = (d: Device, name: string | RegExp) => d.page.getByRole('dialog').getByRole('button', { name }).click();
const closed = (d: Device) => d.page.getByRole('dialog').waitFor({ state: 'hidden' });
/** Mengambil keadaan terbaru sekarang, tanpa menunggu putaran berikutnya. */
const refresh = (d: Device) => d.page.evaluate(() => window.dispatchEvent(new Event('online')));
await staff.open();
await courier.open();
await Promise.all([staff.signIn('dedi'), courier.signIn('yoga')]);

const tiara = await db.customer.findFirstOrThrow({ where: { name: 'Mbak Tiara (contoh)' } });
let link = '';
await step('kasir membuat link aktivasi; chat yang dibuka menuju nomor yang tercatat dan membawa linknya', async () => {
  await staff.go(`/customers/${tiara.id}`);
  await press(staff, t.access.title);
  await confirm(staff, t.access.make);
  const dialog = staff.page.getByRole('dialog');
  link = (await dialog.getByText(/#\/a\//).innerText()).trim();
  const chat = new URL((await dialog.getByRole('link', { name: t.access.send }).getAttribute('href'))!);
  assert.equal(chat.origin + chat.pathname, 'https://wa.me/6280000000006');
  assert.ok(chat.searchParams.get('text')!.includes(link));
  await staff.page.keyboard.press('Escape');
  await closed(staff);
});

await step('pelanggan membuat PIN dari link itu dan langsung masuk; PIN mudah ditolak', async () => {
  await phone.open('/', '/c/');
  await phone.page.goto(link);
  const [first, second] = [phone.page.getByLabel(t.staff.pin, { exact: true }), phone.page.getByLabel(t.staff.pinAgain)];
  await first.fill('123456');
  await second.fill('123456');
  await press(phone, t.my.activateSave);
  await phone.page.getByText(t.staff.pinWeak).waitFor();
  await first.fill(PIN);
  await second.fill(PIN);
  await press(phone, t.my.activateSave);
  await phone.page.getByRole('navigation').waitFor();
  assert.equal(new URL(phone.page.url()).hash, '#/');
});

await step('link yang sama tidak bisa dipakai lagi di HP lain', async () => {
  await stranger.open('/', '/c/');
  await stranger.page.goto(link);
  await stranger.page.getByRole('heading', { name: t.my.linkGone }).waitFor();
});

await step('isi saldo di kasir langsung terlihat di HP pelanggan', async () => {
  await press(staff, t.wallet.topUp);
  await confirm(staff, 'Rp100.000');
  await press(staff, t.wallet.topUpAction);
  await closed(staff);
  await refresh(phone);
  await phone.page.getByText('Rp100.000').first().waitFor();
});

await step('pelanggan memesan dari rumah dengan jemput, antar, dan kode promo', async () => {
  await phone.page.getByRole('link', { name: /HEMAT10/ }).click();
  const { page } = phone;
  await page.getByRole('checkbox', { name: /^Cuci setrika/ }).check();
  await page.getByLabel(t.booking.address).fill('Jl. Contoh No. 40, rumah biru');
  await page.getByRole('button', { name: t.common.tomorrow }).click();
  await page.getByRole('button', { name: '14.00-17.00' }).click();
  assert.equal(await page.getByLabel(t.my.promoCode).inputValue(), 'HEMAT10');
  await press(phone, t.my.bookSend);
  await page.getByRole('heading', { level: 1, name: t.my.bookSent }).waitFor();
  await phone.shoot('pelanggan-permintaan-terkirim');
  await press(phone, t.my.bookStatus);
  await page.getByText(t.my.requestStatuses.new).waitFor();
});
const booking = await db.booking.findFirstOrThrow({ where: { customerId: tiara.id } });

await step('staf menerima permintaannya dan menunjuk Yoga', async () => {
  await refresh(staff);
  await staff.go('/bookings');
  await staff.page.getByRole('link', { name: /^Mbak Tiara/ }).click();
  await press(staff, t.booking.accept);
  await confirm(staff, /^Yoga/);
  await confirm(staff, /^Jadwalkan /);
  await closed(staff);
  await refresh(phone);
  await phone.page.getByText(t.my.requestStatuses.accepted).waitFor();
});

const card = (kind: 'pickup' | 'delivery') => courier.page.getByRole('article').filter({ hasText: tiara.name }).filter({ hasText: t.trip.kinds[kind] });
await step('Yoga hanya melihat tugasnya sendiri, lalu menjemput cucian', async () => {
  await refresh(courier);
  await courier.go('/trips');
  await press(courier, t.trip.mine);
  const ride = card('pickup');
  await ride.getByRole('button', { name: t.trip.go.on_way.pickup }).click();
  // Berangkat membuka halaman tugasnya sendiri; di sana ia menandai cuciannya sudah dibawa.
  await courier.page.waitForURL(/#\/trips\/./);
  await courier.page.getByRole('button', { name: t.trip.go.done.pickup }).waitFor();
  await courier.shoot('kurir-di-jalan');
  await press(courier, t.trip.go.done.pickup);
  await courier.page.getByRole('button', { name: t.booking.weigh }).waitFor();
  // Tombol timbang juga muncul saat masih offline. Tunggu sampai di server sebelum melanjutkan.
  await arrived(async () => (await db.trip.findFirstOrThrow({ where: { bookingId: booking.id, kind: 'pickup' } })).status === 'done');
});

await step('cuciannya ditimbang: promo dan ongkos dua arah ikut ditagih', async () => {
  await refresh(staff);
  await staff.go(`/new/booking/${booking.id}`);
  // Angkanya baru tampil setelah layanannya dipilih dengan tombol plus.
  await press(staff, t.orderForm.more('Cuci setrika'));
  await staff.page.getByLabel(t.orderForm.amountOf('Cuci setrika')).fill('5');
  await staff.saveOrder();
  const order = await db.order.findFirstOrThrow({ where: { customerId: tiara.id, promoCode: 'HEMAT10' } });
  // 5 kg x 8.000 = 40.000, potongan 10% = 4.000, ongkos 2 x 8.000.
  assert.deepEqual([order.discount, order.fee, order.total], [4_000, 16_000, 52_000]);
});
const order = await db.order.findFirstOrThrow({ where: { customerId: tiara.id, promoCode: 'HEMAT10' } });
const track = `/t/${order.trackToken}`;

await step('pelanggan membayar dari saldonya; saldo berkurang sekali dan pesanannya lunas', async () => {
  await refresh(phone);
  await phone.go(`/order/${order.id}`);
  await press(phone, t.my.payBalance('Rp52.000'));
  await phone.page.getByText(t.my.payBody('Rp48.000')).waitFor();
  await confirm(phone, t.my.payBalance('Rp52.000'));
  await closed(phone);
  await phone.page.getByText(t.my.paid('Rp52.000')).waitFor();
  assert.equal(await phone.page.getByRole('button', { name: /dari saldo$/ }).count(), 0);
  assert.equal((await db.customer.findUniqueOrThrow({ where: { id: tiara.id } })).balance, 48_000);
  assert.equal(await db.payment.count({ where: { orderId: order.id } }), 1);
});

await step('link lacak terbuka tanpa akun, tanpa alamat, nomor HP, maupun tombol bayar', async () => {
  await stranger.go(track);
  await stranger.page.getByText(t.my.stages.received).waitFor();
  const text = await stranger.page.locator('main').innerText();
  assert.ok(text.includes('HEMAT10') && text.includes('Rp52.000'));
  for (const secret of ['rumah biru', tiara.phone, 'Yoga', 'Dedi']) assert.ok(!text.includes(secret), secret);
  assert.equal(await stranger.page.getByRole('button', { name: /saldo|antar/i }).count(), 0);
  const asked = await stranger.page.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name));
  assert.ok(asked.every((url) => !url.includes(order.trackToken!)), 'kuncinya tidak pernah masuk ke alamat permintaan');
});

await step('siap, diantar Yoga, dan pesanannya selesai di semua layar; poinnya masuk', async () => {
  for (const stage of ['washing', 'drying', 'ironing', 'ready'] as const) {
    await staff.mark(stage);
    await arrived(async () => (await db.order.findUniqueOrThrow({ where: { id: order.id } })).stage === stage);
  }
  await refresh(staff);
  await staff.go('/trips');
  const waiting = staff.page.getByRole('article').filter({ hasText: tiara.name }).filter({ hasText: 'rumah biru' }).filter({ hasText: t.trip.kinds.delivery });
  await waiting.getByRole('link', { name: new RegExp(`^${t.trip.kinds.delivery}`) }).click();
  await press(staff, t.trip.plan);
  await confirm(staff, /^Yoga/);
  await confirm(staff, t.trip.save);
  await closed(staff);
  await refresh(courier);
  await courier.go('/trips');
  const ride = card('delivery').filter({ hasText: 'rumah biru' });
  await ride.getByRole('button', { name: t.trip.go.on_way.delivery }).click();
  // Perpindahan lewat antrean HP kurir; halaman lacak baru bisa memuatnya setelah sampai di server.
  await arrived(async () => (await db.trip.count({ where: { orderId: order.id, kind: 'delivery', status: 'on_way' } })) === 1);
  await refresh(stranger);
  await stranger.page.getByRole('heading', { name: t.my.tripStatuses.on_way }).or(stranger.page.getByText(t.my.tripStatuses.on_way)).first().waitFor();
  await press(courier, t.trip.go.done.delivery);
  await arrived(async () => (await db.order.findUniqueOrThrow({ where: { id: order.id } })).stage === 'picked_up');
  await refresh(phone);
  await phone.page.getByText(t.my.delivered).first().waitFor();
  assert.equal((await db.walletEntry.findFirstOrThrow({ where: { orderId: order.id, kind: 'points' } })).points, 5);
});

await step('link lacak yang dimatikan staf langsung mati', async () => {
  await staff.go(`/order/${order.id}`);
  await press(staff, t.track.title);
  await confirm(staff, t.track.stop);
  await staff.page.getByRole('dialog').last().getByRole('button', { name: t.track.stop }).click();
  await staff.page.getByText(t.track.stopped).waitFor();
  await refresh(stranger);
  await stranger.page.getByRole('heading', { name: t.my.linkGone }).waitFor();
});

await step('tanpa akun: pesan lewat formulir umum, dapat halaman lacak, lalu membatalkannya', async () => {
  await stranger.go('/');
  const { page } = stranger;
  await press(stranger, t.my.bookNow);
  await page.getByLabel(t.orderForm.name, { exact: true }).fill('Bu Wulan (contoh)');
  await page.getByLabel(t.my.phone).fill('0800-0000-0021');
  await page.getByRole('checkbox', { name: /^Cuci lipat/ }).check();
  await press(stranger, t.my.bookSend);
  await page.getByText(t.booking.errAddress).first().waitFor();
  await page.getByRole('switch', { name: t.booking.wantPickup }).or(page.getByLabel(t.booking.wantPickup)).first().click();
  await page.getByRole('switch', { name: t.booking.wantDelivery }).or(page.getByLabel(t.booking.wantDelivery)).first().click();
  await press(stranger, t.my.bookSend);
  await press(stranger, t.my.bookStatus);
  await page.waitForURL(/#\/t\//);
  await page.getByText(t.my.requestStatuses.new).waitFor();
  await press(stranger, t.my.cancelRequest);
  await confirm(stranger, t.my.cancelRequest);
  await page.getByText(t.my.requestStatuses.cancelled, { exact: true }).waitFor();
  assert.equal((await db.booking.findFirstOrThrow({ where: { name: 'Bu Wulan (contoh)' } })).status, 'cancelled');
});

await step('akun yang ditutup staf langsung keluar, dan PIN-nya tidak berlaku lagi', async () => {
  await staff.go(`/customers/${tiara.id}`);
  await press(staff, t.access.title);
  await confirm(staff, t.access.close);
  await staff.page.getByRole('dialog').last().getByRole('button', { name: t.access.close }).click();
  await staff.page.getByText(t.access.closed).waitFor();
  await refresh(phone);
  await phone.page.getByText(t.login.sessionEnded).waitFor();
  await phone.page.getByLabel(t.staff.pin, { exact: true }).fill(PIN);
  await press(phone, t.my.signInTitle);
  await phone.page.getByText(t.my.signInFailed).waitFor();
});

await step('pelanggan demo masuk, keluar, dan halamannya tidak bisa membuka data toko', async () => {
  await phone.signInCustomer();
  const branch = await db.branch.findFirstOrThrow();
  const replies = await phone.page.evaluate((id) => Promise.all([`/api/me`, `/api/branches/${id}/changes`, `/api/branches/${id}/customers`, `/api/settings/promos`].map((url) => fetch(url).then((r) => r.status))), branch.id);
  assert.deepEqual(replies, [401, 401, 401, 401]);
  await phone.go('/account');
  await press(phone, t.settings.logout);
  await confirm(phone, t.settings.logout);
  await phone.page.getByRole('heading', { name: 'Laundry Contoh' }).waitFor();
  await phone.page.reload();
  await phone.page.getByRole('button', { name: t.my.signIn }).waitFor();
});

await site.close();
finish('pelanggan', site, phone, staff, courier, stranger);

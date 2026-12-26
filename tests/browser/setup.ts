/**
 * Hari pertama di HP lewat alamat WiFi (http biasa): database kosong, setup enam langkah, tur, lalu satu pesanan dari
 * terima sampai diambil. Di alamat ini browser tidak menyediakan pemasangan maupun membuka aplikasi tanpa server.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { issueSetupCode } from '../../server/setup-code';
import { arrived, finish, LAN_HOST, startSite, step, type Device } from './site';

const site = await startSite(5416, { seed: false, host: LAN_HOST });
const { db } = site;
const code = (await issueSetupCode(db))!;
const hp = await site.device();
const page = await hp.open();
const { t } = hp;
await page.reload();
const guests: Device[] = [];
const next = () => page.getByRole('button', { name: t.common.next, exact: true }).click();
const heading = (name: string) => page.getByRole('heading', { level: 1, name }).waitFor();

await step('alamat ini memang tidak aman menurut browser: tanpa service worker, tetapi antar tab tetap bisa saling menyapa', async () => {
  assert.deepEqual(await page.evaluate(() => [isSecureContext, 'serviceWorker' in navigator, 'storage' in navigator, 'BroadcastChannel' in window]), [false, false, false, true]);
});

await step('aplikasi pelanggan sebelum tokonya disiapkan mengatakan sebabnya', async () => {
  const guest = await site.device();
  await guest.open('/', '/c/');
  await guest.page.getByRole('heading', { level: 1, name: guest.t.my.notReady }).waitFor();
  guests.push(guest);
});

await step('setup: kode salah ditolak, kode benar lanjut, isian kosong ditahan', async () => {
  await page.getByRole('button', { name: t.welcome.start }).click();
  await heading(t.setup.codeTitle);
  await page.getByLabel(t.setup.codeLabel).fill('AAAA-BBBB');
  await next();
  await page.getByText(t.errors.SETUP_CODE_WRONG).waitFor();
  await page.getByLabel(t.setup.codeLabel).fill(code);
  await next();
  await heading(t.setup.profileTitle);
  await next();
  await page.getByText(t.profile.required).first().waitFor();
  await page.getByLabel(t.profile.shopName).fill('Laundry Uji');
  await page.getByLabel(t.profile.address).fill('Jl. Uji No. 2');
  await page.getByLabel(t.profile.phone).fill('0800-0000-0099');
  await next();
});

await step('setup: layanan, Owner, satu staf, lalu toko dibuka', async () => {
  await heading(t.setup.servicesTitle);
  const first = page.getByRole('checkbox').first();
  if (!(await first.isChecked())) await first.check();
  await next();
  await heading(t.setup.ownerTitle);
  await page.getByLabel(t.staff.name, { exact: true }).fill('Rini');
  await page.getByLabel(t.staff.pin, { exact: true }).fill('123456');
  await page.getByLabel(t.staff.pinAgain, { exact: true }).fill('123456');
  await next();
  await page.getByText(t.staff.pinWeak).waitFor();
  await page.getByLabel(t.staff.pin, { exact: true }).fill('582913');
  await page.getByLabel(t.staff.pinAgain, { exact: true }).fill('582913');
  await next();
  await heading(t.setup.staffTitle);
  await page.getByRole('button', { name: t.staff.addTitle }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(t.staff.name, { exact: true }).fill('Tono');
  await dialog.getByLabel(t.staff.pin, { exact: true }).fill('407162');
  await dialog.getByLabel(t.staff.pinAgain, { exact: true }).fill('407162');
  await dialog.getByRole('button', { name: t.common.save, exact: true }).click();
  await dialog.waitFor({ state: 'detached' });
  await next();
  await heading(t.setup.reviewTitle);
  await page.getByRole('button', { name: t.setup.finish }).click();
  for (const title of [t.tour.tagTitle, t.tour.boardTitle, t.tour.todayTitle, t.tour.noteTitle, t.tour.offlineTitle]) {
    await page.getByRole('heading', { name: title }).waitFor();
    if (title === t.tour.offlineTitle) await hp.shoot('tur-tanpa-sambungan');
    await next();
  }
  await page.getByRole('heading', { name: t.tour.ownerTitle }).waitFor();
  await page.getByRole('button', { name: t.tour.done }).click();
  await heading(t.today.title);
  assert.deepEqual((await db.account.findMany({ orderBy: { role: 'asc' }, select: { name: true, role: true } })), [{ name: 'Rini', role: 'OWNER' }, { name: 'Tono', role: 'ADMIN' }]);
});

await step('pesanan pertama: pelanggan baru, foto, dan nomor tag 0001', async () => {
  await page.getByRole('button', { name: t.nav.newOrder }).first().click();
  const newCustomer = page.getByRole('button', { name: t.orderForm.newCustomer });
  if (await newCustomer.isVisible()) await newCustomer.click();
  await page.getByLabel(t.orderForm.name, { exact: true }).fill('Bu Ayu (contoh)');
  await page.getByLabel(t.orderForm.phone).fill('0800-0000-0031');
  await page.getByRole('button', { name: /^Tambah / }).first().click();
  await page.getByTestId('gallery').setInputFiles({ name: 'cucian.jpg', mimeType: 'image/jpeg', buffer: readFileSync('scripts/demo-foto.jpg') });
  await page.getByAltText(t.photos.nth(1)).waitFor();
  await page.getByRole('button', { name: t.orderForm.saveNew }).click();
  await page.waitForURL(/#\/order\//);
  await page.locator('.tag-no', { hasText: '0001' }).waitFor();
  await page.locator('.photo-button img').first().waitFor();
  await arrived(async () => (await db.photo.count()) > 0);
  assert.equal(await db.photo.count(), 1);
});

await step('server mati selagi halaman terbuka: tahap tetap bisa dipindah, lalu terkirim sendiri', async () => {
  await site.stop();
  await page.getByRole('button', { name: t.order.markAs(t.stages.washing) }).click();
  await page.getByText(t.sync.barOfflineWaiting(1)).waitFor();
  await site.start();
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await page.getByText(t.sync.barOfflineWaiting(1)).waitFor({ state: 'detached' });
  await arrived(async () => (await db.order.findFirstOrThrow()).stage === 'washing');
});

await step('sampai diambil: kering, setrika, siap, lunas, diambil', async () => {
  for (const stage of [t.stages.drying, t.stages.ironing, t.stages.ready]) {
    await page.getByRole('button', { name: t.order.markAs(stage) }).click();
    await page.getByText(t.events.stageChanged(stage)).waitFor();
  }
  await page.getByRole('button', { name: /^Bayar Rp/ }).click();
  await page.getByRole('button', { name: /^Catat .*Rp/ }).click();
  await page.getByText(t.tag.paid, { exact: true }).first().waitFor();
  await page.getByRole('button', { name: t.order.markAs(t.stages.picked_up) }).click();
  await page.getByText(t.events.stageChanged(t.stages.picked_up)).waitFor();
  await arrived(async () => (await db.order.findFirstOrThrow()).stage === 'picked_up');
  const order = await db.order.findFirstOrThrow({ include: { payments: true } });
  assert.deepEqual([order.stage, order.payments.reduce((sum, p) => sum + p.amount, 0)], ['picked_up', order.total]);
});

await step('Pengaturan menjelaskan kenapa aplikasi belum bisa dipasang dari alamat ini', async () => {
  await hp.go('/settings');
  await page.getByText(t.install.insecure).waitFor();
});

await site.close();
finish('setup dan hari pertama lewat WiFi', site, hp, ...guests);

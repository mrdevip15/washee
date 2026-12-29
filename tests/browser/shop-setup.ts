/** Satu toko uji di PC. Baik gateway maupun QRIS dan nomor telepon di sini fiktif. */
import assert from 'node:assert/strict';
import path from 'node:path';
import QRCode from 'qrcode';
import { DEMO_PIN } from '../../shared/demo-pins';
import { dynamicQris } from '../../shared/qris';
import { startFakeGowa } from '../fake-gowa';
import { sampleQris } from '../sample-qris';
import { audit } from './gallery';
import { arrived, finish, startSite, step, type Device } from './site';

const wa = await startFakeGowa();
const site = await startSite(5421, { host: 'washee.example.org', gowa: wa.env });
const { db } = site;
await db.shop.update({ where: { id: 1 }, data: { qrisStatic: '', pricesCheckedAt: null } });
const shop = () => db.shop.findUniqueOrThrow({ where: { id: 1 } });
const owner = await site.device();
const staff = await site.device({ lang: 'en' });
const guest = await site.device();
const { t } = owner;
const page = await owner.open();
const button = (name: string) => page.getByRole('button', { name, exact: true });
const dialog = page.getByRole('dialog');
const progress = (count: number) => page.locator('.guide').getByText(t.guide.progress(count, 3)).waitFor();
const upload = async (data: string) => {
  const buffer = data ? await QRCode.toBuffer(data, { width: 460 }) : Buffer.from('bukan gambar');
  await page.getByTestId('qris-image').setInputFiles({ name: 'uji.png', mimeType: 'image/png', buffer });
};
const check = async (name: string, device: Device = owner) => {
  await device.page.mouse.move(0, 0);
  await device.page.waitForTimeout(name.endsWith('kode') ? 850 : 380);
  if (process.env.SHOTS) {
    await device.page.locator('.MuiSnackbar-root').waitFor({ state: 'hidden' });
    await device.page.screenshot({ path: path.join(process.env.SHOTS, name + '.png') });
  }
  assert.deepEqual(await audit(device, true), [], name);
};
const cancellable = async (name: string) => {
  const cancel = dialog.getByRole('button', { name: t.common.cancel, exact: true });
  await cancel.waitFor();
  await check(name);
  assert.ok(await cancel.evaluate((el) => document.activeElement === el));
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
};
const payload = sampleQris();

await step('Masuk tanpa PIN tertulis, panduan khusus Owner di 360 px', async () => {
  await page.getByText('Sari', { exact: true }).waitFor();
  const text = (await page.locator('body').innerText()).replace(/\s/g, '');
  for (const pin of Object.values(DEMO_PIN)) assert.ok(!text.includes(pin));
  await check('13-01-masuk');
  await owner.signIn('sari');
  await progress(0);
  await check('13-02-siapkan-toko');
  const other = await staff.signIn('dedi');
  assert.equal(await other.locator('.guide, .coach').count(), 0);
  await staff.go('/settings');
  await other.getByRole('button', { name: staff.t.settings.logout }).waitFor();
  assert.equal(await other.locator('a[href="#/settings/qris"], a[href="#/settings/whatsapp"]').count(), 0);
});

await step('Ganti PIN demo membuka unggahan QRIS di toko uji', async () => {
  await page.locator('.guide-step[href="#/settings/qris"]').click();
  await button(t.guide.pinAction).waitFor();
  await check('13-03-ganti-pin');
  await button(t.guide.pinAction).click();
  const fill = (label: string, value: string) => dialog.getByLabel(label, { exact: true }).fill(value);
  await fill(t.settings.currentPin, DEMO_PIN.sari);
  await fill(t.settings.newPin, '580317');
  await fill(t.staff.pinAgain, '580317');
  await dialog.getByRole('button', { name: t.common.save }).click();
  await page.locator('.drop-box').waitFor();
  await check('13-04-upload-qris');
});

await step('Foto dibaca di HP. QR sekali pakai dan QR lain ditolak. Simpan hanya setelah cek penerima', async () => {
  for (const [data, issue] of [['', 'unreadable'], ['contoh', 'other'], [dynamicQris(payload, 12300), 'dynamic']] as const) {
    await upload(data);
    await page.getByText(t.qris.problem[issue].title, { exact: true }).waitFor();
    await check('13-05-' + issue);
  }
  await upload(payload);
  await page.locator('.qr-card [role="img"] svg').waitFor();
  await page.getByText('Laundry Contoh', { exact: true }).waitFor();
  await page.getByText('Kabupaten Contoh', { exact: true }).waitFor();
  assert.ok(!(await page.locator('body').innerText()).includes(payload));
  assert.equal((await shop()).qrisStatic, '');
  await check('13-06-periksa-qris');
  await button(t.qris.use).click();
  await button(t.qris.replace).waitFor();
  assert.equal((await shop()).qrisStatic, payload);
  await check('13-07-qris-aktif');
  const replacement = sampleQris('Laundry Contoh', 'Kota Contoh');
  await upload(replacement);
  await button(t.qris.use).click();
  await cancellable('13-08-konfirmasi-qris');
  assert.equal((await shop()).qrisStatic, payload);
  await button(t.qris.use).click();
  await dialog.getByRole('button', { name: t.qris.use, exact: true }).click();
  await arrived(async () => (await shop()).qrisStatic === replacement);
  await button(t.qris.replace).waitFor();
});

await step('Tautkan nomor lewat kode atau QR, kirim pesan uji hanya ke gateway tiruan', async () => {
  await owner.go('/');
  await progress(1);
  await page.locator('.guide-step[href="#/settings/whatsapp"]').click();
  await button(t.whatsapp.connect).waitFor();
  await check('13-09-whatsapp');
  await button(t.whatsapp.connect).click();
  await page.getByLabel(t.profile.phone).fill('081200000000');
  await button(t.whatsapp.makeCode).click();
  await page.locator('.wa-code').waitFor();
  await check('13-10-kode');
  await button(t.whatsapp.useQr).click();
  await page.locator('.wa-qr img').waitFor();
  await check('13-11-pindai');
  wa.link();
  await button(t.whatsapp.test).waitFor();
  await check('13-12-tersambung');
  await button(t.whatsapp.test).click();
  await dialog.getByRole('button', { name: t.whatsapp.testSend }).click();
  await arrived(async () => wa.sent.length === 1);
  assert.equal(wa.sent[0].image, null);
  await dialog.waitFor({ state: 'hidden' });
});

await step('Cek harga harus dikonfirmasi, petunjuk profil muncul sekali', async () => {
  await owner.go('/');
  await progress(2);
  await page.locator('.guide-step[href="#/settings/services"]').click();
  await button(t.guide.pricesOk).waitFor();
  assert.equal((await shop()).pricesCheckedAt, null);
  await check('13-13-harga');
  await button(t.guide.pricesOk).click();
  await arrived(async () => !!(await shop()).pricesCheckedAt);
  await owner.go('/');
  await page.locator('.coach').waitFor();
  await check('13-14-pengaturan');
  await button(t.guide.understood).click();
  await arrived(async () => !!(await db.account.findUniqueOrThrow({ where: { username: 'sari' } })).guideSeenAt);
  await page.reload();
  await page.getByRole('heading', { name: t.today.title }).waitFor();
  await page.waitForTimeout(400);
  assert.equal(await page.locator('.guide, .coach').count(), 0);
});

await step('Nota bergambar dan tautan bayar cadangan dari HP hingga QRIS pelanggan', async () => {
  const ready = await db.order.findFirstOrThrow({ where: { stage: 'ready', cancelledAt: null, customer: { name: 'Pak Bima (contoh)' } } });
  await owner.go('/order/' + ready.id);
  await page.getByRole('button', { name: t.order.sendNote }).first().click();
  await page.locator('.chat-qr svg').waitFor();
  await check('13-15-nota');
  await button(t.nota.sendShop).click();
  await arrived(async () => wa.sent.length === 2);
  assert.ok(wa.sent[1].image && wa.sent[1].text.includes('Pak Bima'));
  wa.drop();
  await page.reload();
  await page.getByRole('button', { name: t.order.sendNote }).first().click();
  const link = page.getByRole('link', { name: t.nota.sendHere });
  const url = new URL((await link.getAttribute('href'))!);
  assert.equal(url.hostname, 'wa.me');
  const text = url.searchParams.get('text')!;
  const address = text.match(/#(\/t\/[\w-]+\/bayar)/)?.[1];
  assert.ok(address && !text.includes(payload));
  await check('13-16-kirim-dari-hp');
  // Nota ini sudah pernah dikirim dari toko. Beralih ke HP tidak boleh langsung membuka chat kedua.
  await link.click();
  await page.getByText(t.nota.againTitle, { exact: true }).waitFor();
  await button(t.common.dontCancel).click();
  await link.waitFor();
  assert.equal(owner.context.pages().length, 1);
  const customer = await guest.open(address, '/c/');
  await customer.getByText(t.my.payQris, { exact: true }).first().click();
  await customer.getByText(t.my.payQrisWait, { exact: true }).waitFor();
  await check('13-17-bayar', guest);
  assert.equal(wa.sent.length, 2);
});

await step('Kartu kembali saat putus, konfirmasi wajib sebelum melepas perangkat', async () => {
  await owner.go('/');
  await progress(2);
  await check('13-18-panduan-putus');
  await owner.go('/settings/whatsapp');
  await button(t.whatsapp.startOver).waitFor();
  await check('13-19-putus');
  await button(t.whatsapp.startOver).click();
  await cancellable('13-20-konfirmasi-sambung-ulang');
  wa.link();
  await page.reload();
  await button(t.whatsapp.disconnect).click();
  await cancellable('13-21-konfirmasi-putus');
  await button(t.whatsapp.disconnect).click();
  await dialog.getByRole('button', { name: t.whatsapp.disconnect, exact: true }).click();
  await button(t.whatsapp.connect).waitFor();
  wa.down(true);
  await page.reload();
  await page.getByText(t.whatsapp.downTitle).waitFor();
  await check('13-22-gateway-mati');
});

const english = await site.device({ lang: 'en' });
await step('Owner berbahasa Inggris melihat QRIS aktif dan status WhatsApp yang sebenarnya', async () => {
  const other = await english.signIn('sari', '580317');
  await other.locator('.guide').getByText(english.t.whatsapp.downTitle).waitFor();
  await check('13-23-guide-en', english);
  await english.go('/settings/qris');
  await other.getByRole('button', { name: english.t.qris.replace }).waitFor();
  await other.getByText('Kota Contoh', { exact: true }).waitFor();
  await check('13-24-qris-en', english);
  await english.go('/settings/whatsapp');
  await other.getByText(english.t.whatsapp.downTitle).waitFor();
  await check('13-25-whatsapp-en', english);
});

await site.close();
await wa.close();
finish('Siapkan toko di 360 px', site, owner, staff, guest, english);

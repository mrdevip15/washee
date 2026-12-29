/** Pemasangan PWA, dan versi baru yang tidak boleh mengganggu formulir atau menghilangkan antrean. */
import assert from 'node:assert/strict';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { arrived, finish, startSite, step, temp } from './site';

const site = await startSite(5413);
const { db, webDir } = site;
const hp = await site.device({ folder: temp('hp') });
const { t } = hp;

/** Meniru hasil build berikutnya: berkas JavaScript bernama baru, dan service worker yang isinya berubah. */
function release(version: number) {
  const assets = path.join(webDir, 'assets');
  // Berkas pintu masuk aplikasi toko, apa pun nama yang diberikan alat build.
  const old = /src="\/assets\/([^"]+\.js)"/.exec(readFileSync(path.join(webDir, 'index.html'), 'utf8'))![1];
  const next = `main-Versi${version}.js`;
  writeFileSync(path.join(assets, old), `${readFileSync(path.join(assets, old), 'utf8')}\n;window.appVersion=${version};`);
  renameSync(path.join(assets, old), path.join(assets, next));
  for (const file of ['index.html', 'sw.js']) {
    const text = readFileSync(path.join(webDir, file), 'utf8').replaceAll(old, next);
    // Revisi index.html di daftar pracache ikut berganti, seperti pada build sungguhan.
    writeFileSync(path.join(webDir, file), text.replace(/(url:"index\.html",revision:")[^"]*|(revision:")[^"]*(?=",url:"index\.html")/, `$1$2versi-${version}`));
  }
}
const version = (page = hp.page) => page.evaluate(() => (window as { appVersion?: number }).appVersion ?? 1);
const findUpdate = (page = hp.page) => page.evaluate(async () => (await navigator.serviceWorker.getRegistration())!.update().then(() => {}));

await hp.open();

await step('memenuhi syarat pasang menurut Chrome: manifest, ikon, dan service worker', async () => {
  await hp.page.waitForFunction(() => navigator.serviceWorker.ready);
  const cdp = await hp.context.newCDPSession(hp.page);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  assert.deepEqual(installabilityErrors, []);
  const manifest = await cdp.send('Page.getAppManifest');
  assert.deepEqual(manifest.errors, []);
  const { name, start_url, display, icons } = JSON.parse(manifest.data!);
  assert.deepEqual([name, start_url, display], ['Washee', '/', 'standalone']);
  assert.ok(icons.some((i: { purpose: string }) => i.purpose === 'maskable'));
  for (const icon of icons) assert.equal((await hp.page.request.get(`${site.url}${icon.src}`)).status(), 200);
});

await hp.signIn('dedi');
await hp.readyOffline();

await step('tombol pasang muncul saat browser menawarkannya, dan memanggil dialognya', async () => {
  await hp.go('/settings');
  // Tombol ini hanya ada karena Chrome benar-benar menawarkan pemasangan. Dialog aslinya diganti supaya tidak terpasang di PC ini.
  await hp.page.getByRole('button', { name: t.install.action }).waitFor();
  await hp.page.evaluate(() => {
    const event = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: async () => ((window as { asked?: boolean }).asked = true) });
    window.dispatchEvent(event);
  });
  await hp.page.getByRole('button', { name: t.install.action }).click();
  assert.equal(await hp.page.evaluate(() => (window as { asked?: boolean }).asked), true);
  await hp.page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await hp.page.getByText(t.install.installed).waitFor();
});

await step('data API tidak pernah masuk simpanan service worker', async () => {
  const urls = await hp.page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => r.url)))).flat());
  assert.ok(urls.length > 5);
  assert.deepEqual(urls.filter((u) => u.includes('/api/')), []);
});

const kiloan = t.orderForm.more('Cuci setrika');
await step('versi baru datang saat formulir terisi: hanya pemberitahuan, isian utuh sampai disimpan', async () => {
  const { page } = hp;
  await hp.go('/new');
  await hp.newCustomer('Bu Kamboja (contoh)', '0800-0000-0041');
  await page.getByRole('button', { name: kiloan }).click();
  release(2);
  await findUpdate();
  await page.getByText(t.app.updateAfterForm).waitFor();
  assert.equal(await page.getByRole('button', { name: t.app.updateNow }).count(), 0);
  await page.getByText('Bu Kamboja (contoh)').first().waitFor();
  assert.notEqual(await page.getByLabel(t.orderForm.amountOf('Cuci setrika')).inputValue(), '');
  await hp.saveOrder();
  assert.equal(await version(), 1);
  await page.getByRole('button', { name: t.app.updateNow }).click();
  await page.waitForFunction(() => (window as { appVersion?: number }).appVersion === 2);
  await page.getByText('Bu Kamboja (contoh)').first().waitFor();
});

await step('disetujui di satu tab: tab lain yang sedang mengisi menunggu sampai isiannya selesai', async () => {
  const first = hp.page;
  const second = await hp.open('/new');
  await second.getByRole('button', { name: /^Bu Melati/ }).first().click();
  await second.getByRole('button', { name: kiloan }).click();
  release(3);
  await findUpdate(first);
  await first.getByRole('button', { name: t.app.updateNow }).click();
  await first.waitForFunction(() => (window as { appVersion?: number }).appVersion === 3);
  await second.getByText(t.app.updateAfterForm).waitFor();
  assert.equal(await version(second), 2);
  // Mundur sekali ke langkah pelanggan, sekali lagi keluar dari formulirnya.
  await second.getByRole('button', { name: t.common.back }).click();
  await second.getByRole('button', { name: t.common.back }).click();
  await second.getByRole('button', { name: t.leave.confirm }).click();
  await second.waitForFunction(() => (window as { appVersion?: number }).appVersion === 3);
  await second.close();
  hp.page = first;
});

await step('antrean yang dibuat versi lama tetap diterima setelah aplikasi dan server diperbarui', async () => {
  const { page } = hp;
  const order = await db.order.findFirstOrThrow({ where: { stage: 'washing', cancelledAt: null } });
  await hp.go(`/order/${order.id}`);
  await page.getByRole('button', { name: t.order.mark.drying }).waitFor();
  await site.stop();
  await page.getByRole('button', { name: t.order.mark.drying }).click();
  await page.getByText(t.sync.barOfflineWaiting(1)).waitFor();
  release(4);
  await site.start();
  await page.close();
  await hp.open(`/order/${order.id}`);
  await hp.page.locator('[aria-current=step]', { hasText: t.order.steps.drying }).waitFor();
  await arrived(async () => (await db.order.findUniqueOrThrow({ where: { id: order.id } })).stage === 'drying');
  await findUpdate();
  await hp.page.getByRole('button', { name: t.app.updateNow }).click();
  await hp.page.waitForFunction(() => (window as { appVersion?: number }).appVersion === 4);
});

await site.close();
finish('pemasangan dan versi baru', site, hp);

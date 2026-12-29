/** Sehari tanpa sambungan di satu HP: server dimatikan, aplikasi ditutup dan dibuka lagi, lalu semuanya terkirim sekali saja. */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { tempCode } from '../../shared/temp-code';
import { finish, startSite, step, temp, type Device } from './site';

const site = await startSite(5411);
const { db } = site;
const t = (await import('../../shared/i18n')).DICTIONARIES.id;
let hp: Device = await site.device({ folder: temp('hp') });
await hp.open();
await hp.signIn('dedi');
await hp.readyOffline();

const SECRET = 'GPS -8.6500 115.2167';
const jpeg = readFileSync('scripts/demo-foto.jpg');
const exif = Buffer.from(`Exif\0\0${SECRET}`);
const photo = Buffer.concat([jpeg.subarray(0, 2), Buffer.from([0xff, 0xe1, 0, exif.length + 2]), exif, jpeg.subarray(2)]);

const kv = (page = hp.page) =>
  page.evaluate(
    () =>
      new Promise<{ ops: number; orders: number; customers: number; blobs: number }>((resolve, reject) => {
        const open = indexedDB.open('tag-laundry');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const names = ['ops', 'orders', 'customers', 'blobs'] as const;
          const tx = open.result.transaction(names);
          const counts = names.map((n) => [n, tx.objectStore(n).count()] as const);
          tx.oncomplete = () => {
            open.result.close();
            resolve(Object.fromEntries(counts.map(([n, r]) => [n, r.result])) as never);
          };
        };
      }),
  );
const wake = () => hp.page.evaluate(() => window.dispatchEvent(new Event('online')));
const drained = async () => {
  for (let i = 0; i < 60; i++) {
    if (!(await kv()).ops) return;
    if (i % 8 === 0) await wake();
    await hp.page.waitForTimeout(250);
  }
  throw new Error('Antrean tidak habis.');
};
/** Nomor di kepala halaman pesanan. */
const title = (tag: string) => hp.page.getByRole('heading', { level: 1, name: t.order.title(tag) }).waitFor();
/** Foto dan riwayat tersimpan di lembar sendiri, supaya halaman pesanannya pendek. */
const openPhotos = async () => {
  await hp.page.getByRole('button', { name: t.order.historyPhotos }).click();
  await hp.page.locator('.photo-button img').first().waitFor();
};
const closeSheet = async () => {
  await hp.page.keyboard.press('Escape');
  await hp.page.getByRole('dialog').waitFor({ state: 'hidden' });
};
const melati = await db.order.findFirstOrThrow({ where: { note: 'Pisahkan baju putih' } });
let orderId = '';

await site.stop();

await step('server mati: pesanan baru dengan foto dan pembayaran tersimpan, berkode sementara', async () => {
  const { page } = hp;
  await page.getByRole('button', { name: t.nav.newOrder }).click();
  await hp.newCustomer('Bu Dahlia (contoh)', '0800-0000-0021');
  for (let i = 0; i < 4; i++) await page.getByRole('button', { name: t.orderForm.more('Cuci setrika') }).click();
  await page.getByRole('button', { name: t.orderForm.extras }).click();
  await page.getByTestId('gallery').setInputFiles({ name: 'cucian.jpg', mimeType: 'image/jpeg', buffer: photo });
  await page.getByAltText(t.photos.nth(1)).waitFor();
  await page.getByRole('button', { name: t.orderForm.extrasDone, exact: true }).click();
  await page.getByRole('button', { name: t.orderForm.toPay }).click();
  await page.getByRole('button', { name: t.payMethods.cash }).click();
  await page.getByRole('button', { name: t.orderForm.saveNew }).click();
  await page.waitForURL(/#\/order\//);
  orderId = page.url().split('/').pop()!;
  await page.getByRole('heading', { level: 1, name: t.saved.here }).waitFor();
  await page.getByText(t.saved.hereTag(tempCode(orderId))).waitFor();
  await hp.shoot('offline-0-tersimpan-di-hp');
  await page.getByRole('button', { name: t.saved.open }).click();
  await page.getByText(t.sync.tempTag(tempCode(orderId))).waitFor();
  await title(tempCode(orderId));
  await hp.shoot('offline-1-pesanan-berkode-sementara');
  await openPhotos();
  assert.equal(await page.locator('.photo-button img').count(), 1);
  await closeSheet();
});

await step('nota pesanan offline jelas menyebut kode sementara, di layar dan di teks WhatsApp', async () => {
  const { page } = hp;
  await page.getByRole('button', { name: t.order.sendNote }).click();
  await page.locator('.receipt').getByText(t.nota.tagPending).waitFor();
  const tab = hp.context.waitForEvent('page');
  const opened = hp.context.waitForEvent('request', (r) => r.url().startsWith('https://wa.me/'));
  await page.getByRole('button', { name: t.nota.send }).click();
  const link = new URL((await opened).url());
  await (await tab).close();
  assert.equal(link.origin + link.pathname, 'https://wa.me/6280000000021');
  assert.ok(link.searchParams.get('text')!.includes(`${t.nota.tagPending} *${tempCode(orderId)}*`));
  await page.getByRole('dialog').getByRole('button', { name: t.common.back }).click();
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
});

await step('pindah tahap dan bayar pesanan lama juga jalan tanpa server', async () => {
  const { page } = hp;
  await hp.mark('washing');
  await hp.go(`/order/${melati.id}`);
  await page.getByRole('button', { name: /^Bayar Rp/ }).click();
  await page.getByLabel(t.pay.amount).fill('10000');
  await page.getByRole('button', { name: t.pay.record('Rp10.000') }).click();
  await page.getByText('Rp26.000').first().waitFor();
  await page.getByText(t.sync.barOfflineWaiting(5)).waitFor();
  await hp.go('/sync');
  await page.getByRole('heading', { level: 1, name: t.sync.title }).waitFor();
  await hp.shoot('offline-2-menunggu-dikirim');
});

await step('aplikasi ditutup lalu dibuka lagi, server masih mati: semuanya masih ada', async () => {
  await hp.context.close();
  hp = await site.device({ folder: hp.folder });
  const page = await hp.open(`/order/${orderId}`);
  await page.getByText('Bu Dahlia (contoh)').first().waitFor();
  await page.getByText(t.sync.barOfflineWaiting(5)).waitFor();
  await openPhotos();
  await closeSheet();
  assert.deepEqual(await kv(), { ...(await kv()), ops: 5, blobs: 1 });
});

await step('server menyala: terkirim berurutan, sekali saja, dan nomor tagnya keluar', async () => {
  await site.start();
  await drained();
  const { page } = hp;
  await page.getByRole('heading', { level: 1, name: /^Tag \d{4}$/ }).waitFor();
  const order = await db.order.findUniqueOrThrow({ where: { id: orderId }, include: { payments: true, photos: true, events: { include: { account: true } } } });
  assert.equal(await db.order.count({ where: { id: orderId } }), 1);
  assert.equal(order.stage, 'washing');
  // Memilih cara bayar tidak lagi mencatat uang.
  assert.deepEqual(order.payments.map((p) => p.amount), []);
  assert.equal(order.photos.length, 1);
  assert.ok(order.events.every((e) => e.account.name === 'Dedi'));
  assert.equal((await db.payment.findMany({ where: { orderId: melati.id } })).reduce((n, p) => n + p.amount, 0), 10_000);
  await title(String(order.tagNo).padStart(4, '0'));
});

await step('foto di server sudah kecil dan tanpa metadata lokasi', async () => {
  const files = readdirSync(site.env.photoDir, { recursive: true, encoding: 'utf8' }).filter((f) => f.includes(orderId) || f.endsWith('.jpg'));
  const mine = await db.photo.findFirstOrThrow({ where: { orderId } });
  const file = files.find((f) => f.includes(mine.id))!;
  const data = readFileSync(path.join(site.env.photoDir, file));
  assert.ok(!data.includes('GPS') && !data.includes('Exif'));
  assert.ok(data.length < 1_048_576 && Math.max(mine.width, mine.height) <= 1280);
  await openPhotos();
  await hp.page.waitForFunction(() => {
    const img = document.querySelector<HTMLImageElement>('.photo-button img');
    return !!img && img.src.includes('/api/') && img.naturalWidth > 0;
  });
  await closeSheet();
});

await step('jawaban hilang di jalan: kiriman ulang tidak mencatat pembayaran dua kali', async () => {
  let swallowed = 0;
  await hp.context.route(/\/payments$/, async (route) => {
    if (swallowed++) return route.continue();
    await route.fetch();
    await route.abort('connectionreset');
  });
  await hp.go(`/order/${melati.id}`);
  await hp.page.getByRole('button', { name: /^Bayar Rp/ }).click();
  await hp.page.getByLabel(t.pay.amount).fill('6000');
  await hp.page.getByRole('button', { name: t.pay.record('Rp6.000') }).click();
  await drained();
  assert.ok(swallowed >= 2, `terkirim ${swallowed} kali`);
  assert.deepEqual((await db.payment.findMany({ where: { orderId: melati.id }, orderBy: { paidAt: 'asc' } })).map((p) => p.amount), [10_000, 6_000]);
});

await step('keluar dengan antrean: diperingatkan, salinan data dihapus, antreannya tetap', async () => {
  await site.stop();
  const { page } = hp;
  await hp.go(`/order/${melati.id}`);
  await page.getByRole('button', { name: t.order.mark.ready }).click();
  await page.getByText(t.sync.barOfflineWaiting(1)).waitFor();
  await hp.go('/settings');
  await page.getByRole('button', { name: t.settings.logout }).click();
  const dialog = page.getByRole('dialog', { name: t.sync.logoutTitle });
  await dialog.getByText(t.sync.logoutBody(1, 'Dedi')).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), t.sync.logoutWait);
  await hp.shoot('offline-3-keluar-dengan-antrean');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: t.settings.logout }).click();
  await dialog.getByRole('button', { name: t.sync.logoutAnyway, exact: true }).click();
  await page.getByText(t.login.unsent(1, 'Dedi')).waitFor();
  assert.deepEqual(await kv(), { ops: 1, orders: 0, customers: 0, blobs: 0 });
});

await step('setelah keluar tanpa sambungan, membuka ulang tidak menampilkan data toko', async () => {
  await hp.page.reload();
  await hp.page.getByText(t.app.unreachable).waitFor();
  await site.start();
  await hp.page.getByRole('button', { name: t.common.retry }).click();
  await hp.page.getByText(t.login.unsent(1, 'Dedi')).waitFor();
  assert.equal(await db.session.count({ where: { account: { username: 'dedi' } } }), 0);
});

await step('orang lain masuk: antrean Dedi tidak terkirim sendiri, dan pengambilalihan mencatat keduanya', async () => {
  const page = await hp.signIn('yoga');
  await page.getByText(t.sync.barOthers(1, 'Dedi')).click();
  assert.equal((await db.order.findUniqueOrThrow({ where: { id: melati.id } })).stage, 'ironing');
  await page.getByRole('button', { name: t.sync.takeOver('Dedi') }).click();
  await page.getByRole('button', { name: t.sync.takeOverConfirm, exact: true }).click();
  await drained();
  const event = await db.orderEvent.findFirstOrThrow({ where: { orderId: melati.id, kind: 'stage_changed' }, orderBy: { at: 'desc' }, include: { account: true, madeBy: true } });
  assert.deepEqual([event.account.name, event.madeBy?.name], ['Yoga', 'Dedi']);
  await page.getByText(t.sync.statusDone).waitFor();
});

await site.close();
finish('offline', site, hp);

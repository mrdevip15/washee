/**
 * Semua layar di tablet mendatar, dua bahasa, dengan nama terpanjang dan harga besar: tanpa geser samping, tanpa teks
 * terpotong, dan semua target sentuh cukup besar. Tata letaknya hanya berlaku di rentang yang ditulis di lib/layout.ts.
 */
import assert from 'node:assert/strict';
import type { Lang } from '../../shared/domain';
import { audit, cutText, leave, press, walk, type Shot } from './gallery';
import { finish, step, type Device } from './site';
import { OWNER_PIN, startTabletSite } from './tablet-kit';

const { site, db, wa } = await startTabletSite(5425);
const LONG = 'Raden Ayu Siti Nurhaliza Kusumawardhani Prawiranegara Abadi';
await db.customer.updateMany({ where: { name: { contains: 'Melati' } }, data: { name: LONG } });
await db.shop.update({ where: { id: 1 }, data: { name: 'Laundry Bersih Wangi Sejahtera Abadi Perintis Kemerdekaan' } });
await db.branch.updateMany({ data: { name: 'Laundry Bersih Wangi Sejahtera Abadi Cabang Perintis Kemerdekaan' } });
await db.account.update({ where: { username: 'sari' }, data: { name: 'Sari Kusumawardhani Prawiranegara', jobTitle: 'Pemilik sekaligus kepala operasional' } });
await db.service.updateMany({ where: { name: 'Bed cover' }, data: { priceRegular: 99_999_000 } });
const long = await db.customer.findFirstOrThrow({ where: { name: LONG } });
const theirs = await db.order.findFirstOrThrow({ where: { customerId: long.id, cancelledAt: null, stage: { not: 'picked_up' } } });

/** Isi yang terpotong ditagih bersama pemeriksaan biasa. */
const whole = async (d: Device) => assert.deepEqual(await cutText(d), []);
const fill = async (d: Device) => {
  const { page, t } = d;
  await page.getByRole('combobox').first().fill('raden');
  await page.getByRole('option').first().click();
  for (const name of d.lang === 'id' ? ['Cuci setrika', 'Bed cover'] : ['Wash & iron', 'Bed cover']) await page.getByRole('button', { name: t.orderForm.more(name) }).click();
  await page.getByRole('button', { name: t.payMethods.qris }).click();
  await whole(d);
};
const shots: Shot[] = [
  ...[
    ['hari-ini', '/'],
    ['lacak', '/board'],
    ['pesanan-baru', '/new'],
    ['pesanan', `/order/${theirs.id}`],
    ['ubah', `/edit/${theirs.id}`],
    ['pelanggan', '/customers'],
    ['pelanggan-riwayat', `/customers/${long.id}`],
    ['online', '/bookings'],
    ['antar', '/trips'],
    ['laporan', '/money/report'],
    ['sinkronisasi', '/sync'],
    ...['shop', 'qris', 'whatsapp', 'services', 'stages', 'tags', 'sticker', 'deals', 'rules', 'staff', 'language', 'pin', 'install'].map((key) => [`atur-${key}`, `/settings/${key}`]),
  ].map(([name, route]) => ({ name, route, act: whole })),
  { name: 'hari-ini-siap', route: '/', act: async (d) => (await d.page.locator('.land-card button').first().click(), await whole(d)) },
  { name: 'lacak-cari', route: '/board', act: async (d) => (await d.page.getByLabel(d.t.board.search).fill('raden'), await d.page.locator('a.tag').first().waitFor(), await whole(d)) },
  { name: 'pesanan-baru-isi', route: '/new', act: fill, after: leave },
  { name: 'pesanan-baru-lembar', route: '/new', act: press((d) => d.t.orderForm.extras) },
];

const open = async (lang: Lang, width: number, height: number) => {
  const d = await site.device({ lang, viewport: { width, height }, hasTouch: true });
  const page = await d.open();
  await page.reload();
  // Namanya sudah dipanjangkan, jadi akunnya dicari lewat awalannya.
  await page.getByRole('button', { name: /^Sari/ }).click();
  for (const digit of OWNER_PIN) await page.locator('.pin-key', { hasText: digit }).click();
  await page.locator('.radar').waitFor();
  return d;
};

const devices = await Promise.all([open('id', 1024, 768), open('en', 1024, 768), open('id', 1280, 800), open('en', 1180, 820)]);
await step('pemeriksanya memang menangkap teks yang terpotong', async () => {
  const [{ page }] = devices;
  await page.evaluate(() => document.querySelector('.land h1')!.insertAdjacentHTML('afterend', '<p id="uji" style="width:40px;overflow:hidden;white-space:nowrap">Nama yang kepanjangan</p>'));
  assert.deepEqual(await cutText(devices[0]), ['teks terpotong: Nama yang kepanjangan']);
  await page.evaluate(() => document.querySelector('#uji')!.remove());
});
await Promise.all(devices.map((d) => walk(d, shots, `${d.page.viewportSize()!.width}-${d.lang}`, true)));

await step('enam tahap terbaca tanpa geser samping, dan semuanya dicapai dari deretan di atas', async () => {
  await db.shop.update({ where: { id: 1 }, data: { detailStages: true } });
  for (const d of devices) {
    const { page, t } = d;
    await page.reload();
    await d.go('/board');
    await page.locator('.stage-strip').waitFor();
    assert.deepEqual([...(await audit(d, true)), ...(await cutText(d))], []);
    assert.equal(await page.locator('.stage-grid section').count(), 6);
    const heading = page.locator('.stage-grid').getByRole('heading', { name: t.stages.picked_up, exact: true });
    await page.locator('.stage-strip button').last().click();
    await page.waitForFunction((el) => el === document.activeElement, await heading.elementHandle());
    await page.waitForTimeout(500);
    const [box, strip] = [await heading.boundingBox(), await page.locator('.stage-strip').boundingBox()];
    assert.ok(box!.y >= strip!.y + strip!.height && box!.y + box!.height <= page.viewportSize()!.height, `${JSON.stringify(box)} ${JSON.stringify(strip)}`);
  }
});

await step('hanya 960 sampai 1365 px yang memakai tata letak ini', async () => {
  const [d] = devices;
  await d.go('/');
  for (const [width, land] of [[360, false], [768, false], [956, false], [960, true], [1365, true], [1366, false], [1440, false]] as const) {
    await d.page.setViewportSize({ width, height: 800 });
    await d.page.waitForFunction((on) => !!document.querySelector('.land .radar') === on, land);
    if (land) assert.deepEqual([...(await audit(d, true)), ...(await cutText(d))], [], `${width}`);
  }
});

await site.close();
await wa.close();
finish('layar tablet mendatar', site, ...devices);

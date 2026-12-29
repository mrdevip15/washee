/**
 * Dua pilihan tampilan milik Owner: stiker lunas dan nomor tag. Owner mengubahnya di satu HP; kasir dan pelanggan
 * di HP lain ikut berubah. Sekalian layar masuk, layar tersimpan, QRIS, dan tagihan saat diambil di 360 px.
 */
import assert from 'node:assert/strict';
import { PAID_STICKERS } from '../../shared/domain';
import { DEMO_ACCOUNTS } from '../../shared/demo';
import { audit } from './gallery';
import { arrived, finish, startSite, step, type Device } from './site';

const site = await startSite(5420, { detail: false });
const { db } = site;
const [owner, cashier, guest] = await Promise.all([site.device(), site.device(), site.device()]);
const { t } = owner;
/** Mengambil keadaan terbaru sekarang, tanpa menunggu putaran berikutnya. */
const refresh = (d: Device) => d.page.evaluate(() => window.dispatchEvent(new Event('online')));
const shop = () => db.shop.findUniqueOrThrow({ where: { id: 1 } });
const heading = (d: Device, name: string | RegExp) => d.page.getByRole('heading', { level: 1, name }).waitFor();
const press = (d: Device, name: string | RegExp) => d.page.getByRole('button', { name }).first().click();
/** Stiker tidak boleh menutupi harga di kartu mana pun yang sedang tampil. */
const covered = (d: Device) =>
  d.page.evaluate(() =>
    [...document.querySelectorAll('.tag-wrap')]
      .filter((card) => {
        const [sticker, price] = [card.querySelector('.paid-sticker'), card.querySelector('.tag-price')].map((el) => el?.getBoundingClientRect());
        return sticker && price && sticker.left < price.right && price.left < sticker.right && sticker.top < price.bottom && price.top < sticker.bottom;
      })
      .map((card) => (card as HTMLElement).innerText),
  );
const stickers = (d: Device) => d.page.locator('.paid-sticker').evaluateAll((all) => [...new Set(all.map((img) => /lunas-(\w+)\.webp/.exec((img as HTMLImageElement).src)?.[1]))]);

// Lunas dan masih berjalan: stikernya terlihat di Lacak dan di halaman pelanggan.
const running = await db.order.findMany({ where: { cancelledAt: null, stage: { in: ['received', 'washing', 'ironing', 'ready'] } }, include: { payments: true }, orderBy: { tagNo: 'asc' } });
const paid = running.find((o) => o.total > 0 && o.payments.reduce((sum, p) => sum + p.amount, 0) >= o.total)!;
const late = await db.order.findFirstOrThrow({ where: { stage: 'ironing', customer: { name: 'Bu Melati (contoh)' } } });
const tag = (n: number | null) => String(n).padStart(4, '0');

await step('masuk: pilih nama, lalu PIN; PIN salah dikatakan salah dan isiannya kosong lagi', async () => {
  const page = await owner.open();
  await page.reload();
  const { name } = DEMO_ACCOUNTS.find((a) => a.username === 'sari')!;
  await page.getByRole('button', { name: new RegExp(`^${name}`) }).waitFor();
  await owner.shoot('masuk-pilih-nama');
  await press(owner, new RegExp(`^${name}`));
  for (const digit of '111') await page.locator('.pin-key', { hasText: digit }).click();
  await owner.shoot('masuk-pin');
  for (const digit of '112') await page.locator('.pin-key', { hasText: digit }).click();
  await page.getByRole('alert').first().waitFor();
  await owner.shoot('masuk-pin-salah');
  assert.deepEqual(await audit(owner, true), []);
});
await cashier.open();
await Promise.all([owner.signIn('sari'), cashier.signIn('dedi')]);
await guest.open(`/t/${paid.trackToken}`, '/c/');

await step('bawaannya: nomor tag tampil dan stikernya "Tidur di baju", tanpa menutupi harga', async () => {
  await cashier.go('/board');
  await cashier.page.locator('.tag-no', { hasText: tag(paid.tagNo) }).waitFor();
  assert.deepEqual(await stickers(cashier), ['sleep']);
  assert.deepEqual(await covered(cashier), []);
});

await step('lima stiker, urut dan masing-masing langsung tampil di contoh tanpa menutupi harga', async () => {
  const { page } = owner;
  await owner.go('/settings/sticker');
  await heading(owner, t.look.sticker);
  const choices = page.getByRole('radio');
  assert.deepEqual(await choices.evaluateAll((all) => all.map((el) => (el as HTMLElement).dataset.kind)), [...PAID_STICKERS]);
  assert.equal(await page.getByRole('radio', { checked: true }).getAttribute('data-kind'), 'sleep');
  for (const kind of PAID_STICKERS) {
    await page.locator(`[data-kind=${kind}]`).click();
    await page.waitForFunction((k) => (document.querySelector<HTMLImageElement>(`.tag .paid-${k}`)?.naturalWidth ?? 0) > 0, kind);
    // Stikernya menempel dari ukuran dua kali lipat: halaman tidak boleh melebar, dan posisi akhirnya yang dinilai.
    const wider = await page.evaluate(async () => {
      let most = 0;
      for (const until = performance.now() + 500; performance.now() < until; await new Promise(requestAnimationFrame)) most = Math.max(most, document.documentElement.scrollWidth - innerWidth);
      return most;
    });
    assert.ok(wider <= 0, `${kind}: halaman melebar ${wider} px`);
    assert.deepEqual(await covered(owner), [], kind);
  }
  await page.locator('[data-kind=stamp]').click();
  await owner.shoot('stiker-dipilih');
  await press(owner, t.common.save);
  await heading(owner, 'Sari');
  const now = await shop();
  assert.deepEqual([now.paidSticker, now.tagNumbers, now.detailStages], ['stamp', true, false]);
});

await step('stiker barunya ikut berganti di HP kasir dan di halaman lacak pelanggan', async () => {
  await refresh(cashier);
  await cashier.page.locator('.paid-stamp').first().waitFor();
  assert.deepEqual(await stickers(cashier), ['stamp']);
  await guest.page.reload();
  await guest.page.locator('img[src*="lunas-stamp"]').waitFor();
  await heading(guest, t.order.title(tag(paid.tagNo)));
  await guest.shoot('lacak-lunas');
});

await step('nomor tag dimatikan: sakelar langsung tersimpan, pilihan stiker tidak ikut berubah', async () => {
  const { page } = owner;
  await owner.go('/settings/tags');
  await page.getByLabel(t.look.useTags).uncheck();
  await page.getByText(t.look.tagsOffNote).waitFor();
  assert.equal(await page.locator('.tag-head').innerText().then((text) => text.toLowerCase()), t.tag.stub.late.toLowerCase());
  await owner.shoot('tag-dimatikan');
  await arrived(async () => !(await shop()).tagNumbers);
  assert.equal((await shop()).paidSticker, 'stamp');
});

await step('HP kasir: kiri kartu berisi lama terlambat dan waktunya, dan pencarian memakai nama', async () => {
  const { page } = cashier;
  await refresh(cashier);
  await cashier.go('/');
  await page.locator('.stub-late').first().waitFor();
  const stubs = await page.locator('.tag-stub').allInnerTexts();
  assert.ok(stubs.every((text) => !/\b\d{4}\b/.test(text)), stubs.join(' | '));
  assert.deepEqual(await covered(cashier), []);
  await cashier.shoot('tanpa-tag-hari-ini');
  await cashier.go('/board');
  await page.getByPlaceholder(t.board.searchName).waitFor();
  assert.deepEqual(await covered(cashier), []);
  assert.deepEqual(await audit(cashier, true), []);
  await cashier.shoot('tanpa-tag-lacak');
  await cashier.go(`/order/${late.id}`);
  await heading(cashier, 'Bu Melati (contoh)');
  await cashier.shoot('tanpa-tag-detail');
  await press(cashier, t.order.sendNote);
  await page.locator('.receipt').waitFor();
  assert.ok(!(await page.locator('.receipt').innerText()).includes(tag(late.tagNo)), 'nota tanpa nomor tag');
  await cashier.shoot('tanpa-tag-nota');
  await page.getByRole('dialog').getByRole('button', { name: t.common.back }).click();
});

await step('halaman lacak pelanggan juga tanpa nomor tag', async () => {
  await guest.page.reload();
  await guest.page.locator('img[src*="lunas-stamp"]').waitFor();
  assert.ok(!(await guest.page.locator('main').innerText()).includes(tag(paid.tagNo)));
});

await step('pesanan QRIS: QR sebesar tagihannya, dan baru lunas setelah kasir menandainya', async () => {
  const { page } = cashier;
  await cashier.go('/new');
  await cashier.newCustomer('Bu Kemuning (contoh)', '0800-0000-0051');
  for (let i = 0; i < 4; i++) await press(cashier, t.orderForm.more('Cuci setrika'));
  await press(cashier, t.orderForm.toPay);
  await press(cashier, t.payMethods.qris);
  await press(cashier, t.orderForm.saveQr);
  await heading(cashier, t.saved.scan);
  await page.getByText('Rp16.000', { exact: true }).first().waitFor();
  await cashier.shoot('qris-di-layar');
  const mine = { where: { customer: { name: 'Bu Kemuning (contoh)' } }, include: { payments: true } } as const;
  await arrived(async () => (await db.order.count({ where: mine.where })) === 1);
  assert.equal((await db.order.findFirstOrThrow(mine)).payments.length, 0, 'QR tampil belum berarti dibayar');
  await press(cashier, t.saved.moneyIn);
  await heading(cashier, t.saved.plain);
  await page.getByText(t.saved.paidWith(t.payMethods.qris)).waitFor();
  await cashier.shoot('tanpa-tag-tersimpan');
  assert.deepEqual((await db.order.findFirstOrThrow(mine)).payments.map((p) => [p.method, p.amount]), [['qris', 16_000]]);
});

await step('siap tetapi belum lunas: menandai diambil menagih dulu', async () => {
  const { page } = cashier;
  const ready = await db.order.findFirstOrThrow({ where: { stage: 'ready', customer: { name: 'Pak Bima (contoh)' } } });
  await cashier.go(`/order/${ready.id}`);
  await press(cashier, t.order.mark.picked_up);
  await page.getByRole('dialog', { name: t.order.collect('Rp60.000') }).waitFor();
  await cashier.shoot('tagih-saat-diambil');
  await page.getByRole('dialog').getByRole('button', { name: t.order.handOver }).click();
  await page.locator('[aria-current=step]', { hasText: t.order.steps.picked_up }).waitFor();
  await arrived(async () => (await db.order.findUniqueOrThrow({ where: { id: ready.id } })).stage === 'picked_up');
  assert.equal(await db.payment.count({ where: { orderId: ready.id } }), 0, 'sisa tagihannya tetap tercatat');
});

await step('kasir tidak bisa mengubah tampilan toko, dari layar maupun lewat server', async () => {
  await cashier.go('/settings/tags');
  await cashier.page.getByText(t.settings.ownerOnly).waitFor();
  const before = await shop();
  assert.equal(await cashier.page.evaluate(() => fetch('/api/settings/display', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tagNumbers: true }) }).then((r) => r.ok)), false);
  assert.deepEqual(await shop(), before);
});

await step('dinyalakan lagi: nomor tag yang sama kembali tampil', async () => {
  await owner.page.getByLabel(t.look.useTags).check();
  await arrived(async () => (await shop()).tagNumbers);
  await refresh(cashier);
  await cashier.go(`/order/${late.id}`);
  await heading(cashier, t.order.title(tag(late.tagNo)));
});

await site.close();
finish('stiker lunas dan nomor tag', site, owner, cashier, guest);

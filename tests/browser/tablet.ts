/** Cara kerja di tablet mendatar 1024 x 768: Pengaturan dua kolom, pesanan dengan ringkasan hidup, papan, offline, dan layar yang diputar. */
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import { audit } from './gallery';
import { sampleQris } from '../sample-qris';
import { arrived, finish, step, TABLET, type Device } from './site';
import { OWNER_PIN, startTabletSite } from './tablet-kit';

const { site, db, wa } = await startTabletSite(5424);
const tablet = (more = {}) => site.device({ viewport: TABLET, hasTouch: true, ...more });
const [owner, cashier, calm] = await Promise.all([tablet(), tablet(), tablet({ reducedMotion: 'reduce' })]);
const { t } = owner;
await Promise.all([owner.open(), cashier.open(), calm.open()]);
await Promise.all([owner.signIn('sari', OWNER_PIN), cashier.signIn('dedi'), calm.signIn('dedi')]);
const button = (d: Device, name: string) => d.page.getByRole('button', { name, exact: true });
const item = (d: Device, name: string) => d.page.getByRole('navigation', { name: t.settings.groups.label }).getByRole('link', { name });
const panel = (d: Device, title: string) => d.page.locator('.split-panel').getByRole('heading', { level: 2, name: title, exact: true });
const group = (d: Device, name: string) => d.page.getByRole('navigation', { name: t.settings.groups.label }).getByRole('button', { name });
const turn = (d: Device, width: number, height: number) => d.page.setViewportSize({ width, height });
const at = (d: Device, route: string) => d.page.waitForURL((url) => url.hash === `#${route}`);
/** Pelanggan contoh, lalu satu ketukan per layanan yang disebut. Layanan kiloan bertambah setengah kilo tiap ketukan. */
const fill = async (d: Device, who: string, services: string[]) => {
  await d.go('/new');
  await d.page.getByRole('combobox').first().fill(who);
  await d.page.getByRole('option').first().click();
  for (const name of services) await button(d, t.orderForm.more(name)).click();
};
const total = (d: Device, amount: string) => d.page.locator('.sum-total dd', { hasText: new RegExp(`^${amount.replace(/\./g, '\\.')}$`) }).waitFor();
const inView = async (d: Device, name: string) => {
  const box = (await button(d, name).boundingBox())!;
  return box.y >= 0 && box.y + box.height <= d.page.viewportSize()!.height;
};
/** Menyimpan, lalu mengembalikan id pesanannya dari alamat. */
const save = async (d: Device, label: string) => {
  await button(d, label).click();
  await d.page.waitForURL(/#\/order\//);
  return d.page.url().split('/').pop()!;
};
const stored = (id: string) => db.order.findUniqueOrThrow({ where: { id }, include: { payments: true } });
const paidOf = (order: Awaited<ReturnType<typeof stored>>) => order.payments.reduce((sum, p) => sum + p.amount, 0);

const settings = async () => {
  const { page } = owner;
  await step('Pengaturan: alamat dalam, tombol kembali, dan muat ulang membuka rincian yang sama', async () => {
    await owner.go('/settings/qris');
    await panel(owner, t.qris.title).waitFor();
    assert.equal(await item(owner, t.qris.title).getAttribute('aria-current'), 'page');
    assert.equal(await group(owner, t.settings.groups.shop).getAttribute('aria-expanded'), 'true');
    await item(owner, t.whatsapp.title).click();
    await panel(owner, t.whatsapp.title).waitFor();
    await page.goBack();
    await panel(owner, t.qris.title).waitFor();
    await page.goForward();
    await panel(owner, t.whatsapp.title).waitFor();
    await page.reload();
    await panel(owner, t.whatsapp.title).waitFor();
    await group(owner, t.settings.groups.work).click();
    await item(owner, t.settings.services).click();
    await panel(owner, t.settings.services).waitFor();
    // Hanya satu kategori yang terbuka, dan yang memuat halaman ini.
    assert.equal(await group(owner, t.settings.groups.shop).getAttribute('aria-expanded'), 'false');
    assert.equal(await group(owner, t.settings.groups.work).getAttribute('aria-expanded'), 'true');
    // Menu utama membuka rincian pertama tanpa menjebak tombol kembali.
    await owner.go('/board');
    await page.locator('.stage-grid').waitFor();
    await page.getByRole('navigation', { name: t.app.mainMenu }).getByRole('link', { name: t.nav.settings }).click();
    await at(owner, '/settings/shop');
    await page.goBack();
    await page.locator('.stage-grid').waitFor();
  });
  await step('Pengaturan: isian yang belum disimpan ditanya dulu, dan tetap ada saat layar diputar', async () => {
    await owner.go('/settings/shop');
    const name = page.getByLabel(t.profile.shopName, { exact: true });
    await name.fill('Laundry Baru Sekali');
    await turn(owner, 768, 1024);
    await page.locator('.split').waitFor({ state: 'detached' });
    assert.equal(await name.inputValue(), 'Laundry Baru Sekali');
    await turn(owner, TABLET.width, TABLET.height);
    await page.locator('.split').waitFor();
    assert.equal(await name.inputValue(), 'Laundry Baru Sekali');
    await item(owner, t.qris.title).click();
    const ask = page.getByRole('dialog', { name: t.leave.title });
    await ask.waitFor();
    const cancel = ask.getByRole('button', { name: t.common.cancel });
    await page.waitForFunction((el) => el === document.activeElement, await cancel.elementHandle());
    await page.keyboard.press('Escape');
    await ask.waitFor({ state: 'hidden' });
    assert.equal(await name.inputValue(), 'Laundry Baru Sekali');
    await button(owner, t.common.save).click();
    await arrived(async () => (await db.shop.findUniqueOrThrow({ where: { id: 1 } })).name === 'Laundry Baru Sekali');
    // Tetap di rincian yang sama sesudah disimpan, dan tidak ada lagi yang ditanyakan.
    await panel(owner, t.settings.shop).waitFor();
    await page.waitForTimeout(400);
    await item(owner, t.qris.title).click();
    await panel(owner, t.qris.title).waitFor();
    // Aturan pelanggan yang tidak diubah pun boleh ditinggalkan begitu saja.
    await owner.go('/settings/rules');
    await panel(owner, t.rules.title).waitFor();
    await group(owner, t.settings.groups.shop).click();
    await item(owner, t.qris.title).click();
    await panel(owner, t.qris.title).waitFor();
  });
  await step('Pengaturan: mengganti QRIS aktif menunjukkan penerimanya, dan gambar yang gagal tidak menghapus QRIS lama', async () => {
    const qris = async () => (await db.shop.findUniqueOrThrow({ where: { id: 1 } })).qrisStatic;
    const [old, next] = [await qris(), sampleQris('Laundry Contoh', 'Kota Contoh')];
    const upload = async (buffer: Buffer) => page.getByTestId('qris-image').setInputFiles({ name: 'uji.png', mimeType: 'image/png', buffer });
    await owner.go('/settings/qris');
    await button(owner, t.qris.replace).waitFor();
    await upload(Buffer.from('bukan gambar'));
    await page.locator('.split-panel').getByText(t.qris.oldStays).waitFor();
    assert.deepEqual(await audit(owner, true), []);
    await upload(await QRCode.toBuffer(next, { width: 460 }));
    await page.locator('.split-panel').getByText('Kota Contoh', { exact: true }).waitFor();
    // Layar yang diputar tidak membuang gambar yang sedang diperiksa.
    await turn(owner, 768, 1024);
    await page.getByText('Kota Contoh', { exact: true }).waitFor();
    await turn(owner, TABLET.width, TABLET.height);
    await button(owner, t.qris.use).click();
    const ask = page.getByRole('dialog');
    await page.waitForFunction((el) => el === document.activeElement, await ask.getByRole('button', { name: t.common.cancel, exact: true }).elementHandle());
    await page.keyboard.press('Escape');
    await ask.waitFor({ state: 'hidden' });
    assert.equal(await qris(), old);
    await button(owner, t.qris.use).click();
    await ask.getByRole('button', { name: t.qris.use, exact: true }).click();
    await arrived(async () => (await qris()) === next);
    await button(owner, t.qris.replace).waitFor();
  });
  await step('Pengaturan: memutus WhatsApp selalu lewat konfirmasi yang fokusnya di Batal', async () => {
    await owner.go('/settings/whatsapp');
    const ask = page.getByRole('dialog');
    for (const close of ['Escape', 'latar'] as const) {
      await button(owner, t.whatsapp.disconnect).click();
      const cancel = ask.getByRole('button', { name: t.common.cancel, exact: true });
      await page.waitForFunction((el) => el === document.activeElement, await cancel.elementHandle());
      if (close === 'Escape') await page.keyboard.press('Escape');
      else await page.mouse.click(4, 4);
      await ask.waitFor({ state: 'hidden' });
    }
    assert.equal(wa.slots.get('washee')?.state, 'logged_in');
  });
  await step('Pengaturan: WhatsApp diputus lalu disambungkan lagi di panel yang sama', async () => {
    await button(owner, t.whatsapp.disconnect).click();
    await page.getByRole('dialog').getByRole('button', { name: t.whatsapp.disconnect, exact: true }).click();
    await button(owner, t.whatsapp.connect).click();
    await page.getByLabel(t.profile.phone).fill('081200000000');
    await button(owner, t.whatsapp.makeCode).click();
    await page.locator('.split-panel .wa-code').waitFor();
    assert.deepEqual(await audit(owner, true), []);
    await button(owner, t.whatsapp.useQr).click();
    await page.locator('.split-panel .wa-qr img').waitFor();
    // Status diperiksa berkala, jadi panelnya berganti sendiri begitu nomornya tertaut.
    wa.link();
    await page.locator('.wa-number').waitFor();
    await item(owner, t.whatsapp.title).getByText(t.whatsapp.connected).waitFor({ state: 'attached' });
  });
  await step('Pengaturan: tanpa gateway, WhatsApp tidak ada di daftar', async () => {
    (site.env as { gowa: unknown }).gowa = null;
    await site.stop();
    await site.start();
    await owner.go('/settings/shop');
    await page.reload();
    // Salinan di perangkat sempat tampil sebelum jawaban server datang.
    await item(owner, t.whatsapp.title).waitFor({ state: 'detached' });
    await item(owner, t.qris.title).waitFor();
    (site.env as { gowa: unknown }).gowa = wa.env;
    await site.stop();
    await site.start();
  });
  await step('Pengaturan: Tab berjalan dari menu, ke kategori, lalu ke rincian, dan fokusnya terlihat', async () => {
    await owner.go('/settings/tags');
    await page.reload();
    await panel(owner, t.look.tags).waitFor();
    const areas: string[] = [];
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab');
      const spot = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        const area = ['.land-side', '.cats', '.split-panel'].find((s) => el.closest(s));
        const style = getComputedStyle(el);
        const seen = style.outlineStyle !== 'none' || style.boxShadow !== 'none' || !!el.closest('.Mui-focusVisible, .MuiSwitch-root') || el.matches('.Mui-focusVisible');
        return area ? { area, seen, name: el.innerText || el.getAttribute('aria-label') } : null;
      });
      if (!spot) break;
      assert.ok(spot.seen, `fokus tidak terlihat: ${spot.name}`);
      if (areas.at(-1) !== spot.area) areas.push(spot.area);
    }
    assert.deepEqual(areas, ['.land-side', '.cats', '.split-panel']);
  });
};

const work = async () => {
  const { page } = cashier;
  await step('Admin hanya mendapat akun dan perangkat; alamat milik Owner ditolak', async () => {
    await cashier.go('/settings');
    await at(cashier, '/settings/language');
    const names = await page.getByRole('navigation', { name: t.settings.groups.label }).locator('.cat b').allInnerTexts();
    assert.deepEqual(names, [t.settings.groups.access, t.settings.groups.device]);
    for (const key of ['shop', 'qris', 'whatsapp', 'services', 'staff', 'rules']) {
      await cashier.go(`/settings/${key}`);
      await page.locator('.split-panel').getByText(t.settings.ownerOnly).waitFor();
      assert.equal(await page.locator(`.cats a[href="#/settings/${key}"]`).count(), 0);
    }
    await cashier.go('/');
    await page.locator('.radar').waitFor();
    assert.equal(await page.getByText(t.today.profit).count(), 0);
  });
  await step('Pesanan Baru: ringkasan dan tombolnya mengikuti isian, lalu tersimpan untuk ketiga cara bayar', async () => {
    await fill(cashier, 'Kak Nara', ['Cuci lipat', 'Cuci lipat']);
    await total(cashier, 'Rp6.000');
    await button(cashier, t.orderForm.more('Selimut')).click();
    await total(cashier, 'Rp26.000');
    const sum = page.getByRole('complementary', { name: t.orderForm.summary });
    assert.match(await sum.innerText(), /Kak Nara[\s\S]*1 kg Cuci lipat[\s\S]*1 pcs Selimut/);
    await button(cashier, t.speeds.express).click();
    await total(cashier, 'Rp40.000');
    await button(cashier, t.speeds.regular).click();
    await button(cashier, t.orderForm.less('Selimut')).click();
    await total(cashier, 'Rp6.000');
    assert.ok(await inView(cashier, t.orderForm.saveNew));

    const later = await save(cashier, t.orderForm.saveNew);
    await arrived(async () => !!(await db.order.findUnique({ where: { id: later } })));
    assert.deepEqual([(await stored(later)).total, (await stored(later)).payments.length], [6_000, 0]);

    await fill(cashier, 'Kak Nara', ['Cuci lipat', 'Cuci lipat']);
    await button(cashier, t.payMethods.qris).click();
    await button(cashier, t.orderForm.payNow).click();
    const qris = await save(cashier, t.orderForm.saveQr);
    await page.getByText(t.saved.scan).first().waitFor();
    assert.equal((await stored(qris)).payments.length, 0);
    await button(cashier, t.saved.moneyIn).click();
    await arrived(async () => paidOf(await stored(qris)) === 6_000);
    assert.equal((await stored(qris)).payments[0].method, 'qris');

    await fill(cashier, 'Kak Nara', ['Cuci lipat', 'Cuci lipat']);
    await button(cashier, t.payMethods.cash).click();
    await button(cashier, t.orderForm.payNow).click();
    const cash = await save(cashier, t.orderForm.savePay);
    await button(cashier, t.pay.record('Rp6.000')).click();
    await arrived(async () => paidOf(await stored(cash)) === 6_000);
    assert.equal((await stored(cash)).payments[0].method, 'cash');
  });
  await step('Pesanan Baru: yang belum lengkap ditunjukkan di bagiannya, tidak tersimpan', async () => {
    const before = await db.order.count();
    await cashier.go('/');
    await cashier.go('/new');
    await button(cashier, t.orderForm.saveNew).click();
    await page.locator('.part[data-problem]').getByText(t.orderForm.errCustomer).waitFor();
    assert.match(page.url(), /#\/new$/);
    assert.equal(await db.order.count(), before);
  });
  await step('Dari pesanan baru sampai diambil: papan, tagihan, dan pembayarannya', async () => {
    await fill(cashier, 'Mas Raka', ['Setrika saja', 'Setrika saja']);
    const id = await save(cashier, t.orderForm.saveNew);
    await arrived(async () => !!(await db.order.findUnique({ where: { id } })));
    const card = (stage: string) => page.locator(`.stage-grid [data-stage=${stage}] [data-card="${id}"]`);
    await cashier.go('/board');
    await card('received').locator('.tag-move button').focus();
    await page.keyboard.press('Enter');
    await card('ready').waitFor();
    // Kartu yang pindah tetap memegang fokus, jadi langkah berikutnya bisa ditekan lagi dari papan ketik.
    await page.waitForFunction((key) => document.activeElement?.closest<HTMLElement>('[data-card]')?.dataset.card === key, id);
    await arrived(async () => (await stored(id)).stage === 'ready');
    await card('ready').locator('.tag-move button').click();
    await page.getByRole('dialog', { name: t.order.collect('Rp5.000') }).waitFor();
    assert.deepEqual(await audit(cashier, true), []);
    await page.getByRole('dialog').getByRole('button', { name: t.payMethods.cash }).click();
    await button(cashier, t.pay.record('Rp5.000')).click();
    await card('picked_up').waitFor();
    await arrived(async () => (await stored(id)).stage === 'picked_up' && paidOf(await stored(id)) === 5_000);
  });
  await step('Layar diputar di tengah mengisi: pelanggan baru, layanan, catatan, dan cara bayar tetap ada', async () => {
    await cashier.go('/');
    await cashier.go('/new');
    // Baru namanya yang diketik saat layar menyempit ke formulir tiga langkah, lalu nomornya diisi di lembar langkah itu.
    await button(cashier, t.orderForm.newCustomer).click();
    const name = page.getByLabel(t.orderForm.name, { exact: true });
    const phone = page.getByLabel(t.orderForm.phone);
    await name.fill('Tamu Putar');
    await turn(cashier, 600, 960);
    await page.locator('.order').waitFor({ state: 'detached' });
    assert.equal(await name.inputValue(), 'Tamu Putar');
    await phone.fill('081277778888');
    await turn(cashier, TABLET.width, TABLET.height);
    await page.locator('.order').waitFor();
    assert.deepEqual([await name.inputValue(), (await phone.inputValue()).replace(/\D/g, '')], ['Tamu Putar', '081277778888']);
    await button(cashier, t.orderForm.more('Bed cover')).click();
    await page.getByRole('button', { name: t.orderForm.extras }).click();
    await page.getByLabel(t.orderForm.noteLabel).fill('Jangan diperas');
    await button(cashier, t.orderForm.extrasDone).click();
    await button(cashier, t.payMethods.qris).click();
    await button(cashier, t.orderForm.payNow).click();
    // Tablet tegak: satu halaman. 600 px: formulir tiga langkah, seperti di HP.
    for (const [width, height] of [[768, 1024], [TABLET.width, TABLET.height], [600, 960], [TABLET.width, TABLET.height]]) {
      await turn(cashier, width, height);
      await page.waitForTimeout(250);
    }
    await total(cashier, 'Rp30.000');
    assert.equal(await name.inputValue(), 'Tamu Putar');
    const id = await save(cashier, t.orderForm.saveQr);
    await arrived(async () => !!(await db.order.findUnique({ where: { id } })));
    const order = await db.order.findUniqueOrThrow({ where: { id }, include: { customer: true } });
    assert.deepEqual([order.customer.name, order.note, order.total], ['Tamu Putar', 'Jangan diperas', 30_000]);
  });
};

const quiet = async () => {
  const { page } = calm;
  await step('prefers-reduced-motion: kartu pindah dan panel berganti tanpa gerakan', async () => {
    await page.evaluate(() => {
      const moves: string[] = [];
      Object.assign(window, { moves });
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (...args) {
        moves.push(this.className);
        return animate.apply(this, args);
      };
    });
    await calm.go('/board');
    const first = page.locator('.stage-grid [data-stage=received] [data-card]').first();
    const id = await first.getAttribute('data-card');
    await first.locator('.tag-move button').click();
    await page.locator(`.stage-grid [data-stage=ready] [data-card="${id}"]`).waitFor();
    await calm.go('/settings/language');
    await panel(calm, t.common.language).waitFor();
    const left = await page.evaluate(() => [...(window as unknown as { moves: string[] }).moves, ...document.getAnimations().map((a) => (a as CSSAnimation).animationName)]);
    assert.deepEqual(left, []);
  });
  await step('Offline: tombolnya mengatakan disimpan di perangkat, kodenya sementara, lalu terkirim sendiri', async () => {
    await calm.go('/');
    await fill(calm, 'Pak Bima', ['Boneka']);
    await calm.context.setOffline(true);
    await page.getByText(t.sync.offlineTitle).first().waitFor();
    await page.getByText(t.orderForm.tagLater).waitFor();
    await page.evaluate(() => scrollTo(0, 0));
    // Pita sambungan tidak boleh mendorong tombol utamanya keluar dari layar.
    assert.ok(await inView(calm, t.orderForm.saveHere));
    assert.deepEqual(await audit(calm, true), []);
    const id = await save(calm, t.orderForm.saveHere);
    await page.getByText(t.saved.here).waitFor();
    assert.equal(await db.order.findUnique({ where: { id } }), null);
    await calm.go('/board');
    await page.locator(`[data-card="${id}"]`).waitFor();
    await calm.context.setOffline(false);
    await arrived(async () => ((await db.order.findUnique({ where: { id } }))?.tagNo ?? 0) > 0);
  });
};

// Kasir memakai server yang sama, jadi bagian yang mematikan server dijalankan terpisah sesudahnya.
await Promise.all([work(), quiet()]);
await settings();
await site.close();
await wa.close();
finish('tablet mendatar', site, owner, cashier, calm);

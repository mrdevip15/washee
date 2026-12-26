/** Dua perangkat mengubah hal yang sama. Tidak ada yang hilang diam-diam, dan uang yang diterima selalu punya jejak. */
import assert from 'node:assert/strict';
import { arrived, DESKTOP, finish, startSite, step } from './site';

const site = await startSite(5412);
const { db } = site;
const [dedi, sari] = await Promise.all([site.device(), site.device({ viewport: DESKTOP })]);
await dedi.open();
await sari.open();
await dedi.signIn('dedi');
await sari.signIn('sari');
await dedi.readyOffline();
const { t } = dedi;

const offline = async () => {
  await dedi.context.setOffline(true);
  await dedi.page.getByText(/^Tanpa sambungan/).first().waitFor();
};
const online = async () => {
  await dedi.context.setOffline(false);
  await dedi.page.evaluate(() => window.dispatchEvent(new Event('online')));
};
const sync = (device: typeof dedi) => device.page.evaluate(() => window.dispatchEvent(new Event('online')));
const byStage = (stage: 'received' | 'ironing' | 'ready', name: string) => db.order.findFirstOrThrow({ where: { stage, cancelledAt: null, customer: { name: `${name} (contoh)` } } });
const editNote = async (device: typeof dedi, id: string, note: string) => {
  await device.go(`/edit/${id}`);
  await device.page.getByLabel(t.orderForm.noteLabel).fill(note);
  await device.page.getByRole('button', { name: t.orderForm.saveEdit }).click();
  await device.page.waitForURL(new RegExp(`#/order/${id}`));
};
const openCheck = async () => {
  await dedi.page.locator('.status-alert').waitFor();
  await dedi.go('/sync');
  await dedi.page.getByRole('heading', { name: t.sync.checkTitle(1) }).waitFor();
};
const resolved = () => dedi.page.getByText(t.sync.statusDone).waitFor();

const melati = await byStage('ironing', 'Bu Melati');
await step('dua ubahan pada pesanan yang sama: kedua versi tampil, lalu versi HP dipilih', async () => {
  await offline();
  await editNote(dedi, melati.id, 'Versi Dedi');
  await editNote(sari, melati.id, 'Versi Sari');
  await online();
  await openCheck();
  const card = dedi.page.getByRole('article');
  await card.getByText('Versi Dedi').waitFor();
  await card.getByText('Versi Sari').waitFor();
  await dedi.shoot('bentrok-1-dua-versi-ubahan');
  assert.equal((await db.order.findUniqueOrThrow({ where: { id: melati.id } })).note, 'Versi Sari');
  await card.getByRole('button', { name: t.sync.useMine }).click();
  await resolved();
  assert.equal((await db.order.findUniqueOrThrow({ where: { id: melati.id } })).note, 'Versi Dedi');
});

await step('bentrok berikutnya: versi server dipertahankan setelah ditanya', async () => {
  await offline();
  await editNote(dedi, melati.id, 'Tidak jadi dipakai');
  await sync(sari);
  await sari.page.getByText('Versi Dedi').first().waitFor();
  await editNote(sari, melati.id, 'Versi Sari 2');
  await online();
  await openCheck();
  await dedi.page.getByRole('button', { name: t.sync.useServer }).click();
  await dedi.page.getByRole('dialog').getByRole('button', { name: t.sync.useServer }).click();
  await resolved();
  assert.equal((await db.order.findUniqueOrThrow({ where: { id: melati.id } })).note, 'Versi Sari 2');
});

const pay = async (device: typeof dedi, id: string, amount: string) => {
  await device.go(`/order/${id}`);
  await device.page.getByRole('button', { name: t.order.pay(amount) }).click();
  await device.page.getByRole('button', { name: t.pay.record(amount) }).click();
  await device.page.getByRole('dialog').waitFor({ state: 'hidden' });
};
const raka = await byStage('ironing', 'Mas Raka');
await step('dibayar di dua HP: uang kedua tetap bisa dicatat, lalu dikembalikan', async () => {
  await offline();
  await pay(dedi, raka.id, 'Rp51.000');
  await pay(sari, raka.id, 'Rp51.000');
  await online();
  await openCheck();
  await dedi.page.getByText(t.sync.payTooMuch('Rp51.000')).waitFor();
  await dedi.shoot('bentrok-2-dibayar-dua-kali');
  await dedi.page.getByRole('button', { name: t.sync.recordExcess('Rp51.000', 'Rp51.000') }).click();
  await resolved();
  assert.equal(await db.payment.count({ where: { orderId: raka.id } }), 2);
  await dedi.go(`/order/${raka.id}`);
  await dedi.page.getByRole('button', { name: t.refund.action('Rp51.000') }).click();
  await dedi.page.getByRole('button', { name: t.refund.record('Rp51.000') }).click();
  await dedi.page.getByRole('dialog').waitFor({ state: 'hidden' });
  const refunds = await db.refund.findMany({ where: { orderId: raka.id } });
  assert.deepEqual(refunds.map((r) => r.amount), [51_000]);
  await dedi.page.getByText(t.order.fullyPaid).first().waitFor();
});

const surya = await byStage('received', 'Pak Surya');
await step('uang yang ternyata tidak berpindah: tidak dicatat, tetapi meninggalkan jejak', async () => {
  await offline();
  await pay(dedi, surya.id, 'Rp48.000');
  await pay(sari, surya.id, 'Rp48.000');
  await online();
  await openCheck();
  await dedi.page.getByRole('button', { name: t.sync.dropMoney }).click();
  await dedi.page.getByRole('dialog').getByRole('button', { name: t.sync.dropMoney }).click();
  await resolved();
  assert.equal(await db.payment.count({ where: { orderId: surya.id } }), 1);
  await dedi.go(`/order/${surya.id}`);
  await dedi.page.getByText(t.events.moneyDropped.payment(t.payMethods.cash, 'Rp48.000')).waitFor();
});

/** Menahan kiriman uang dari HP Sari, seperti sambungan yang sedang lambat. */
const holdMoney = async () => {
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await sari.context.route(/\/(payments|refunds)$/, async (route) => {
    await held;
    await route.continue();
  });
  return async () => {
    release();
    await sari.context.unrouteAll({ behavior: 'wait' });
  };
};
const bima = await byStage('ready', 'Pak Bima');
await step('server belum menjawab: lembar uang tetap terbuka, dan penolakannya tampil di sana', async () => {
  const { page } = sari;
  const sheet = page.getByRole('dialog');
  let release = await holdMoney();
  await sari.go(`/order/${bima.id}`);
  await page.getByRole('button', { name: t.order.pay('Rp60.000') }).click();
  await page.getByRole('button', { name: t.pay.record('Rp60.000') }).click();
  // Halaman di belakangnya sudah menghitung uang ini, tetapi server belum menerimanya.
  await page.getByText(t.order.fullyPaid).first().waitFor();
  await pay(dedi, bima.id, 'Rp60.000');
  assert.ok(await sheet.getByLabel(t.pay.amount).isVisible());
  assert.equal(await sheet.getByText(t.pay.tooMuch).count(), 0);
  await sari.shoot('bentrok-3-menunggu-jawaban-server');
  await release();
  await page.getByText(t.errors.PAYMENT_TOO_LARGE).waitFor();
  await sheet.waitFor({ state: 'hidden' });
  await page.getByText(t.order.fullyPaid).first().waitFor();
  const by = await db.payment.findMany({ where: { orderId: bima.id }, include: { account: true } });
  assert.deepEqual(by.map((p) => [p.amount, p.account.name]), [[60_000, 'Dedi']]);

  release = await holdMoney();
  await page.getByRole('button', { name: t.refund.open }).click();
  await sheet.getByLabel(t.refund.amount).fill('60000');
  await page.getByRole('button', { name: t.refund.record('Rp60.000') }).click();
  await page.getByText(t.order.pay('Rp60.000')).waitFor();
  assert.ok(await sheet.getByLabel(t.refund.amount).isVisible());
  await release();
  await sheet.waitFor({ state: 'hidden' });
  assert.equal(await db.refund.count({ where: { orderId: bima.id } }), 1);
});

const damar = await byStage('received', 'Kak Damar');
await step('tahap dipindah di dua HP: tidak mundur diam-diam', async () => {
  await offline();
  await dedi.go(`/order/${damar.id}`);
  await dedi.page.getByRole('button', { name: t.order.markAs(t.stages.washing) }).click();
  await dedi.page.getByText(t.events.stageChanged(t.stages.washing)).waitFor();
  await sari.go(`/order/${damar.id}`);
  for (const stage of ['washing', 'drying'] as const) {
    await sari.page.getByRole('button', { name: t.order.markAs(t.stages[stage]) }).click();
    await sari.page.getByText(t.events.stageChanged(t.stages[stage])).waitFor();
  }
  await arrived(async () => (await db.order.findUniqueOrThrow({ where: { id: damar.id } })).stage === 'drying');
  await online();
  await openCheck();
  await dedi.page.getByRole('button', { name: t.sync.keepStage(t.stages.drying) }).click();
  await resolved();
  assert.equal((await db.order.findUniqueOrThrow({ where: { id: damar.id } })).stage, 'drying');
});

const newOrder = async (device: typeof dedi, name: string, times: number) => {
  await device.go('/new');
  await device.page.getByRole('button', { name: t.orderForm.newCustomer }).click();
  await device.page.getByLabel(t.orderForm.name, { exact: true }).fill(`${name} (contoh)`);
  await device.page.getByLabel(t.orderForm.phone).fill('0800-0000-0031');
  for (let i = 0; i < times; i++) await device.page.getByRole('button', { name: t.orderForm.more('Cuci setrika') }).click();
  await device.page.getByRole('button', { name: t.payMethods.cash }).click();
  await device.page.getByRole('button', { name: t.orderForm.saveNew }).click();
  await device.page.waitForURL(/#\/order\//);
  return device.page.url().split('/').pop()!;
};
await step('harga naik saat HP offline: pesanan disimpan dengan harga yang disepakati', async () => {
  await offline();
  const id = await newOrder(dedi, 'Bu Anggrek', 2);
  await sari.go('/settings/services');
  await sari.page.getByRole('button', { name: t.service.edit('Cuci setrika') }).click();
  await sari.page.getByLabel(t.service.regular).fill('9000');
  await sari.page.getByRole('dialog').getByRole('button', { name: t.common.save }).click();
  await sari.page.getByText(/Rp9\.000\/kg/).waitFor();
  await online();
  await openCheck();
  await dedi.page.getByText(t.sync.newPrice('Rp9.000')).waitFor();
  await dedi.page.getByRole('button', { name: t.sync.keepPrice('Rp8.000') }).click();
  await resolved();
  const order = await db.order.findUniqueOrThrow({ where: { id }, include: { payments: true } });
  assert.deepEqual([order.total, order.payments[0].amount], [8_000, 8_000]);
});

await step('dua HP membuat pesanan bersamaan: nomor tag berbeda dan saling terlihat', async () => {
  const ids = await Promise.all([newOrder(dedi, 'Bu Seruni', 2), newOrder(sari, 'Pak Cemara', 2)]);
  const orders = await db.order.findMany({ where: { id: { in: ids } } });
  assert.equal(new Set(orders.map((o) => o.tagNo)).size, 2);
  await sync(dedi);
  await dedi.go('/board');
  await dedi.page.getByLabel(t.board.search).fill('cemara');
  await dedi.page.getByText('Pak Cemara (contoh)').waitFor();
});

await step('akun dinonaktifkan saat HP offline: data toko dihapus dari HP, antreannya tidak', async () => {
  await dedi.go(`/order/${damar.id}`);
  await offline();
  await dedi.page.getByRole('button', { name: t.order.markAs(t.stages.ironing) }).click();
  await dedi.page.getByText(t.sync.barOfflineWaiting(1)).waitFor();
  await sari.go('/settings/staff');
  await sari.page.getByRole('button', { name: `${t.staff.deactivate} Dedi` }).click();
  await sari.page.getByRole('dialog', { name: t.staff.deactivateTitle('Dedi') }).getByRole('button', { name: t.staff.deactivate }).click();
  await sari.page.getByText(t.staff.inactive).first().waitFor();
  await online();
  await dedi.page.getByText(t.login.unsent(1, 'Dedi')).waitFor();
  const left = await dedi.page.evaluate(
    () =>
      new Promise<number[]>((resolve) => {
        const open = indexedDB.open('tag-laundry');
        open.onsuccess = () => {
          const tx = open.result.transaction(['orders', 'customers', 'ops']);
          const counts = ['orders', 'customers', 'ops'].map((n) => tx.objectStore(n).count());
          tx.oncomplete = () => (open.result.close(), resolve(counts.map((c) => c.result)));
        };
      }),
  );
  assert.deepEqual(left, [0, 0, 1]);
});

await site.close();
finish('dua perangkat', site, dedi, sari);

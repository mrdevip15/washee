/**
 * Semua layar di 360 px dan desktop, dua bahasa, Owner dan Admin: tanpa geser samping, target sentuh cukup besar,
 * semua tombol punya nama. SHOTS=folder menyimpan gambarnya.
 */
import assert from 'node:assert/strict';
import { DICTIONARIES } from '../../shared/i18n';
import type { Lang } from '../../shared/domain';
import { audit, leave, press, visit, type Shot } from './gallery';
import { DESKTOP, finish, PHONE, startSite, step, type Device } from './site';

const site = await startSite(5414);
const { db } = site;
const find = (name: string, stage: 'ready' | 'ironing' | 'washing' | 'received') => db.order.findFirstOrThrow({ where: { stage, cancelledAt: null, customer: { name: `${name} (contoh)` } } });
const ready = await find('Pak Bima', 'ready');
const photo = await find('Mbak Tiara', 'washing');
const cancelled = await db.order.findFirstOrThrow({ where: { cancelledAt: { not: null }, refunds: { none: {} } } });
const offlineBorn = await find('Pak Surya', 'received');

const onPhone = (d: Device) => d.page.viewportSize()!.width < 700;
const washing = (d: Device) => (d.lang === 'id' ? 'Cuci setrika' : 'Wash & iron');
/** Dari daftar layanan ke langkah bayar; di layar lebar semuanya satu halaman. */
const pickService = async (d: Device) => {
  const { page, t } = d;
  if (onPhone(d)) await page.getByRole('button', { name: /^Bu Melati/ }).first().click();
  await page.getByRole('button', { name: t.orderForm.more(washing(d)) }).click();
};

/** Di HP fotonya ada di lembar "Riwayat dan foto". */
const showPhoto = async (d: Device) => {
  if (onPhone(d)) await press((x) => x.t.order.historyPhotos)(d);
  await d.page.waitForFunction(() => (document.querySelector<HTMLImageElement>('.photo-button img')?.naturalWidth ?? 0) > 0);
};
const month = new Date().toISOString().slice(0, 7);
const shared: Shot[] = [
  { name: 'hari-ini', route: '/' },
  { name: 'papan', route: '/board' },
  { name: 'papan-cari', route: '/board', act: async (d) => (await d.page.getByLabel(d.t.board.search).fill('bima'), await d.page.locator('a.tag').first().waitFor()) },
  { name: 'pelanggan', route: '/customers' },
  { name: 'pelanggan-riwayat', route: `/customers/${ready.customerId}` },
  { name: 'pesanan-baru', route: '/new' },
  { name: 'pesanan-baru-cucian', route: '/new', act: pickService, after: leave },
  { name: 'pesanan-baru-bayar', route: '/new', act: async (d) => (await pickService(d), onPhone(d) && (await d.page.getByRole('button', { name: d.t.orderForm.toPay }).click()), await d.page.getByRole('button', { name: d.t.payMethods.qris }).click()), after: leave },
  { name: 'pesanan-siap', route: `/order/${ready.id}` },
  { name: 'pesanan-foto', route: `/order/${photo.id}`, act: showPhoto },
  { name: 'foto-besar', route: `/order/${photo.id}`, act: async (d) => (await showPhoto(d), await d.page.locator('.photo-button').first().click(), await d.page.getByRole('dialog').last().waitFor(), await d.page.mouse.move(0, 0), await d.page.waitForTimeout(400)) },
  { name: 'pesanan-offline', route: `/order/${offlineBorn.id}` },
  { name: 'pesanan-batal', route: `/order/${cancelled.id}` },
  { name: 'ubah', route: `/edit/${photo.id}` },
  { name: 'bayar', route: `/order/${ready.id}`, act: press((d) => d.t.order.pay(d.lang === 'id' ? 'Rp60.000' : 'Rp60,000')) },
  { name: 'pengembalian', route: `/order/${cancelled.id}`, act: press((d) => d.t.refund.action(d.lang === 'id' ? 'Rp10.000' : 'Rp10,000')) },
  { name: 'pesan-siap', route: `/order/${ready.id}`, act: press((d) => d.t.contact.byWhatsApp) },
  { name: 'nota', route: `/order/${ready.id}`, act: press((d) => d.t.order.sendNote) },
  { name: 'batalkan', route: `/order/${ready.id}`, act: press((d) => d.t.order.cancel) },
  { name: 'pengeluaran', route: '/money/expenses' },
  { name: 'pengeluaran-baru', route: '/money/expenses', act: press((d) => d.t.expense.add) },
  { name: 'piutang', route: '/money/owed' },
  { name: 'stok', route: '/money/stock' },
  { name: 'stok-baru', route: '/money/stock', act: press((d) => d.t.stock.add) },
  { name: 'stok-rincian', route: '/money/stock', act: async (d) => (await d.page.locator('.supply-open').first().click(), await d.page.getByRole('dialog').waitFor(), await d.page.waitForTimeout(250)) },
  { name: 'stok-masuk', route: '/money/stock', act: async (d) => (await d.page.locator('.supply').first().getByRole('button').last().click(), await d.page.getByRole('dialog').waitFor(), await d.page.waitForTimeout(250)) },
  { name: 'sinkronisasi', route: '/sync' },
  { name: 'pengaturan', route: '/settings' },
];
const ownerOnly: Shot[] = [
  { name: 'laporan-harian', route: '/money/report' },
  { name: 'laporan-bulanan', route: `/money/report/${month}` },
  { name: 'pengeluaran-jejak', route: '/money/expenses', act: async (d) => (await d.page.getByRole('button', { name: /Pewangi/ }).first().click(), await d.page.getByRole('dialog').waitFor(), await d.page.waitForTimeout(250)) },
  { name: 'pengaturan-layanan', route: '/settings/services' },
  { name: 'pengaturan-staf', route: '/settings/staff' },
  { name: 'pengaturan-tag', route: '/settings/tags' },
  { name: 'pengaturan-stiker', route: '/settings/sticker' },
  { name: 'pengaturan-tahap', route: '/settings/stages' },
  { name: 'laporan-rincian', route: `/money/detail/${month}` },
];

const make = (lang: Lang, phone: boolean) => site.device({ lang, viewport: phone ? PHONE : DESKTOP });
const probe = await make('id', true);
await probe.open();
await step('pemeriksanya memang menangkap tombol kecil, tombol tanpa nama, dan geser samping', async () => {
  await probe.page.getByRole('heading', { level: 1 }).waitFor();
  await probe.page.evaluate(() => document.body.insertAdjacentHTML('beforeend', '<button style="width:20px;height:20px"></button><div style="width:900px;height:1px"></div><img src="/x.webp">'));
  const found = (await audit(probe, true)).join('\n');
  for (const problem of ['geser samping', 'tanpa nama', 'target kecil 20x20', 'gambar tanpa alt']) assert.ok(found.includes(problem), `${problem} tidak tertangkap: ${found}`);
});
await probe.context.close();

const devices = await Promise.all([make('id', true), make('en', true), make('id', false), make('en', false)]);
await Promise.all([
  visit(devices[0], 'sari', [...shared, ...ownerOnly], '360-id-owner', true),
  visit(devices[1], 'dedi', shared, '360-en-admin', true),
  visit(devices[2], 'dedi', shared, 'desktop-id-admin', false),
  visit(devices[3], 'sari', [...shared, ...ownerOnly], 'desktop-en-owner', false),
]);

await step('Admin: tidak ada laporan, laba, maupun pengaturan toko; alamatnya pun ditolak', async () => {
  const admin = devices[2];
  const t = DICTIONARIES.id;
  await admin.go('/');
  await admin.page.getByRole('heading', { level: 1, name: t.today.title }).waitFor();
  assert.equal(await admin.page.getByText(t.today.profit).count(), 0);
  await admin.go('/money');
  await admin.page.getByText(t.expense.ownOnly).waitFor();
  assert.equal(await admin.page.getByRole('link', { name: t.money.report }).count(), 0);
  assert.equal(await admin.page.getByText('Sewa kios').count(), 0);
  await admin.go('/money/report');
  await admin.page.getByText(t.settings.ownerOnly).waitFor();
  await admin.go('/settings/staff');
  await admin.page.getByText(t.settings.ownerOnly).waitFor();
  const branch = await db.branch.findFirstOrThrow();
  const status = await admin.page.evaluate((id) => fetch(`/api/branches/${id}/reports?from=2026-12-01&to=2026-12-26`).then((r) => r.status), branch.id);
  assert.equal(status, 403);
});

await site.close();
finish('layar', site, ...devices);

/**
 * Semua layar di 360 px dan desktop, dua bahasa, Owner dan Admin: tanpa geser samping, target sentuh cukup besar,
 * semua tombol punya nama. SHOTS=folder menyimpan gambarnya.
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import { DICTIONARIES } from '../../shared/i18n';
import type { Lang } from '../../shared/domain';
import { DESKTOP, finish, PHONE, startSite, step, type Device, type Who } from './site';

const out = process.env.SHOTS;
const site = await startSite(5414);
const { db } = site;
const find = (name: string, stage: 'ready' | 'ironing' | 'washing' | 'received') => db.order.findFirstOrThrow({ where: { stage, cancelledAt: null, customer: { name: `${name} (contoh)` } } });
const ready = await find('Pak Bima', 'ready');
const photo = await find('Mbak Tiara', 'washing');
const cancelled = await db.order.findFirstOrThrow({ where: { cancelledAt: { not: null }, refunds: { none: {} } } });
const offlineBorn = await find('Pak Surya', 'received');

/** Yang dilihat orang di layar ini: tombol tanpa nama, target terlalu kecil, dan isi yang keluar dari layar. */
const audit = (device: Device, touch: boolean) =>
  device.page.evaluate(({ touch, width }) => {
    const top = document.querySelector('.MuiDialog-root:last-of-type') ?? document.body;
    const shown = (el: Element) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
    };
    const nameOf = (el: Element) => (el.getAttribute('aria-label') || (el as HTMLElement).innerText || el.querySelector('img')?.alt || (el as HTMLInputElement).labels?.[0]?.textContent || el.getAttribute('aria-labelledby') || '').trim();
    const found: string[] = [];
    // Bukan window.innerWidth: di HP angka itu ikut melebar bersama isi yang kelebaran.
    if (document.documentElement.scrollWidth > width) found.push(`geser samping ${document.documentElement.scrollWidth} > ${width}`);
    for (const el of top.querySelectorAll('button, a, [role=button], [role=combobox]')) {
      if (!shown(el)) continue;
      if (!nameOf(el)) found.push(`tanpa nama: ${el.outerHTML.slice(0, 120)}`);
      const r = el.getBoundingClientRect();
      // Tombol kecil di dalam kolom isian (buka daftar, kosongkan) menempel pada kolom yang tingginya sendiri cukup.
      if (touch && !el.closest('.MuiInputBase-root, .MuiAlert-action') && (r.height < 47.5 || r.width < 44)) found.push(`target kecil ${Math.round(r.width)}x${Math.round(r.height)}: ${nameOf(el).slice(0, 40)}`);
      if (r.right > width + 1 && !el.closest('[style*="overflow"], .MuiChip-root') && touch) found.push(`keluar layar: ${nameOf(el).slice(0, 40)}`);
    }
    for (const img of top.querySelectorAll('img')) if (!img.hasAttribute('alt')) found.push(`gambar tanpa alt: ${img.src}`);
    return found;
  }, { touch, width: device.page.viewportSize()!.width });

interface Shot {
  name: string;
  route: string;
  /** Membuka lembar atau dialog sebelum diperiksa. */
  act?: (device: Device) => Promise<void>;
  who?: Who;
}
const press = (name: (d: Device) => string) => async (d: Device) => {
  await d.page.getByRole('button', { name: name(d) }).first().click();
  await d.page.getByRole('dialog').waitFor();
  await d.page.waitForTimeout(250);
};
const month = new Date().toISOString().slice(0, 7);
const shared: Shot[] = [
  { name: 'hari-ini', route: '/' },
  { name: 'papan', route: '/board' },
  { name: 'papan-cari', route: '/board', act: async (d) => (await d.page.getByLabel(d.t.board.search).fill('bima'), await d.page.locator('a.tag').first().waitFor()) },
  { name: 'pelanggan', route: '/customers' },
  { name: 'pelanggan-riwayat', route: `/customers/${ready.customerId}` },
  { name: 'pesanan-baru', route: '/new', act: async (d) => void (await d.page.getByRole('button', { name: d.t.orderForm.more(d.lang === 'id' ? 'Cuci setrika' : 'Wash & iron') }).click()) },
  { name: 'pesanan-siap', route: `/order/${ready.id}` },
  { name: 'pesanan-foto', route: `/order/${photo.id}`, act: async (d) => d.page.waitForFunction(() => (document.querySelector<HTMLImageElement>('.photo-button img')?.naturalWidth ?? 0) > 0).then(() => {}) },
  { name: 'foto-besar', route: `/order/${photo.id}`, act: async (d) => (await d.page.locator('.photo-button').click(), await d.page.getByRole('dialog').waitFor(), await d.page.waitForTimeout(400)) },
  { name: 'pesanan-offline', route: `/order/${offlineBorn.id}` },
  { name: 'pesanan-batal', route: `/order/${cancelled.id}` },
  { name: 'ubah', route: `/edit/${photo.id}` },
  { name: 'bayar', route: `/order/${ready.id}`, act: press((d) => d.t.order.pay(d.lang === 'id' ? 'Rp60.000' : 'Rp60,000')) },
  { name: 'pengembalian', route: `/order/${cancelled.id}`, act: press((d) => d.t.refund.action(d.lang === 'id' ? 'Rp10.000' : 'Rp10,000')) },
  { name: 'pesan-siap', route: `/order/${ready.id}`, act: press((d) => d.t.contact.ready) },
  { name: 'nota', route: `/order/${ready.id}`, act: press((d) => d.t.order.sendNote) },
  { name: 'batalkan', route: `/order/${ready.id}`, act: press((d) => d.t.order.cancel) },
  { name: 'pengeluaran', route: '/money/expenses' },
  { name: 'pengeluaran-baru', route: '/money/expenses', act: press((d) => d.t.expense.add) },
  { name: 'piutang', route: '/money/owed' },
  { name: 'sinkronisasi', route: '/sync' },
  { name: 'pengaturan', route: '/settings' },
];
const ownerOnly: Shot[] = [
  { name: 'laporan-harian', route: '/money/report' },
  { name: 'laporan-bulanan', route: `/money/report/${month}` },
  { name: 'pengeluaran-jejak', route: '/money/expenses', act: async (d) => (await d.page.getByRole('button', { name: /Pewangi/ }).first().click(), await d.page.getByRole('dialog').waitFor(), await d.page.waitForTimeout(250)) },
  { name: 'pengaturan-layanan', route: '/settings/services' },
  { name: 'pengaturan-staf', route: '/settings/staff' },
];

async function visit(device: Device, who: Who, prefix: string, touch: boolean) {
  await device.open();
  await step(`${prefix}: layar masuk`, async () => assert.deepEqual(await audit(device, touch), []));
  await device.signIn(who);
  for (const shot of [...shared, ...(who === 'sari' ? ownerOnly : [])]) {
    await step(`${prefix}: ${shot.name}`, async () => {
      // Lembar yang masih terbuka ditutup dengan memuat ulang alamatnya.
      if (await device.page.getByRole('dialog').count()) await device.page.keyboard.press('Escape');
      await device.go('/_');
      await device.go(shot.route);
      await device.page.getByRole('heading', { level: 1 }).first().waitFor();
      await device.page.waitForFunction(() => !document.querySelector('.MuiCircularProgress-root'));
      await shot.act?.(device);
      await device.page.waitForTimeout(150);
      const found = await audit(device, touch);
      if (out) {
        const dialog = await device.page.getByRole('dialog').count();
        await device.page.screenshot({ path: path.join(out, `${prefix}-${shot.name}.png`), fullPage: !dialog });
      }
      const leave = device.page.getByRole('button', { name: device.t.leave.confirm });
      if (shot.name === 'pesanan-baru') {
        await device.go('/');
        await leave.click();
      }
      assert.deepEqual(found, []);
    });
  }
}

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
  visit(devices[0], 'sari', '360-id-owner', true),
  visit(devices[1], 'dedi', '360-en-admin', true),
  visit(devices[2], 'dedi', 'desktop-id-admin', false),
  visit(devices[3], 'sari', 'desktop-en-owner', false),
]);

await step('Admin: tidak ada laporan, laba, maupun pengaturan toko; alamatnya pun ditolak', async () => {
  const admin = devices[2];
  const t = DICTIONARIES.id;
  await admin.go('/');
  await admin.page.getByRole('heading', { level: 1, name: t.today.title }).waitFor();
  assert.equal(await admin.page.getByText(t.today.money).count(), 0);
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

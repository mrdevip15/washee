/** Pemeriksa layar dan daftar layar yang dibuka satu per satu, dipakai beberapa berkas tes. */
import assert from 'node:assert/strict';
import { step, type Device, type Who } from './site';

/** Yang dilihat orang di layar ini: tombol tanpa nama atau tanpa keterangan, target terlalu kecil, dan isi yang keluar dari layar. */
export const audit = (device: Device, touch: boolean) =>
  device.page.evaluate(({ touch, width }) => {
    const top = document.querySelector('.MuiDialog-root:last-of-type') ?? document.body;
    const shown = (el: Element) => {
      // Isi details yang tertutup punya ukuran, tetapi tidak tampil.
      const folded = el.closest('details:not([open])');
      if (folded && !el.closest('summary')) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
    };
    const nameOf = (el: Element) => (el.getAttribute('aria-label') || (el as HTMLElement).innerText || el.querySelector('img')?.alt || (el as HTMLInputElement).labels?.[0]?.textContent || el.getAttribute('aria-labelledby') || '').trim();
    // Keterangan yang sedang tidak terbuka tersimpan di `title`; yang sedang terbuka ditunjuk aria-describedby.
    // Tombol yang baru saja dilewati penunjuk kehilangan atributnya sampai digambar lagi, jadi yang dibaca properti React-nya.
    const hasTip = (el: Element) => {
      const props = Object.entries(el).find(([key]) => key.startsWith('__reactProps$'))?.[1] as { title?: string } | undefined;
      return !!el.getAttribute('title') || el.hasAttribute('aria-describedby') || !!props?.title;
    };
    const found: string[] = [];
    // Bukan window.innerWidth: di HP angka itu ikut melebar bersama isi yang kelebaran.
    if (document.documentElement.scrollWidth > width) found.push(`geser samping ${document.documentElement.scrollWidth} > ${width}`);
    for (const el of top.querySelectorAll('button, a, [role=button], [role=combobox]')) {
      if (!shown(el)) continue;
      if (!nameOf(el)) found.push(`tanpa nama: ${el.outerHTML.slice(0, 120)}`);
      if (el.querySelector('.MuiButton-startIcon') && !el.matches(':disabled') && !hasTip(el)) found.push(`tombol berikon tanpa keterangan: ${nameOf(el).slice(0, 40)}`);
      const r = el.getBoundingClientRect();
      // Tombol kecil di dalam kolom isian (buka daftar, kosongkan) menempel pada kolom yang tingginya sendiri cukup.
      if (touch && !el.closest('.MuiInputBase-root, .MuiAlert-action') && (r.height < 47.5 || r.width < 44)) found.push(`target kecil ${Math.round(r.width)}x${Math.round(r.height)}: ${nameOf(el).slice(0, 40)}`);
      if (r.right > width + 1 && !el.closest('[style*="overflow"], .MuiChip-root') && touch) found.push(`keluar layar: ${nameOf(el).slice(0, 40)}`);
    }
    for (const img of top.querySelectorAll('img')) if (!img.hasAttribute('alt')) found.push(`gambar tanpa alt: ${img.src}`);
    return found;
  }, { touch, width: device.page.viewportSize()!.width });

/** Teks yang lebih lebar daripada tempatnya di tablet mendatar, jadi terpotong atau keluar dari kotaknya. */
export const cutText = (device: Device) =>
  device.page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('.land *')]
      .filter((el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) && !el.closest('.unseen') && el.clientWidth > 0 && getComputedStyle(el).display !== 'inline' && el.scrollWidth > el.clientWidth + 1)
      .map((el) => `teks terpotong: ${el.innerText.slice(0, 60)}`),
  );

export interface Shot {
  name: string;
  route: string;
  /** Membuka lembar atau dialog sebelum diperiksa. */
  act?: (device: Device) => Promise<void>;
  /** Membereskan sebelum layar berikutnya, misalnya meninggalkan formulir. */
  after?: (device: Device) => Promise<void>;
}
/** Meninggalkan formulir yang sudah terisi. */
export const leave = async (d: Device) => {
  const ask = d.page.getByRole('button', { name: d.t.leave.confirm });
  // Di HP, tiap mundur baru satu langkah formulir; pertanyaannya keluar di langkah pertama.
  for (let i = 0; i < 3 && !(await ask.isVisible()); i++) {
    await d.go('/');
    await d.page.waitForTimeout(150);
  }
  await ask.click();
};
export const press = (name: (d: Device) => string) => async (d: Device) => {
  await d.page.getByRole('button', { name: name(d) }).first().click();
  await d.page.getByRole('dialog').waitFor();
  // Penunjuk yang tertinggal di atas tombol di dalam lembarnya membuka keterangan tombol itu.
  await d.page.mouse.move(0, 0);
  await d.page.waitForTimeout(250);
};

/** Membuka setiap layar di aplikasi yang sudah terbuka, memeriksanya, dan menyimpan gambarnya. */
export async function walk(device: Device, shots: Shot[], prefix: string, touch: boolean) {
  for (const shot of shots) {
    await step(`${prefix}: ${shot.name}`, async () => {
      // Lembar yang masih terbuka ditutup dengan memuat ulang alamatnya.
      if (await device.page.getByRole('dialog').count()) await device.page.keyboard.press('Escape');
      // Penunjuk yang tertinggal di atas tombol membuka keterangan yang menutupi layar berikutnya.
      await device.page.mouse.move(0, 0);
      await device.go('/_');
      await device.go(shot.route);
      await device.page.getByRole('heading', { level: 1 }).first().waitFor();
      await device.page.waitForFunction(() => !document.querySelector('.MuiCircularProgress-root, .bone'));
      await shot.act?.(device);
      await device.page.waitForTimeout(150);
      const found = await audit(device, touch);
      await device.shoot(`${prefix}-${shot.name}`);
      await shot.after?.(device);
      assert.deepEqual(found, []);
    });
  }
}

export async function visit(device: Device, who: Who, shots: Shot[], prefix: string, touch: boolean) {
  await device.open();
  await step(`${prefix}: layar masuk`, async () => assert.deepEqual(await audit(device, touch), []));
  await device.signIn(who);
  await walk(device, shots, prefix, touch);
}

/** Nota struk 58 dan 80 mm lewat dialog cetak browser, dan isi pesan WhatsApp. Belum pernah dicoba di printer sungguhan. */
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { DICTIONARIES } from '../../shared/i18n';
import { DESKTOP, finish, startSite, step } from './site';

const out = process.env.SHOTS;
const site = await startSite(5415);
const { db } = site;
const kasir = await site.device({ viewport: DESKTOP });
await kasir.open();
await kasir.signIn('dedi');
const { t, page } = kasir;
const cdp = await kasir.context.newCDPSession(page);
const long = await db.order.findFirstOrThrow({ where: { note: 'Pisahkan baju putih' } });

for (const mm of [58, 80] as const) {
  await step(`nota ${mm} mm: satu halaman selebar kertasnya, tanpa isi terpotong`, async () => {
    await kasir.go('/');
    await kasir.go(`/order/${long.id}`);
    await page.getByRole('button', { name: t.order.sendNote }).click();
    await page.getByRole('button', { name: t.print.width(mm), exact: true }).click();
    await page.evaluate(() => (window.print = () => void ((window as { printed?: number }).printed = ((window as { printed?: number }).printed ?? 0) + 1)));
    await page.getByRole('button', { name: t.print.action, exact: true }).click();
    await page.waitForFunction(() => (window as { printed?: number }).printed);
    await page.emulateMedia({ media: 'print' });
    const inside = await page.evaluate(() => {
      const slip = document.querySelector<HTMLElement>('.slip')!;
      const box = slip.getBoundingClientRect();
      const style = getComputedStyle(slip);
      const right = box.right - parseFloat(style.paddingRight) + 0.5;
      const over = [...slip.querySelectorAll('*')].filter((el) => el.getBoundingClientRect().right > right).map((el) => el.textContent);
      return { over, others: [...document.body.children].filter((el) => !el.classList.contains('slip') && getComputedStyle(el).display !== 'none').length, text: slip.innerText };
    });
    assert.deepEqual(inside.over, []);
    assert.equal(inside.others, 0);
    assert.match(inside.text, /0133|01\d\d/);
    assert.ok(inside.text.includes('kaos kaki 3, scarf 1') && inside.text.includes(t.nota.demoMark));
    const { data } = await cdp.send('Page.printToPDF', { preferCSSPageSize: true, printBackground: true });
    const pdf = Buffer.from(data, 'base64').toString('latin1');
    const boxes = [...pdf.matchAll(/\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/g)];
    assert.equal(boxes.length, 1, `jumlah halaman ${boxes.length}`);
    assert.ok(Math.abs(Number(boxes[0][1]) * (25.4 / 72) - mm) < 0.6, `lebar ${Number(boxes[0][1]) * (25.4 / 72)} mm`);
    if (out) writeFileSync(path.join(out, `nota-cetak-${mm}mm.pdf`), Buffer.from(data, 'base64'));
    await page.emulateMedia({ media: 'screen' });
    await page.evaluate(() => delete (window as { printed?: number }).printed);
  });
}

await step('pesan siap dan pengingat: teks, bahasa, dan catatan "chat dibuka" yang tidak menyebut terkirim', async () => {
  const order = await db.order.findFirstOrThrow({ where: { stage: 'ready', customer: { name: 'Pak Bima (contoh)' } } });
  await kasir.go('/');
  // Antrean siap diambil tertutup bila masih ada yang terlambat.
  await page.getByRole('button', { name: new RegExp(t.today.ready) }).click();
  const card = page.locator('a.tag', { hasText: 'Pak Bima' }).locator('..');
  const link = card.getByRole('link', { name: t.contact.ready });
  const text = async (l: typeof link) => new URL((await l.getAttribute('href'))!).searchParams.get('text')!;
  assert.match(await text(link), /Pak Bima \(contoh\), cucian Anda di \*Laundry Contoh\* sudah siap diambil\.[\s\S]*No\. tag: \*0\d+\*[\s\S]*Sisa: \*Rp60\.000\*/);
  const opened = kasir.context.waitForEvent('page');
  await link.click();
  await (await opened).close();
  await card.getByRole('link', { name: t.contact.remind }).waitFor();
  assert.match(await text(card.getByRole('link', { name: t.contact.remind })), /sudah siap sejak .* dan belum diambil/);
  await kasir.go(`/order/${order.id}`);
  await page.getByText(t.events.contacted.ready).waitFor();
  assert.equal(await page.getByText(/terkirim/i).count(), 0);
  await page.getByRole('button', { name: t.contact.remind }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'English' }).click();
  const en = await text(page.getByRole('dialog').getByRole('link', { name: t.nota.send }));
  assert.ok(en.includes('is still waiting for you') && en.includes(`${DICTIONARIES.en.nota.remaining}: *Rp60,000*`));
});

await site.close();
finish('cetak dan pesan', site, kasir);

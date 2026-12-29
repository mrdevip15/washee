/**
 * Aplikasi hasil build di server sungguhan yang bisa dimatikan dan dinyalakan lagi, dibuka lewat Chrome yang terpasang.
 * Databasenya sementara dan dalam memori (atau PostgreSQL tes bila TEST_DATABASE_URL diisi), dengan data demo fiktif.
 */
import { cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type BrowserContextOptions, type Page } from 'playwright-core';
import { seedDemo } from '../../scripts/demo-data';
import { createApp } from '../../server/app';
import { DEMO_ACCOUNTS, DEMO_CUSTOMER_PHONE, type DemoUsername } from '../../shared/demo';
import { DEMO_CUSTOMER_PIN, DEMO_PIN } from '../../shared/demo-pins';
import { DICTIONARIES, type Dictionary } from '../../shared/i18n';
import type { Lang, Stage } from '../../shared/domain';
import { openDatabase, testEnv } from '../harness';

export const PHONE = { width: 360, height: 740 };
/** Alamat http biasa yang bukan localhost, pengganti alamat WiFi di dalam tes. */
export const LAN_HOST = 'toko.test';
/** Lebih lebar dari rentang tablet mendatar (web/src/lib/layout.ts), supaya yang diuji tetap tata letak desktop. */
export const DESKTOP = { width: 1440, height: 900 };
/** Tablet mendatar yang paling sempit dan yang lega. */
export const TABLET = { width: 1024, height: 768 };
export const TABLET_WIDE = { width: 1280, height: 800 };
export type Who = DemoUsername;

export const temp = (name: string) => mkdtempSync(path.join(tmpdir(), `laundry-${name}-`));

export async function startSite(port: number, { build = process.env.WEB_DIR ?? 'build/web', seed = true, host = '127.0.0.1', detail = true, gowa = testEnv.gowa } = {}) {
  if (!existsSync(path.join(build, 'sw.js'))) throw new Error(`Belum ada hasil build di ${build}. Jalankan: npm run build:web`);
  // Salinan sendiri, supaya tes bisa memasang "versi baru" tanpa menyentuh hasil build.
  const webDir = temp('web');
  cpSync(build, webDir, { recursive: true });
  const { db, close } = await openDatabase();
  const url = `http://${host}:${port}`;
  const env = { ...testEnv, gowa, origins: [url], trustProxy: 0, photoDir: temp('foto') };
  if (seed) await seedDemo(db, env);
  // Data demo tersebar di enam tahap, jadi alur tes memakai tampilan Detail kecuali diminta lain.
  if (seed && detail) await db.shop.update({ where: { id: 1 }, data: { detailStages: true } });
  const errors: string[] = [];
  let server: Server | null = null;
  const start = () =>
    new Promise<void>((resolve, reject) => {
      // Port yang masih dipakai alur lain harus menghentikan tes, bukan diam-diam memakai server milik alur itu.
      server = createApp({ db, env, webDir, log: (message, error) => errors.push(`${message} ${String(error)}`) }).listen(port, '127.0.0.1', (error?: Error) => (error ? reject(error) : resolve()));
    });
  const stop = () =>
    new Promise<void>((resolve) => {
      if (!server) return resolve();
      server.closeAllConnections();
      server.close(() => resolve());
      server = null;
    });
  await start();

  const browsers: (BrowserContext | Browser)[] = [];
  const folders: string[] = [webDir, env.photoDir];
  // Nama ini tidak dianggap aman oleh Chrome, sama seperti alamat WiFi PC.
  const chrome = { channel: 'chrome', headless: true, args: [`--host-resolver-rules=MAP ${LAN_HOST} 127.0.0.1, MAP washee.example.org 127.0.0.1`] };
  let shared: Promise<Browser> | undefined;
  /**
   * Satu perangkat dengan penyimpanan sendiri. Bawaannya berbagi satu Chrome supaya ringan. Dengan `folder`, perangkatnya
   * punya Chrome sendiri: bisa ditutup lalu dibuka lagi dari folder yang sama, dan bisa dipasang sebagai aplikasi.
   */
  const device = async (options: BrowserContextOptions & { folder?: string; lang?: Lang } = {}): Promise<Device> => {
    const { folder, lang = 'id', ...rest } = options;
    const phone = (rest.viewport ?? PHONE).width < 600;
    const settings: BrowserContextOptions = {
      viewport: PHONE,
      ...(phone ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}),
      timezoneId: 'Asia/Makassar',
      locale: lang === 'id' ? 'id-ID' : 'en-GB',
      ...rest,
    };
    let context: BrowserContext;
    if (folder) {
      if (!folders.includes(folder)) folders.push(folder);
      context = await chromium.launchPersistentContext(folder, { ...chrome, ...settings });
    } else {
      shared ??= chromium.launch(chrome).then((browser) => (browsers.push(browser), browser));
      context = await (await shared).newContext(settings);
    }
    browsers.push(context);
    context.setDefaultTimeout(8_000);
    // tsx menyisipkan pembantu ini ke fungsi yang dijalankan di dalam halaman.
    await context.addInitScript('window.__name = (f) => f');
    // Tidak ada chat WhatsApp yang boleh benar-benar terbuka selama tes.
    await context.route(/^https?:\/\/(?:[\w-]+\.)*(?:wa\.me|whatsapp\.com|whatsapp\.net)(?:\/|$)/i, (route) => route.abort());
    return new Device(url, context, folder ?? '', lang);
  };
  return {
    url,
    db,
    env,
    webDir,
    errors,
    start,
    stop,
    device,
    close: async () => {
      await Promise.all(browsers.map((b) => b.close().catch(() => {})));
      await stop();
      await close();
      for (const folder of folders) rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    },
  };
}
export type Site = Awaited<ReturnType<typeof startSite>>;

export class Device {
  readonly t: Dictionary;
  readonly problems: string[] = [];
  page!: Page;
  constructor(
    readonly url: string,
    readonly context: BrowserContext,
    readonly folder: string,
    readonly lang: Lang,
  ) {
    this.t = DICTIONARIES[lang];
    opened.push(this);
  }
  /** Membuka tab baru; galat JavaScript dan pelanggaran CSP dicatat. */
  async open(route = '/', app: '/' | '/c/' = '/'): Promise<Page> {
    const page = await this.context.newPage();
    page.on('pageerror', (e) => this.problems.push(`pageerror ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/Failed to load resource|net::ERR|ERR_CONNECTION/.test(m.text())) this.problems.push(`console ${m.text()}`);
    });
    await page.goto(`${this.url}${app}#${route}`);
    await page.evaluate((lang) => localStorage.setItem('tl-lang', JSON.stringify(lang)), this.lang);
    this.page = page;
    return page;
  }
  async signIn(who: Who, pin = DEMO_PIN[who]): Promise<Page> {
    const page = this.page ?? (await this.open());
    await page.reload();
    const account = DEMO_ACCOUNTS.find((a) => a.username === who)!;
    await page.getByRole('button', { name: new RegExp(`^${account.name}`) }).click();
    for (const digit of pin) await page.locator('.pin-key', { hasText: digit }).click();
    const skip = page.getByRole('button', { name: this.t.tour.skip });
    // Kalender tenggat baru ada setelah datanya masuk; di tablet mendatar bentuknya `.radar`.
    await skip.or(page.getByText(this.t.today.section(this.t.today.late, 0).slice(0, 4))).or(page.locator('.radar')).first().waitFor();
    if (await skip.isVisible()) await skip.click();
    await page.getByRole('heading', { level: 1, name: this.t.today.title }).waitFor();
    return page;
  }
  /** Masuk ke aplikasi pelanggan. */
  async signInCustomer(phone = DEMO_CUSTOMER_PHONE, pin = DEMO_CUSTOMER_PIN): Promise<Page> {
    const page = await this.open('/login', '/c/');
    await page.reload();
    await page.getByLabel(this.t.my.phone).fill(phone);
    await page.getByLabel(this.t.staff.pin, { exact: true }).fill(pin);
    await page.getByRole('button', { name: this.t.my.signInTitle, exact: true }).click();
    await page.getByRole('navigation').waitFor();
    return page;
  }
  /** Pelanggan baru di formulir pesanan. Di HP diisi di lembarnya sendiri, lalu langsung ke daftar layanan. */
  async newCustomer(name: string, phone: string): Promise<void> {
    const { page, t } = this;
    // Toko yang belum punya pelanggan langsung mendapat isiannya di layar lebar.
    const open = page.getByRole('button', { name: t.orderForm.newCustomer });
    const field = page.getByLabel(t.orderForm.name, { exact: true });
    await open.or(field).first().waitFor();
    if (await open.isVisible()) await open.click();
    await field.fill(name);
    await page.getByLabel(t.orderForm.phone).fill(phone);
    if (this.phone) await page.getByRole('button', { name: t.orderForm.useNew }).click();
  }
  /** Menyimpan pesanan baru yang dibayar nanti, lalu melewati layar "tersimpan". Di HP ada langkah bayar di antaranya. */
  async saveOrder(): Promise<string> {
    const { page, t } = this;
    if (this.phone) await page.getByRole('button', { name: t.orderForm.toPay }).click();
    await page.getByRole('button', { name: t.orderForm.saveNew }).click();
    await page.waitForURL(/#\/order\//);
    await page.getByRole('button', { name: t.saved.open }).click();
    return page.url().split('/').pop()!;
  }
  /** Memindahkan pesanan yang sedang terbuka, dan menunggu perjalanannya ikut berpindah. */
  async mark(stage: Stage): Promise<void> {
    await this.page.getByRole('button', { name: this.t.order.mark[stage] }).click();
    await this.page.locator('[aria-current=step]', { hasText: this.t.order.steps[stage] }).waitFor();
  }
  /** Lebar tempat formulir pesanan dibagi tiga langkah. */
  get phone(): boolean {
    return this.page.viewportSize()!.width < 700;
  }
  /** Aplikasi siap dibuka tanpa server: service worker aktif dan mengendalikan halaman ini. */
  async readyOffline(): Promise<void> {
    await this.page.evaluate(() => navigator.serviceWorker.ready);
    await this.page.reload();
    await this.page.waitForFunction(() => !!navigator.serviceWorker.controller);
  }
  go = async (route: string) => {
    await this.page.evaluate((to) => (location.hash = to), route);
  };
  /** Menyimpan gambar layar ini bila SHOTS=folder diisi. */
  shoot = async (name: string) => {
    if (!process.env.SHOTS) return;
    await this.page.waitForTimeout(300);
    await this.page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`), fullPage: !(await this.page.getByRole('dialog').count()) });
  };
}

/** Layar mendahului server selama perubahan masih di antrean, jadi isi database ditunggu, bukan langsung dibaca. */
export async function arrived(check: () => Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 8_000;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`Belum sampai di server: ${check}`);
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

/** Keadaan tiap perangkat saat sebuah langkah gagal: halamannya, pita statusnya, dan isi antreannya. */
const opened: Device[] = [];
const stateOf = (device: Device) =>
  device.page
    .evaluate(async () => {
      const queues = await Promise.all(
        (await indexedDB.databases()).map(async ({ name }) => {
          const db = await new Promise<IDBDatabase>((resolve) => (indexedDB.open(name!).onsuccess = (e) => resolve((e.target as IDBOpenDBRequest).result)));
          if (!db.objectStoreNames.contains('ops')) return [];
          const rows = await new Promise<{ kind: string; state: string; code: string | null; tries: number }[]>((resolve) => (db.transaction('ops').objectStore('ops').getAll().onsuccess = (e) => resolve((e.target as IDBRequest).result)));
          db.close();
          return rows.map((op) => [op.kind, op.state, op.code, op.tries].join(' '));
        }),
      );
      const bar = [...document.querySelectorAll<HTMLElement>('.status-bar, [role=alert]')].map((el) => el.innerText.trim());
      return JSON.stringify({ halaman: location.hash, pita: bar, antrean: queues.flat() });
    })
    .catch((error) => String(error).split('\n')[0]);

let failed = 0;
const started = Date.now();
setTimeout(() => {
  console.log('GAGAL  berhenti setelah 100 detik');
  process.exit(1);
}, 100_000).unref();
export async function step(name: string, work: () => Promise<unknown>): Promise<void> {
  try {
    await work();
    console.log(`  ok    ${name}`);
  } catch (error) {
    failed++;
    console.log(`  GAGAL ${name}\n        ${String((error as Error).message ?? error).split('\n').slice(0, 14).join('\n        ')}`);
    for (const device of opened) if (device.page) console.log(`        ${await stateOf(device)}`);
  }
}
export function finish(name: string, site: Site, ...devices: Device[]): never {
  const problems = [...devices.flatMap((d) => d.problems), ...site.errors];
  if (problems.length) {
    failed++;
    console.log(`  GAGAL galat di browser atau server:\n        ${[...new Set(problems)].slice(0, 10).join('\n        ')}`);
  }
  console.log(`${failed ? 'GAGAL' : 'ok'}  ${name} (${Math.round((Date.now() - started) / 1000)} dtk)`);
  process.exit(failed ? 1 : 0);
}

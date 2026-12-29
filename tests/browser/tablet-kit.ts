/** Toko uji untuk tablet mendatar: tiga tahap, QRIS dan gateway WhatsApp fiktif yang sudah tersambung. */
import { hashPin } from '../../server/security/pin';
import { startFakeGowa } from '../fake-gowa';
import { sampleQris } from '../sample-qris';
import { startSite } from './site';

/** PIN contoh mengunci QRIS dan WhatsApp, jadi Owner di sini memakai PIN karangan lain. */
export const OWNER_PIN = '580317';

export async function startTabletSite(port: number) {
  const wa = await startFakeGowa();
  const site = await startSite(port, { host: 'washee.example.org', gowa: wa.env, detail: false });
  const { db, env } = site;
  await db.shop.update({ where: { id: 1 }, data: { qrisStatic: sampleQris(), pricesCheckedAt: new Date() } });
  await db.account.updateMany({ data: { guideSeenAt: new Date(), tourSeenAt: new Date() } });
  await db.account.update({ where: { username: 'sari' }, data: { pinHash: await hashPin(OWNER_PIN, env) } });
  wa.slots.set('washee', { id: 'washee', jid: '6281200000000:7@s.whatsapp.net', state: 'logged_in' });
  return { site, db, wa };
}

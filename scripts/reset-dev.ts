/** Mengosongkan database uji lokal supaya onboarding bisa diulang dari awal: npm run onboarding:reset -- --yes */
import { createDb } from '../server/db';
import { issueSetupCode } from '../server/setup-code';
import { emptyAllTables, requireDatabase } from './databases';

const url = requireDatabase(process.env.DATABASE_URL, 'laundry_app_dev');
if (process.env.APP_MODE !== 'local') throw new Error('Skrip ini hanya untuk APP_MODE=local.');
if (!process.argv.includes('--yes')) throw new Error('Semua toko, staf, dan pesanan di laundry_app_dev akan hilang. Ulangi dengan: npm run onboarding:reset -- --yes');

const db = createDb(url);
await emptyAllTables(db);
console.log(`Database laundry_app_dev kosong.\nKODE SETUP: ${await issueSetupCode(db)}\nMuat ulang aplikasinya di browser, lalu masukkan kode itu.`);
await db.$disconnect();

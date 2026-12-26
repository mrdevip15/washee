/** Mengisi ulang database demo dengan data contoh: npm run demo:reset */
import { createDb } from '../server/db';
import { readEnv } from '../server/env';
import { DEMO_ACCOUNTS } from '../shared/demo';
import { emptyAllTables, requireDatabase } from './databases';
import { removeDemoPhotos, seedDemo } from './demo-data';

const env = readEnv(process.env);
const db = createDb(requireDatabase(env.databaseUrl, 'laundry_app_demo'));
await removeDemoPhotos(db, env.photoDir);
await emptyAllTables(db);
await seedDemo(db, env);
console.log(`Data demo siap. Akun: ${DEMO_ACCOUNTS.map((a) => `${a.username} ${a.pin}`).join(', ')}`);
await db.$disconnect();

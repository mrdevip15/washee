/**
 * Aplikasi hasil build di atas database sementara dalam memori, untuk mencoba alurnya di browser:
 *   npx tsx tests/try-server.ts [demo] [port]
 * Semua datanya hilang saat proses ini berhenti. Bukan pengganti PostgreSQL.
 */
import path from 'node:path';
import { seedDemo } from '../scripts/demo-data';
import { createApp } from '../server/app';
import { PIN_COST } from '../server/security/pin';
import { issueSetupCode } from '../server/setup-code';
import { openDatabase, testEnv } from './harness';

const args = process.argv.slice(2);
const port = Number(args.find((a) => /^\d+$/.test(a)) ?? 5399);
if (process.env.TEST_DATABASE_URL) throw new Error('Skrip ini hanya untuk database dalam memori.');

const { db } = await openDatabase();
const env = { ...testEnv, pinCost: PIN_COST, origins: [`http://127.0.0.1:${port}`], trustProxy: 0 };
if (args.includes('demo')) await seedDemo(db, env);
createApp({ db, env, webDir: path.resolve('build/web') }).listen(port, '127.0.0.1', async () => {
  const code = await issueSetupCode(db);
  console.log(`http://127.0.0.1:${port}${code ? `  KODE SETUP: ${code}` : ''}`);
});

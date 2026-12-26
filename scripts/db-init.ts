/**
 * Menyiapkan PostgreSQL lokal sekali saja: satu peran `laundry_app` tanpa hak istimewa dan tiga database
 * miliknya (dev, demo, test). Tidak menyentuh database, peran, atau setelan lain.
 *
 *   PGADMIN_PASSWORD_FILE=<berkas berisi password> npm run db:init -- [--lan 192.168.1.8:5391]
 *
 * Password dibaca dari berkas supaya tidak muncul di riwayat perintah. Rahasia aplikasi dibuat acak dan
 * ditulis ke .env, .env.demo, dan .env.test (semuanya diabaikan git).
 */
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import pg from 'pg';

const ROLE = 'laundry_app';
const DATABASES = ['laundry_app_dev', 'laundry_app_demo', 'laundry_app_test'];
const HOST = '127.0.0.1';
const PORT = Number(process.env.PGADMIN_PORT ?? 5432);

const files = ['.env', '.env.demo', '.env.test'];
const existing = files.filter((f) => existsSync(f));
if (existing.length) throw new Error(`${existing.join(', ')} sudah ada, jadi tidak ditimpa. Pindahkan dulu bila memang ingin mulai dari awal.`);

const passwordFile = process.env.PGADMIN_PASSWORD_FILE;
if (!passwordFile) throw new Error('PGADMIN_PASSWORD_FILE belum diisi.');

const lanFlag = process.argv.indexOf('--lan');
const lan = lanFlag > 0 ? process.argv[lanFlag + 1] : undefined;

const admin = new pg.Client({ host: HOST, port: PORT, database: 'postgres', user: process.env.PGADMIN_USER ?? 'postgres', password: readFileSync(passwordFile, 'utf8').trim() });
await admin.connect();
try {
  if ((await admin.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [ROLE])).rowCount) {
    throw new Error(`Peran ${ROLE} sudah ada tetapi berkas .env-nya tidak ditemukan. Password-nya tidak saya ganti; periksa dulu.`);
  }
  const taken = await admin.query('SELECT datname FROM pg_database WHERE datname = ANY($1)', [DATABASES]);
  if (taken.rowCount) throw new Error(`Database ini sudah ada: ${taken.rows.map((r) => r.datname).join(', ')}`);

  const password = randomBytes(24).toString('base64url');
  // Password peran baru tidak ikut tertulis di log PostgreSQL.
  await admin.query(`SET log_statement = 'none'; SET log_min_duration_statement = -1; SET log_min_error_statement = 'panic'`);
  await admin.query(`CREATE ROLE ${ROLE} LOGIN PASSWORD '${password}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION`);
  for (const name of DATABASES) {
    await admin.query(`CREATE DATABASE ${name} OWNER ${ROLE}`);
    await admin.query(`REVOKE ALL ON DATABASE ${name} FROM PUBLIC`);
  }

  const url = (name: string) => `postgresql://${ROLE}:${password}@${HOST}:${PORT}/${name}`;
  const env = (database: string, listen: string[], origins: string[], photos: string) =>
    [
      'APP_MODE=local',
      'ALLOW_INSECURE_HTTP=true',
      `DATABASE_URL=${url(database)}`,
      `PIN_PEPPER=${randomBytes(32).toString('base64url')}`,
      `LISTEN=${listen.join(',')}`,
      `APP_ORIGINS=${origins.join(',')}`,
      `PHOTO_DIR=${photos}`,
      '',
    ].join('\n');
  const write = (file: string, text: string) => writeFileSync(file, text, { mode: 0o600, flag: 'wx' });
  write('.env', env('laundry_app_dev', ['127.0.0.1:5390', ...(lan ? [lan] : [])], ['http://127.0.0.1:5390', 'http://localhost:5390', ...(lan ? [`http://${lan}`] : [])], 'uploads/photos'));
  write('.env.demo', env('laundry_app_demo', ['127.0.0.1:5392'], ['http://127.0.0.1:5392', 'http://localhost:5392'], 'uploads/demo-photos'));
  write('.env.test', `TEST_DATABASE_URL=${url('laundry_app_test')}\n`);
  console.log(`Peran ${ROLE} dan database ${DATABASES.join(', ')} siap. Rahasianya ada di ${files.join(', ')}.`);
} finally {
  await admin.end();
}

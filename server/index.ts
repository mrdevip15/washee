import path from 'node:path';
import { createApp } from './app';
import { createDb, type Db } from './db';
import { EnvError, readEnv } from './env';
import { forgetOldAttempts } from './security/throttle';
import { issueSetupCode } from './setup-code';

async function start() {
  const env = readEnv(process.env);
  const db = createDb(env.databaseUrl);
  const shop = await db.shop.findUnique({ where: { id: 1 } });
  if (shop?.demo && env.mode === 'production') {
    throw new EnvError('Database ini berisi data demo dengan PIN yang diketahui umum. Mode produksi menolak memakainya.');
  }
  if (env.mode === 'production' && env.trustProxy === 0) {
    console.warn('TRUST_PROXY=0: bila server ini ada di belakang Nginx/Caddy, isi jumlah proxy-nya supaya batas percobaan dihitung per pengunjung.');
  }

  const app = createApp({ db, env, webDir: path.resolve(process.env.WEB_DIR ?? 'build/web') });
  const servers = env.listen.map(({ host, port }) =>
    app
      .listen(port, host, (error?: Error) => {
        if (error) fail(error);
        console.log(`Tag Laundry (${env.mode}) jalan di ${host}:${port}`);
      }),
  );

  const code = await issueSetupCode(db);
  if (code) console.log(`\n  KODE SETUP: ${code}\n  Buka aplikasinya, lalu masukkan kode ini untuk mendaftarkan toko.\n`);

  await cleanup(db);
  const timer = setInterval(() => void cleanup(db), 3_600_000);

  const stop = () => {
    clearInterval(timer);
    for (const server of servers) server.close();
    void db.$disconnect().finally(() => process.exit(0));
    setTimeout(() => process.exit(0), 5_000).unref();
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

async function cleanup(db: Db) {
  try {
    await db.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
    await forgetOldAttempts(db);
  } catch (error) {
    console.error('Bersih-bersih sesi gagal', error);
  }
}

function fail(error: unknown): never {
  console.error(error instanceof EnvError ? `\n${error.message}\n` : error);
  process.exit(1);
}

start().catch(fail);

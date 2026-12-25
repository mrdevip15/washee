/**
 * Perintah darurat di server, dipakai orang yang memegang servernya:
 *   npm run admin -- setup-code          kode setup baru (selama toko belum disiapkan)
 *   npm run admin -- reset-pin USERNAME  PIN baru acak untuk staf yang lupa
 */
import { resetPinOnServer } from './accounts';
import { createDb } from './db';
import { EnvError, readEnv } from './env';
import { issueSetupCode } from './setup-code';

async function run([command, username]: string[]): Promise<string> {
  const env = readEnv(process.env);
  const db = createDb(env.databaseUrl);
  try {
    if (command === 'setup-code') {
      const code = await issueSetupCode(db);
      return code ? `KODE SETUP: ${code}` : 'Toko sudah disiapkan, jadi kode setup tidak diperlukan.';
    }
    if (command === 'reset-pin' && username) {
      const pin = await resetPinOnServer(db, env, username);
      return pin ? `PIN baru untuk ${username}: ${pin}\nMinta orangnya langsung menggantinya di Pengaturan.` : `Tidak ada staf dengan nama pengguna ${username}.`;
    }
    return 'Pakai: setup-code, atau reset-pin NAMA_PENGGUNA';
  } finally {
    await db.$disconnect();
  }
}

run(process.argv.slice(2)).then(console.log, (error: unknown) => {
  console.error(error instanceof EnvError ? error.message : error);
  process.exitCode = 1;
});

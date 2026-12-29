/**
 * Menjalankan pemeriksaan secara bersamaan dan hanya menampilkan yang penting. Jalan dari terminal mana pun.
 *   npm run check [-- lite|pg]            cek tipe + semua tes: database dalam memori dan PostgreSQL asli
 *   npm run test:browser [-- nama...]     alur di Chrome. WEB_DIR = hasil build yang diuji, SHOTS = folder gambar layar
 */
import { spawn } from 'node:child_process';
import path from 'node:path';

process.chdir(path.join(import.meta.dirname, '..'));
const VITEST = 'node_modules/vitest/vitest.mjs';
const FLOWS = ['setup', 'offline', 'two-devices', 'update', 'screens', 'screens-online', 'screens-customer', 'customer', 'display', 'shop-setup', 'print', 'tablet', 'screens-tablet'];

const [kind, ...names] = process.argv.slice(2);
const shards = (name, count, before = []) =>
  Array.from({ length: count }, (_, i) => ({ name: `${name}-${i + 1}`, args: [...before, VITEST, 'run', `--shard=${i + 1}/${count}`, '--maxWorkers=2'] }));

const jobs =
  kind === 'browser'
    ? (names.length ? names : FLOWS).map((name) => ({ name, args: ['node_modules/tsx/dist/cli.mjs', `tests/browser/${name}.ts`], full: true }))
    : [
        ...(names[0] === 'pg' ? [] : shards('memori', 3)),
        ...(names[0] === 'lite' ? [] : shards('postgres', 2, ['--env-file=.env.test'])),
        { name: 'tipe', args: ['node_modules/typescript/bin/tsc', '--noEmit'] },
      ];

const run = ({ name, args, full }) =>
  new Promise((resolve) => {
    let output = '';
    const child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', (text) => (output += text));
    child.on('error', (error) => resolve({ name, full, ok: false, output: String(error) }));
    child.on('close', (code) => resolve({ name, full, ok: code === 0, output }));
  });

// Tiap alur Chrome menyalakan server dan database sendiri. Batasi beban agar pemasangan PWA tidak kehabisan waktu.
const limit = kind === 'browser' ? 4 : jobs.length;
const results = [];
for (let i = 0; i < jobs.length; i += limit) {
  results.push(...(await Promise.all(jobs.slice(i, i + limit).map(run))));
}

for (const { name, full, ok, output } of results) {
  if (full) console.log(output.trimEnd());
  else if (ok) console.log(`ok    ${name.padEnd(11)} ${/^ +Tests .*/m.exec(output)?.[0].trim() ?? ''}`);
  else console.log(`GAGAL ${name}\n${output.split('\n').filter((line) => line.trim()).slice(0, 60).join('\n')}`);
}
process.exit(results.every((r) => r.ok) ? 0 : 1);

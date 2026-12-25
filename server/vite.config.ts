import path from 'node:path';
import { defineConfig } from 'vite';

const here = (file: string) => path.resolve(import.meta.dirname, file);

/** Membungkus server menjadi JavaScript biasa. Paket npm tetap dibaca dari node_modules. */
export default defineConfig({
  root: import.meta.dirname,
  build: {
    ssr: true,
    target: 'node22',
    outDir: '../build/server',
    emptyOutDir: true,
    copyPublicDir: false,
    rolldownOptions: { input: { index: here('index.ts'), admin: here('admin.ts') } },
  },
});

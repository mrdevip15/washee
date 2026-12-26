import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  root: import.meta.dirname,
  plugins: [
    react(),
    VitePWA({
      // Versi baru menunggu persetujuan pemakai (lihat UpdatePrompt), supaya isian pesanan tidak hilang.
      registerType: 'prompt',
      manifest: {
        id: '/',
        name: 'Tag Laundry',
        short_name: 'Tag Laundry',
        lang: 'id',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        theme_color: '#5b3fbf',
        background_color: '#fbf7ef',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Hanya berkas aplikasi; ikon manifest ikut otomatis. Data API tidak pernah disimpan service worker.
        // Aplikasi pelanggan (`/c/`) selalu dimuat dari jaringan.
        globPatterns: ['**/*.{js,css,html,woff2,webp}', 'icons/favicon-64.png'],
        globIgnores: ['c/**', 'assets/customer-*'],
        navigateFallbackDenylist: [/^\/api\//, /^\/c\//],
      },
    }),
    {
      name: 'manifest-pelanggan',
      enforce: 'post',
      // Plugin PWA menyelipkan manifest aplikasi toko ke semua halaman; `/c/` punya manifest sendiri dari server.
      transformIndexHtml: { order: 'post', handler: (html, { filename }) => (filename.includes('/c/') ? html.replace('<link rel="manifest" href="/manifest.webmanifest">', '') : html) },
    },
  ],
  build: {
    outDir: '../build/web',
    emptyOutDir: true,
    rolldownOptions: { input: { main: path.join(import.meta.dirname, 'index.html'), customer: path.join(import.meta.dirname, 'c/index.html') } },
  },
  // Mode pengembangan: jalankan `npm run dev:server` di jendela lain, dan daftarkan alamat ini di APP_ORIGINS.
  server: { port: 5173, strictPort: true, host: '127.0.0.1', proxy: { '/api': 'http://127.0.0.1:8080' } },
});

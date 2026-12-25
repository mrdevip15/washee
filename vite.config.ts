import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Laundry — Tag Klaim (preview)',
        short_name: 'TagLaundry',
        lang: 'id',
        start_url: '/',
        display: 'standalone',
        theme_color: '#5b3fbf',
        background_color: '#fbf7ef',
        icons: [{ src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,svg,woff2}'] },
    }),
  ],
  server: { port: 5390, strictPort: true, host: '127.0.0.1' },
  preview: { port: 5391, strictPort: true, host: '127.0.0.1' },
});

import { execSync } from 'node:child_process';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vite';

/** `YYYY.MM.DD-<commit>`, Vietnam time; anything not built by the deploy workflow says so. */
function version(): string {
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date()).replaceAll('-', '.');
  let commit = process.env.GITHUB_SHA?.slice(0, 7);
  try {
    commit ??= execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    commit = 'nogit';
  }
  return `${date}-${commit}${process.env.CI ? '' : '-dev'}`;
}

export default defineConfig({
  // Relative paths, so the build works under any GitHub Pages address.
  base: './',
  define: { __APP_VERSION__: JSON.stringify(version()) },
  build: { chunkSizeWarningLimit: 900 },
  plugins: [VitePWA({
    registerType: 'prompt',
    injectRegister: null,
    manifest: {
      id: './', start_url: './', scope: './', lang: 'vi',
      name: 'Về Làng', short_name: 'Về Làng', description: 'Game nông trại miền Tây: cuốc đất, gieo lúa, lo mảnh vườn cho ba má nghỉ ngơi.',
      display: 'fullscreen', orientation: 'landscape', background_color: '#2c2a1a', theme_color: '#2c2a1a',
      icons: [
        { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    workbox: {
      cleanupOutdatedCaches: true,
      clientsClaim: true,
      // The whole game, about 14 MB, is kept: it plays offline, and an update only fetches the files that changed.
      globPatterns: ['**/*.{js,css,html,svg,png,webp,hdr,glb,woff2}'],
      maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
    },
  })],
});

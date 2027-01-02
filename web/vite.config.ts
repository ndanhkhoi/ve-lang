import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig, type Plugin } from 'vite';

const ART_FOLDERS = ['characters', 'characters-nhe', 'items', 'models', 'models-nhe', 'plants', 'plants-nhe', 'portraits', 'sky', 'sound', 'sound-opus', 'story', 'textures', 'textures-nhe', 'ui'];

/** `virtual:art-manifest`: every picture and model with its size and a revision of its content, for src/core/art.ts. */
function artManifest(): Plugin {
  const id = 'virtual:art-manifest';
  const files = () => ART_FOLDERS.flatMap((folder) => readdirSync(`public/${folder}`).filter((name) => /\.(webp|glb|hdr|mp3|webm)$/.test(name)).sort().map((name) => {
    const content = readFileSync(`public/${folder}/${name}`);
    return [`${folder}/${name}`, content.length, createHash('sha1').update(content).digest('hex').slice(0, 10)];
  }));
  return {
    name: 'art-manifest',
    resolveId: (source) => (source === id ? `\0${id}` : null),
    load: (source) => (source === `\0${id}` ? `export default ${JSON.stringify(files())};` : null),
  };
}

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
  plugins: [artManifest(), VitePWA({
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
      // The code is kept per version. Art stays in one lasting cache that src/core/art.ts fills and keeps current;
      // the worker only serves it, and lets the loader's own requests (?rev=) through to the network.
      globPatterns: ['*.{html,png,svg}', 'assets/*.{js,css,woff2}'],
      runtimeCaching: [{
        urlPattern: new RegExp(`/(${ART_FOLDERS.join('|')})/[^/?]+\\.(webp|glb|hdr|mp3|webm)$`),
        handler: 'CacheFirst',
        options: { cacheName: 'art' },
      }],
    },
  })],
});

import ART from 'virtual:art-manifest';

/**
 * Pictures, models and textures live in one lasting cache that this loader fills and the service worker serves.
 * Each file carries a revision made from its content, so a new version of the game only downloads what changed.
 */
type File = [path: string, bytes: number, revision: string];

const CACHE = 'art';
const REVISION = 'x-art-rev';
const TYPES: Record<string, string> = { webp: 'image/webp', glb: 'model/gltf-binary', hdr: 'application/octet-stream', mp3: 'audio/mpeg', webm: 'audio/webm' };
const address = (path: string) => new URL(path, document.baseURI).href;

async function openCache(): Promise<Cache | null> {
  // The development server has no service worker to serve the cache. Private windows can refuse storage.
  if (!import.meta.env.PROD || !('caches' in window) || !('serviceWorker' in navigator)) return null;
  return caches.open(CACHE).catch(() => null);
}

async function outdated(cache: Cache, files: File[]): Promise<File[]> {
  const kept = await Promise.all(files.map(async ([path, , revision]) => (await cache.match(address(path)).catch(() => undefined))?.headers.get(REVISION) === revision));
  return files.filter((_, i) => !kept[i]);
}

/** The worker of a first visit takes over moments after the page opens; without it every file would be downloaded twice. */
function workerInCharge(): Promise<void> {
  if (navigator.serviceWorker.controller) return Promise.resolve();
  return new Promise((done) => {
    navigator.serviceWorker.addEventListener('controllerchange', () => done(), { once: true });
    setTimeout(done, 5000);
  });
}

/**
 * Brings the files this device needs up to date. `onProgress` counts only what is still to download.
 * A file that fails is not fatal here: the game asks for it again when it needs it.
 */
export async function fetchArt(wanted: (path: string) => boolean, onProgress?: (got: number, total: number) => void): Promise<void> {
  const cache = await openCache();
  if (!cache) return;
  const missing = await outdated(cache, ART.filter(([path]) => wanted(path)));
  const total = missing.reduce((sum, [, bytes]) => sum + bytes, 0);
  let got = 0, next = 0, complete = true;
  const worker = async () => {
    while (next < missing.length) {
      const [path, bytes, revision] = missing[next++];
      try {
        // The query goes past the worker's own answer and any old copy in the browser.
        const answer = await fetch(`${address(path)}?rev=${revision}`);
        if (!answer.ok) throw new Error(String(answer.status));
        await cache.put(address(path), new Response(await answer.blob(), { headers: { 'content-type': TYPES[path.split('.').pop()!], [REVISION]: revision } }));
      } catch {
        complete = false;
      }
      got += bytes;
      onProgress?.(got, total);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  if (missing.length) await workerInCharge();
  if (!complete) return;
  const current = new Set(ART.map(([path]) => address(path)));
  for (const request of await cache.keys()) if (!current.has(request.url)) void cache.delete(request);
  // Ask the browser not to clear it when the device runs low on space.
  void navigator.storage?.persist?.().catch(() => undefined);
}

/** Whether this version of the game carries a file. Nothing is sold or sent for that could not be shown. */
export const carries = (path: string): boolean => ART.some(([name]) => name === path);

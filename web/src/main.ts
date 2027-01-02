import { type AnimationClip, LoadingManager } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { carries, fetchArt } from './core/art';
import { feelNative, guardViewport, scaleInterface } from './core/device';
import { captureInstallPrompt, mustInstall, showInstallGate } from './core/install';
import { OPUS } from './core/sound';
import { KEY, store } from './core/storage';
import { pressWithAnyFinger } from './core/tap';
import { keepUpdated } from './core/update';
import { Actor } from './people/actor';
import { callCast, CAST } from './people/cast';
import { forgeTools } from './people/tools';
import { Game } from './play/game';
import { buildStage, openRenderer } from './play/stage';
import { NEIGHBOUR_IDS } from './rules/neighbours';
import { SELLERS } from './world/layout';

import './ui/style.css';

const progress = {
  bar: document.querySelector<HTMLElement>('#progress i')!,
  note: document.querySelector<HTMLElement>('#progress span')!,
  show(share: number, note?: string): void {
    this.bar.style.transform = `scaleX(${share})`;
    if (note) this.note.textContent = note;
  },
};
const megabytes = (bytes: number) => (bytes / 1048576).toFixed(1).replace('.', ',');

function fail(message: string): void {
  document.querySelector<HTMLElement>('#progress')!.hidden = true;
  const box = document.querySelector<HTMLElement>('#failed')!;
  box.hidden = false;
  box.textContent = message;
}

/** Which files this device ever uses: one of the two sets of models, pictures and sounds, one of the two skies. */
const used = (light: boolean) => (path: string): boolean => {
  if (path.startsWith(OPUS ? 'sound/' : 'sound-opus/') || ['ui/banner.webp', 'ui/nen-doc.webp', light ? 'sky/sky.webp' : 'sky/sky-small.webp'].includes(path)) return false;
  return light ? path === 'characters/moves.glb' || !HEAVY.test(path) : !/-nhe\//.test(path);
};
/** What has a light copy for phones. */
const HEAVY = /^(models|characters|textures|plants)\//;
/** What can follow once the garden is up: sounds, paintings of later days, and everybody who does not live in it. */
const later = (path: string): boolean => /^(sound|portraits)/.test(path) || (path.startsWith('story/') && !path.startsWith('story/ve-que')) || (/^characters/.test(path) && ![...CAST, 'moves'].some((name) => path.endsWith(`/${name}.glb`)));

/** The device has run out of graphics memory: come back by itself with a lighter picture. The farm was saved after the last change. */
function recover(game: Game, ease: number): void {
  // A page in the background loses its graphics without being at fault.
  if (document.hidden) return void document.addEventListener('visibilitychange', () => location.reload(), { once: true });
  if (ease === 2) return game.failed('Máy này hết bộ nhớ đồ họa. Vườn đã lưu rồi, bạn đóng bớt ứng dụng khác rồi mở lại game nghen.');
  store.set(KEY.ease, String(ease + 1));
  location.reload();
}

/** Brings in everybody who lives outside the garden, then the sounds and the paintings of later days, while the player is already at the title. */
async function callHamlet(playing: Game, models: GLTFLoader, clips: Map<string, AnimationClip>, light: boolean): Promise<void> {
  await fetchArt((path) => used(light)(path) && !/^sound/.test(path));
  void fetchArt(used(light));
  for (const seller of SELLERS) {
    if (carries(`characters/${seller.file}.glb`)) void models.loadAsync(`characters/${seller.file}.glb`).then(({ scene }) => {
      playing.crew.enlist(seller.file, scene, clips);
      playing.addSeller(new Actor(scene, clips, 'neutral_idle'), seller);
    });
  }
  for (const id of NEIGHBOUR_IDS) {
    if (carries(`characters/${id}.glb`)) void models.loadAsync(`characters/${id}.glb`).then(({ scene }) => playing.villagers.add(id, new Actor(scene, clips, 'neutral_idle')));
  }
}

async function boot(): Promise<void> {
  feelNative();
  pressWithAnyFinger();
  if (mustInstall()) return showInstallGate();
  scaleInterface();
  let game: Game | undefined;
  guardViewport(() => game?.pause());
  if (import.meta.env.PROD) keepUpdated(() => game?.working ?? false);
  document.querySelector('#version')!.textContent = `Phiên bản: ${__APP_VERSION__}`;

  const ease = Math.min(2, Number(store.get(KEY.ease)) || 0);
  const light = matchMedia('(pointer: coarse)').matches || ease > 0 || store.isOn(KEY.plain);
  let renderer;
  try {
    renderer = openRenderer(light, ease);
  } catch {
    return fail('Máy này không mở được đồ họa 3D. Bạn thử trình duyệt khác, hoặc bật tăng tốc phần cứng giúp nghen.');
  }

  progress.show(0);
  await fetchArt((path) => used(light)(path) && !later(path), (got, total) => progress.show(got / total, `Đang tải ${megabytes(got)}/${megabytes(total)} MB`));
  progress.show(0, 'Đang dựng vườn');
  const manager = new LoadingManager();
  const ready = new Promise<void>((done, stop) => {
    manager.onLoad = done;
    manager.onProgress = (_url, loaded, total) => progress.show(loaded / total);
    manager.onError = (url) => stop(new Error(`could not load ${url}`));
  });
  // Phones load copies with fewer triangles and smaller pictures (tools/prepare-light.mjs).
  if (light) manager.setURLModifier((url) => url.replace(/^(models|characters|textures|plants)\/(?!moves)/, '$1-nhe/'));
  const models = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);

  try {
    const stage = buildStage(renderer, manager, models, light);
    const [{ clips, ...cast }] = await Promise.all([callCast(models, manager), forgeTools(models), ready]);
    const playing = (game = new Game(stage, cast, models));
    if (import.meta.env.DEV) (await import('./dev')).expose(playing, stage);
    renderer.setAnimationLoop((now) => playing.frame(now));
    renderer.domElement.addEventListener('webglcontextlost', () => { renderer.setAnimationLoop(null); recover(playing, ease); });
    void callHamlet(playing, models, clips, light);
    await playing.start();
  } catch (error) {
    console.error(error);
    fail('Tải game chưa xong. Bạn kiểm tra mạng rồi tải lại trang giúp nghen.');
  }
}

captureInstallPrompt();
void boot();

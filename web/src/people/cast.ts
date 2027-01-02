import { type AnimationClip, type LoadingManager, Mesh, type Object3D } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { thinNear } from '../gfx/materials';
import type { Gender } from '../rules/farm-state';
import { Actor } from './actor';
import { pressHair, tieHat } from './hat-hair';
import { ticketTray } from './seller';

/** The people of the story and how each of them stands when nothing is going on. */
const ROLES = {
  'player-nu': 'standing_idle', 'player-nam': 'standing_idle', ma: 'breathing_idle', ba: 'neutral_idle', ti: 'happy_idle', 'bac-ba': 'bored_idle', 'co-sau': 'standing_idle',
} as const;
export const CAST = Object.keys(ROLES);
/** How tall they are, for a hat to sit right; bác Ba's sits higher and further back, over thick hair. */
const HEIGHTS = { 'player-nu': 1.6, 'player-nam': 1.7, ti: 1.32, 'bac-ba': 1.715 } as const;

export type Troupe = { leads: Record<Gender, Actor>; people: Record<'player' | 'ma' | 'ba' | 'ti' | 'bac-ba' | 'co-sau', Actor>; clips: Map<string, AnimationClip>; rainHats: Object3D[] };

/** Loads everybody who is there from the beginning. */
export async function callCast(models: GLTFLoader, manager: LoadingManager): Promise<Troupe> {
  const names = Object.keys(ROLES) as (keyof typeof ROLES)[];
  const [hat, moves, ...bodies] = await Promise.all(['models/hat', 'characters/moves', ...names.map((name) => `characters/${name}`)].map((file) => models.loadAsync(`${file}.glb`)));
  const clips = new Map(moves.animations.map((clip) => [clip.name, clip]));
  const all = Object.fromEntries(names.map((name, i) => [name, new Actor(bodies[i].scene, clips, ROLES[name])])) as Record<keyof typeof ROLES, Actor>;
  // Nobody works in this sun without a nón lá.
  hat.scene.traverse((node) => {
    if (!(node instanceof Mesh)) return;
    node.castShadow = true;
    // It thins out together with its wearer when the camera comes close.
    thinNear(node.material);
    node.material.defines = { ...node.material.defines, PERSON: '' };
  });
  const wear = (name: keyof typeof HEIGHTS) => {
    const worn = hat.scene.clone();
    worn.position.set(0, HEIGHTS[name] - 0.115, name === 'bac-ba' ? -0.035 : 0);
    // Tipped back a little, so the face stays in the light.
    worn.rotation.x = -0.2;
    all[name].carry(worn, 'Head');
    return worn;
  };
  for (const name of ['player-nu', 'player-nam'] as const) {
    all[name].learnGrip();
    const worn = wear(name);
    pressHair(all[name].root, worn);
    tieHat(all[name].root, worn, name === 'player-nu' ? '#7d4a8c' : '#5b4630');
  }
  // Those who stand about outside put one on when it rains.
  const rainHats = (['ti', 'bac-ba'] as const).map(wear);
  all['co-sau'].carry(ticketTray(manager), 'Spine1');
  all.ma.habit = 'fan';
  all['bac-ba'].habit = 'hip';
  const { 'player-nu': nu, 'player-nam': nam, ...others } = all;
  return { leads: { nu, nam }, people: { player: nu, ...others }, clips, rainHats };
}

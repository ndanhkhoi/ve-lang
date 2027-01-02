import { type Object3D, Vector3 } from 'three';
import type { Action, Plot } from '../rules/farm-state';
import { type CropId, type FeedId, isCut, isDug } from '../rules/goods';
import type { Splash, Splashes } from '../gfx/splash';

/** What the body does. One kind of farm work can be several: rice is cut, tomatoes are picked, sweet potatoes are dug up. */
export type Job = 'till' | 'dig' | 'sow' | 'press' | 'strew' | 'water' | 'reap' | 'pick' | 'catch' | 'spray' | 'trap' | 'angle' | 'row';

/** Seeds are scattered; these grow from slips, crowns and stalks pressed into the soil one by one. */
const SLIPS: CropId[] = ['khoai', 'khom', 'sa', 'dua', 'bi', 'dua_leo', 'bap'];

export function jobFor(action: Action, plot: Plot, seed: CropId): Job {
  if (action === 'plant') return SLIPS.includes(seed) ? 'press' : 'sow';
  if (action === 'harvest') return isDug(plot.crop!) ? 'dig' : isCut(plot.crop!) ? 'reap' : 'pick';
  if (action === 'cure') return plot.pest === 'chuot' ? 'trap' : 'spray';
  return action === 'feed' ? 'strew' : action;
}

/** How long a job takes, and the moment in it, from 0 to 1, when the work is done. */
export const PACE: Record<Exclude<Job, 'angle' | 'row'>, { seconds: number; hit: number }> = {
  till: { seconds: 1.3, hit: 0.52 }, dig: { seconds: 1.3, hit: 0.52 }, sow: { seconds: 1.7, hit: 0.72 }, press: { seconds: 1.6, hit: 0.6 }, strew: { seconds: 1.9, hit: 0.72 },
  water: { seconds: 1.5, hit: 0.5 }, reap: { seconds: 1.15, hit: 0.5 }, pick: { seconds: 1.5, hit: 0.62 }, catch: { seconds: 1.3, hit: 0.5 },
  spray: { seconds: 1.9, hit: 0.6 }, trap: { seconds: 1.9, hit: 0.64 },
};

const GRAINS: Record<FeedId, Splash> = { phan: 'dung', dam: 'urea', kali: 'potash' };
/** When the hand lets go of what it scatters. */
const releases = (t: number) => (t > 0.27 && t < 0.42) || (t > 0.6 && t < 0.76);

export type Scene = {
  bits: Splashes; hand: Vector3; ahead: Vector3; plot: Vector3; feed: FeedId | null;
  /** Where the can pours from and the sprayer mists from. */
  spout(): Vector3; nozzle(): Vector3;
};

/** What flies, falls and drifts while a job goes on. */
export function during(job: Job, t: number, { bits, hand, ahead, plot, feed, spout, nozzle }: Scene): void {
  const floor = plot.y;
  const along = (forward: number, up: number) => ahead.clone().multiplyScalar(forward).setY(up);
  if (job === 'water' && t > 0.28 && t < 0.8) bits.throw('water', 6, spout(), along(0.9, -0.3), 0.28, floor);
  if (job === 'spray' && t > 0.24 && t < 0.84) bits.throw('mist', 7, nozzle(), along(1.5, -1.3), 0.4, floor);
  if (job === 'sow' && releases(t)) bits.throw('seed', 4, hand, along(1.5, 0.35), 0.45, floor);
  // Manure and fertiliser are laid low around the stem, not thrown.
  if (job === 'strew' && releases(t)) bits.throw(GRAINS[feed ?? 'phan'], 6, hand, along(0.25, -0.4), 0.28, floor);
}

/** The moment the work is done. */
export function done(job: Job, { bits, plot }: Scene, rice: boolean): void {
  const at = plot.clone().setY(plot.y + 0.06);
  const up = (speed: number) => new Vector3(0, speed, 0);
  if (job === 'till' || job === 'dig') bits.throw('soil', 34, at, up(1.9), 1.1, plot.y - 0.05);
  if (job === 'press') bits.throw('soil', 8, at, up(0.5), 0.4, plot.y - 0.03);
  if (job === 'trap') bits.throw('soil', 6, at, up(0.35), 0.35, plot.y - 0.03);
  if (job === 'reap') bits.throw(rice ? 'chaff' : 'leaf', 24, at.setY(plot.y + 0.3), up(1.2), 0.9, plot.y);
  if (job === 'pick') bits.throw('leaf', 7, at.setY(plot.y + 0.6), up(0.3), 0.5, plot.y);
}

/** The right hand of somebody, in the world. */
export const handOf = (root: Object3D): Vector3 => root.getObjectByName('mixamorigRightHand')!.getWorldPosition(new Vector3());

import { Vector3 } from 'three';
import type { Actor } from '../people/actor';
import { type Action, CROP_IDS, type FarmState, type Held, isCrop, itemName } from '../rules/farm-state';
import type { Hud } from '../ui/hud';
import { done, during, handOf, type Job, jobFor, PACE } from './jobs';
import { floorHeight, PLOTS } from '../world/layout';
import type { Sound } from '../core/sound';
import type { Splashes } from '../gfx/splash';
import { NOZZLE, SPOUT, TOOLS } from '../people/tools';

/** One piece of work on one plot, from the first movement to the last. */
export class FieldWork {
  private now: { action: Action; job: Exclude<Job, 'angle' | 'row'>; index: number; held: Held; time: number; done: boolean } | null = null;

  constructor(private bits: Splashes, private sound: Sound, private hud: Hud, private finished: (index: number, job: Job) => void) {}

  get busy(): boolean { return this.now !== null; }

  start(state: FarmState, index: number, held: Held): void {
    const action = state.nextAction(index, held)!;
    const job = jobFor(action, state.plots[index], isCrop(held) ? held : 'lua') as Exclude<Job, 'angle' | 'row'>;
    if (job === 'water') this.sound.water();
    if (job === 'spray') this.sound.cure();
    this.now = { action, job, index, held, time: 0, done: false };
  }

  update(delta: number, player: Actor, state: FarmState, facing: number): void {
    const { now } = this;
    if (!now) return;
    const { seconds, hit } = PACE[now.job];
    now.time += delta;
    const t = Math.min(now.time / seconds, 1);
    player.work(now.job, t);
    const { x, z } = PLOTS[now.index];
    const scene = {
      bits: this.bits, hand: handOf(player.root), ahead: new Vector3(Math.sin(facing), 0, Math.cos(facing)), plot: new Vector3(x, floorHeight({ x, z }) + 0.08, z),
      feed: now.action === 'feed' ? (now.held as 'phan' | 'dam' | 'kali') : null,
      spout: () => TOOLS.water!.localToWorld(SPOUT.clone()), nozzle: () => TOOLS.spray!.localToWorld(NOZZLE.clone()),
    };
    during(now.job, t, scene);
    if (!now.done && t >= hit) {
      now.done = true;
      const gained = state.work(now.index, now.held) ?? {};
      done(now.job, scene, 'lua' in gained);
      if (now.job === 'trap') this.sound.trap();
      else if (now.action !== 'water' && now.action !== 'cure') this.sound[now.action]();
      if (now.action === 'catch') this.hud.notice('+1 ốc bươu vàng', 'oc');
      for (const id of CROP_IDS) if (gained[id]) this.hud.notice(`+${gained[id]} ${itemName(id).toLowerCase()}`, id);
      this.finished(now.index, now.job);
    }
    if (t < 1) return;
    player.work(null);
    this.now = null;
  }
}

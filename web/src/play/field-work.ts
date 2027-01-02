import { Vector3 } from 'three';
import type { Sound } from '../core/sound';
import type { Splashes } from '../gfx/splash';
import type { Actor } from '../people/actor';
import { NOZZLE, SPOUT, TOOLS } from '../people/tools';
import { FarmState, type Held } from '../rules/farm-state';
import { CROP_IDS, type FeedId, isCrop, itemName } from '../rules/goods';
import type { Hud } from '../ui/hud';
import { floorHeight, PLOTS, type Point } from '../world/layout';
import { done, during, handOf, type Job, jobFor, PACE } from './jobs';

/** One piece of work on one plot, from the first movement to the last. */
type Work = Exclude<Job, 'angle' | 'row'>;
/** One piece of work: what the body does, where, what is strewn, and what comes of it at the moment it is done. */
type Task = { job: Work; place: Point; feed: FeedId | null; finish: () => { rice: boolean }; time: number; done: boolean };

export class FieldWork {
  private now: Task | null = null;

  constructor(private bits: Splashes, private sound: Sound, private hud: Hud, private finished: (index: number, job: Job) => void) {}

  get busy(): boolean { return this.now !== null; }

  /** The next job on a plot. */
  start(state: FarmState, index: number, held: Held): void {
    const action = state.nextAction(index, held)!;
    const job = jobFor(action, state.plots[index], isCrop(held) ? held : 'lua') as Work;
    this.chore(job, PLOTS[index], () => {
      const gained = state.work(index, held) ?? {};
      if (job === 'trap') this.sound.trap();
      else if (action !== 'water' && action !== 'cure') this.sound[action]();
      if (action === 'catch') this.hud.notice('+1 ốc bươu vàng', 'oc');
      for (const id of CROP_IDS) if (gained[id]) this.hud.notice(`+${gained[id]} ${itemName(id).toLowerCase()}`, id);
      this.finished(index, job);
      return { rice: 'lua' in gained };
    }, action === 'feed' ? (held as FeedId) : null);
  }

  /** Any other work, with the same movements: feeding hens, cutting grass. */
  chore(job: Work, place: Point, finish: Task['finish'], feed: FeedId | null = null): void {
    if (job === 'water') this.sound.water();
    if (job === 'spray') this.sound.cure();
    this.now = { job, place, feed, finish, time: 0, done: false };
  }

  update(delta: number, player: Actor, facing: number): void {
    const { now } = this;
    if (!now) return;
    const { seconds, hit } = PACE[now.job];
    now.time += delta;
    const t = Math.min(now.time / seconds, 1);
    player.work(now.job, t);
    const { x, z } = now.place;
    const scene = {
      bits: this.bits, hand: handOf(player.root), ahead: new Vector3(Math.sin(facing), 0, Math.cos(facing)), plot: new Vector3(x, floorHeight({ x, z }) + 0.08, z), feed: now.feed,
      spout: () => TOOLS.water!.localToWorld(SPOUT.clone()), nozzle: () => TOOLS.spray!.localToWorld(NOZZLE.clone()),
    };
    during(now.job, t, scene);
    if (!now.done && t >= hit) {
      now.done = true;
      done(now.job, scene, now.finish().rice);
    }
    if (t < 1) return;
    player.work(null);
    this.now = null;
  }
}

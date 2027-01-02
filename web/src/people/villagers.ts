import type { Scene } from 'three';
import { NEIGHBOUR_IDS, NEIGHBOURHOOD, type NeighbourId, type Stop, stopOf } from '../rules/neighbours';
import { floorHeight, type Point } from '../world/layout';
import type { Actor } from './actor';
import type { Habit } from './farm-moves';

/** Further away than this they are simply where they should be; nobody sees them walk. */
const WATCHED = 46;
const PACE = 1.15;

/** What each of them does with their hands, at every stop of their day. */
const HABITS: Record<NeighbourId, readonly (Habit | null)[]> = {
  'di-tu': ['hip'], 'co-thao': ['clasp'], 'ong-nam': ['tend', 'behind'], 'ba-bay': ['tend', 'fan'], 'be-men': [null], 'chu-hau': ['hip'], 'anh-lua': ['hip', 'behind'], 'thay-sau': ['behind'],
};

type Villager = { actor: Actor; stop: Stop | null; way: Point[] };

/** The rest of the hamlet, each going about their own day: from stop to stop along the paths, and indoors in the evening. */
export class Villagers {
  private all = new Map<NeighbourId, Villager>();

  /** `findWay` is how the guide finds its way, over the bridges and round the hedges. */
  constructor(private scene: Scene, private findWay: (from: Point, to: Point) => Point[]) {}

  add(id: NeighbourId, actor: Actor): void {
    actor.root.visible = false;
    this.scene.add(actor.root);
    this.all.set(id, { actor, stop: null, way: [] });
  }

  actor(id: NeighbourId): Actor | null { return this.all.get(id)?.actor ?? null; }

  get everybody(): Actor[] { return [...this.all.values()].map(({ actor }) => actor); }

  /** The nearest one within `reach` who is out of doors. */
  near(p: Point, reach: number): { id: NeighbourId; gap: number } | null {
    let best: { id: NeighbourId; gap: number } | null = null;
    for (const [id, { actor, stop }] of this.all) {
      const gap = Math.hypot(actor.root.position.x - p.x, actor.root.position.z - p.z);
      if (stop && gap < (best?.gap ?? reach)) best = { id, gap };
    }
    return best;
  }

  update(delta: number, hour: number, player: Point, sees: (actor: Actor) => boolean, speaking: string | null): void {
    for (const id of NEIGHBOUR_IDS) {
      const one = this.all.get(id);
      if (!one) continue;
      const { actor } = one;
      const { position } = actor.root;
      const stop = stopOf(id, hour);
      if (stop !== one.stop) {
        const watched = Math.hypot(position.x - player.x, position.z - player.z) < WATCHED;
        // Whoever can be seen walks over; the others are already there.
        if (stop && one.stop && watched) one.way = this.findWay(position, stop).slice(1);
        else if (stop) { position.set(stop.x, floorHeight(stop), stop.z); actor.root.rotation.y = stop.turn; one.way = []; }
        if (stop) { const mine = HABITS[id]; actor.habit = mine[Math.min((NEIGHBOURHOOD[id].day as readonly Stop[]).indexOf(stop), mine.length - 1)]; }
        one.stop = stop;
      }
      actor.root.visible = stop !== null && sees(actor);
      if (!stop) continue;
      actor.talking = speaking === id;
      const gap = Math.hypot(player.x - position.x, player.z - position.z);
      const ease = 1 - Math.exp(-5 * delta);
      const next = one.way[0];
      if (gap < 1.9) {
        actor.walk('standing_idle');
        actor.turnTo(Math.atan2(player.x - position.x, player.z - position.z), ease);
      } else if (next) {
        const [dx, dz] = [next.x - position.x, next.z - position.z];
        const far = Math.hypot(dx, dz);
        if (far < 0.12) one.way.shift();
        else {
          const step = Math.min(far, delta * PACE);
          position.x += (dx / far) * step;
          position.z += (dz / far) * step;
          actor.turnTo(Math.atan2(dx, dz), ease);
        }
        actor.walk('standard_walk', 0.92);
      } else {
        actor.walk('neutral_idle');
        actor.turnTo(stop.turn, ease * 0.5);
      }
      position.y = floorHeight(position);
      if (actor.root.visible) actor.update(delta);
    }
  }
}

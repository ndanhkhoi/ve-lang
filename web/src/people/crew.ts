import { type AnimationClip, type Material, Mesh, type Object3D, type Scene, Vector3 } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { FLOAT_BOATS } from '../world/waterways';
import { Actor } from './actor';

/** Who stands on which boat of the floating market, and how far they are turned from its bow. */
type Post = { file: string; boat: number; turn: number; /** Somebody who sits: where on the boat, and how high the seat is above its boards. */ bench?: { at: Vector3; /** What they face: the pot of soup. */ to: Vector3; seat: number } };
const POSTS: Post[] = [
  { file: 'v-chi', boat: 0, turn: 1.2 }, { file: 'v-anh', boat: 1, turn: -1.1 }, { file: 'v-chi', boat: 2, turn: -1.4 },
  { file: 'v-chi', boat: 5, turn: 0, bench: { at: new Vector3(-1.5, 0.14, 0), to: new Vector3(1.05, 0.14, 0), seat: 0.19 } },
];

/** The traders of the floating market: the people from the stalls once more, each on a deck that rocks. */
export class Crew {
  private all: { actor: Actor; post: Post }[] = [];
  private at = new Vector3();
  private to = new Vector3();

  constructor(private scene: Scene) {}

  /** Takes copies of somebody who has just arrived. */
  enlist(file: string, model: Object3D, clips: Map<string, AnimationClip>): void {
    for (const post of POSTS.filter((p) => p.file === file)) {
      const twin = clone(model);
      // Everybody blinks for themselves, so nobody shares a skin.
      twin.traverse((node) => { if (node instanceof Mesh) node.material = (node.material as Material).clone(); });
      const actor = new Actor(twin, clips, post.boat % 2 ? 'neutral_idle' : 'standing_idle');
      actor.habit = post.bench ? null : post.boat === 1 ? 'hip' : 'tend';
      actor.seat = post.bench?.seat ?? null;
      actor.root.visible = false;
      this.scene.add(actor.root);
      this.all.push({ actor, post });
    }
  }

  update(delta: number, open: boolean, deck: (boat: number, into: Vector3, place?: Vector3) => Vector3, sees: (p: Vector3) => boolean, watching: Object3D): void {
    for (const { actor, post: { boat, turn, bench } } of this.all) {
      actor.root.visible = open && sees(deck(boat, this.at, bench?.at));
      if (!actor.root.visible) continue;
      actor.root.position.copy(this.at);
      actor.root.rotation.y = FLOAT_BOATS[boat].turn + turn;
      if (bench) { deck(boat, this.to, bench.to).sub(this.at); actor.root.rotation.y = Math.atan2(this.to.x, this.to.z); }
      actor.watching = watching;
      actor.update(delta);
    }
  }
}

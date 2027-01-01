import { AnimationAction, AnimationClip, AnimationMixer, Group, LoopOnce, LoopRepeat, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import { FarmPoser } from './farm-moves';
import type { Action } from './farm-state';
import { TOOLS } from './tools';

export type Gait = 'breathing_idle' | 'neutral_idle' | 'standard_walk' | 'slow_run';
export type Move = 'waving' | 'cheering' | 'thankful' | 'head_nod_yes';

/** A person: a model that stands, walks and now and then does one thing. */
export class Actor {
  readonly root = new Group();
  private mixer: AnimationMixer;
  private gait: AnimationAction;
  private move: AnimationAction | null = null;
  private poser: FarmPoser;
  private job: { action: Action; t: number } | null = null;

  constructor(model: Object3D, private clips: Map<string, AnimationClip>, idle: Gait = 'breathing_idle') {
    this.root.add(model);
    model.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      node.castShadow = node.receiveShadow = true;
      // A skinned mesh moves away from the box it was measured in.
      node.frustumCulled = false;
      if (node.material instanceof MeshStandardMaterial) {
        node.material.envMapIntensity = 1.1;
      }
    });
    this.poser = new FarmPoser(this.root);
    this.mixer = new AnimationMixer(model);
    this.gait = this.action(idle).play();
    this.gait.time = Math.random() * 3;
    this.mixer.addEventListener('finished', () => this.finish());
  }

  private action(name: Gait | Move): AnimationAction {
    const clip = this.clips.get(name);
    if (!clip) throw new Error(`missing movement ${name}`);
    return this.mixer.clipAction(clip);
  }

  walk(name: Gait, speed = 1): void {
    const next = this.action(name);
    next.timeScale = speed;
    if (next === this.gait) return;
    next.reset().setLoop(LoopRepeat, Infinity).setEffectiveWeight(1).fadeIn(0.18).play();
    this.gait.fadeOut(0.18);
    this.gait = next;
  }

  /** Plays one movement in the given time, then goes back to standing. */
  once(name: Move, seconds: number): void {
    this.finish();
    const next = this.action(name);
    next.reset().setLoop(LoopOnce, 1).setEffectiveWeight(1);
    next.clampWhenFinished = true;
    next.timeScale = next.getClip().duration / seconds;
    next.fadeIn(0.12).play();
    this.gait.fadeOut(0.12);
    this.move = next;
  }

  private finish(): void {
    if (!this.move) return;
    this.move.fadeOut(0.2);
    this.move = null;
    this.gait.reset().setEffectiveWeight(1).fadeIn(0.2).play();
  }

  /** Shows farm work at a moment from 0 to 1; null puts the tool away. */
  work(action: Action | null, t = 0): void {
    const tool = this.job && TOOLS[this.job.action];
    if (tool && this.job!.action !== action) tool.removeFromParent();
    this.job = action && { action, t };
    const next = action && TOOLS[action];
    if (next && next.parent !== this.root) this.root.add(next);
  }

  turnTo(angle: number, amount = 1): void {
    const gap = Math.atan2(Math.sin(angle - this.root.rotation.y), Math.cos(angle - this.root.rotation.y));
    this.root.rotation.y += gap * amount;
  }

  update(delta: number): void {
    this.mixer.update(delta);
    if (this.job) this.poser.apply(this.job.action, this.job.t, TOOLS[this.job.action]);
  }
}

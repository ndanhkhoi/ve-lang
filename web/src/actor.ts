import { AnimationAction, AnimationClip, AnimationMixer, Group, LoopOnce, LoopRepeat, Mesh, MeshStandardMaterial, type Object3D, Vector2 } from 'three';
import { share } from './look';
import { clearView } from './materials';
import { FarmPoser } from './farm-moves';
import type { Action } from './farm-state';
import { TOOLS } from './tools';

export type Gait = 'breathing_idle' | 'neutral_idle' | 'standing_idle' | 'happy_idle' | 'bored_idle' | 'standard_walk' | 'slow_run';
export type Move = 'waving' | 'cheering' | 'thankful' | 'head_nod_yes';

/** A person: a model that stands, walks and now and then does one thing. */
export class Actor {
  readonly root = new Group();
  private mixer: AnimationMixer;
  private gait: AnimationAction;
  private move: AnimationAction | null = null;
  private poser: FarmPoser;
  /** How high this person is wet (in the world), and how wet, from 1 down to 0. */
  private soaked = { value: new Vector2(0, 0) };
  private wetTo = 0;
  /** Who this person looks at when they come near. */
  watching: Object3D | null = null;
  private interest = 0;
  /** Height of the seat when this person is sitting. */
  seat: number | null = null;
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
        node.material.onBeforeCompile = (shader) => {
          share(shader);
          shader.uniforms.soaked = this.soaked;
          clearView(shader);
          // Cloth and hair that were under water are darker and shine, up to an uneven line.
          shader.fragmentShader = `uniform vec2 soaked;\n${shader.fragmentShader}`.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
            float soak = soaked.y * (1.0 - smoothstep(-0.05, 0.05, vFogPlace.y - soaked.x + 0.03 * sin(vFogPlace.x * 31.0 + vFogPlace.z * 27.0)));
            diffuseColor.rgb *= 1.0 - 0.42 * soak;
            roughnessFactor = mix(roughnessFactor, 0.34, soak * 0.8);`);
        };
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

  /** `depth` is how deep this person stands in water; out of it, clothes dry in about a minute. */
  soak(depth: number, delta: number): void {
    const wet = this.soaked.value;
    if (depth > 0.04) {
      this.wetTo = Math.max(wet.y > 0.05 ? this.wetTo : 0, depth + 0.06);
      wet.y = 1;
    } else wet.y = Math.max(0, wet.y - delta / 60);
    wet.x = this.root.position.y + this.wetTo;
  }
  /** True while drops still fall from wet clothes. */
  get dripping(): boolean { return this.soaked.value.y > 0.75; }

  turnTo(angle: number, amount = 1): void {
    const gap = Math.atan2(Math.sin(angle - this.root.rotation.y), Math.cos(angle - this.root.rotation.y));
    this.root.rotation.y += gap * amount;
  }

  update(delta: number): void {
    this.mixer.update(delta);
    if (this.seat !== null) this.poser.sit(this.seat, this.move === null);
    if (this.watching) {
      const eyes = this.watching.position.clone();
      const near = eyes.distanceTo(this.root.position);
      this.interest += ((near < 5.5 ? 0.85 : 0) - this.interest) * (1 - Math.exp(-3.5 * delta));
      if (this.interest > 0.02) this.poser.glance(eyes.setY(eyes.y + 1.45), this.interest);
    }
    if (this.job) this.poser.apply(this.job.action, this.job.t, TOOLS[this.job.action]);
  }
}

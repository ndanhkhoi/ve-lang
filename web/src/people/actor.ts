import { AnimationAction, AnimationClip, AnimationMixer, Color, DoubleSide, Group, LoopOnce, LoopRepeat, Mesh, MeshStandardMaterial, type Object3D, Quaternion, SkinnedMesh, Vector2, Vector3 } from 'three';
import { clock } from '../core/clock';
import { share } from '../gfx/look';
import { clearView, thinNear } from '../gfx/materials';
import { Shape } from '../gfx/shapes';
import { touch } from '../gfx/touch';
import type { Job } from '../play/jobs';
import type { ToolId } from '../rules/goods';
import { underRoof } from '../world/layout';
import { FarmPoser, type Habit } from './farm-moves';
import { teachGrip } from './grip';
import { BASKETS, CARRIED, reachOf, TOOLS } from './tools';

/** A tool that stands on its blade. */
const UPRIGHT = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI));

/** Metres from the camera. */
const FAR = 8;

const FAN = new Mesh(new Shape().sheet([0, 0.06, 0.12, 0.2, 0.27, 0.32, 0.345].map((y, i) => [-1, -0.5, 0, 0.5, 1].map((u) => new Vector3(u * [0.014, 0.014, 0.07, 0.115, 0.115, 0.08, 0.02][i], y, 0.018 * u * u))), (i, j) => [j, i], (i, j) => new Color('#cdb389').multiplyScalar(0.86 + 0.07 * ((i + j) % 3))).build(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: DoubleSide }));
FAN.castShadow = true;
(FAN.material as MeshStandardMaterial).defines = { PERSON: '' };
thinNear(FAN.material as MeshStandardMaterial);

export type Gait = 'breathing_idle' | 'neutral_idle' | 'standing_idle' | 'happy_idle' | 'bored_idle' | 'standard_walk' | 'slow_run';
export type Move = 'waving' | 'cheering' | 'thankful' | 'head_nod_yes';

/** Ways to stand about. */
const REST: Gait[] = ['breathing_idle', 'neutral_idle', 'standing_idle', 'happy_idle'];

/** A person: a model that stands, walks and now and then does one thing. */
/** Jobs whose tool leaves the left hand free. */
const ONE_HANDED: Job[] = ['water', 'reap'];

export class Actor {
  readonly root = new Group();
  private mixer: AnimationMixer;
  private gait: AnimationAction;
  private move: AnimationAction | null = null;
  private poser: FarmPoser;
  /** How high this person is wet (in the world), and how wet, from 1 down to 0. */
  private soaked = { value: new Vector2(0, 0) };
  private wetTo = 0;
  /** How high the neck is (in the world), and how much rain the clothes below it have taken up, from 0 to 1. */
  private rained = { value: new Vector2(0, 0) };
  private neck: Object3D | null = null;
  /** Who this person looks at when they come near. */
  watching: Object3D | null = null;
  private interest = 0;
  /** The rail this person holds while balancing, and with which hand. */
  rail: { at: Vector3; right: boolean } | null = null;
  private gripped = { at: new Vector3(), right: true };
  private hold = 0;
  /** Seconds since the one they watch was last near, and until they shift their weight. */
  private alone = 15;
  /** Whether this person changes stance while standing about; somebody who walks the lane does not. */
  restless = true;
  private settled = 4 + Math.random() * 6;
  /** Height of the seat when this person is sitting. */
  seat: number | null = null;
  /** How far the eyes are closed and the mouth is open. */
  private face = { value: new Vector2(0, 0) };
  private nextBlink = 1 + Math.random() * 3;
  /** True while this person says something. */
  talking = false;
  /** The body, once its hands can close, and how far the right and the left one are. */
  private body: SkinnedMesh | null = null;
  private closed = [0, 0];
  private job: { kind: Job; t: number } | null = null;

  private feet: Object3D[] = [];
  private bob = 0;

  constructor(private model: Object3D, private clips: Map<string, AnimationClip>, idle: Gait = 'breathing_idle') {
    this.root.add(model);
    model.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      node.castShadow = node.receiveShadow = true;
      // A skinned mesh moves away from the box it was measured in.
      node.frustumCulled = false;
      if (node.material instanceof MeshStandardMaterial) {
        node.material.envMapIntensity = 0.9;
        // People are never thinned out to open the view.
        node.material.defines = { ...node.material.defines, PERSON: '' };
        // The bright grading deepens warm colours; this keeps skin as light as it was drawn.
        node.material.color.setRGB(1.02, 1.05, 1.1);
        // Made people carry pictures of closed eyes and a speaking mouth where glowing parts would be.
        const living = node.geometry.hasAttribute('_face') ? node.material.emissiveMap : null;
        node.material.emissiveMap = null;
        node.material.customProgramCacheKey = () => `person ${living !== null}`;
        node.material.onBeforeCompile = (shader) => {
          share(shader);
          if (living) {
            shader.uniforms.living = { value: living };
            shader.uniforms.face = this.face;
            shader.vertexShader = `attribute vec3 _face;\nvarying vec3 vFace;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFace = _face;');
            shader.fragmentShader = `uniform sampler2D living;\nuniform vec2 face;\nvarying vec3 vFace;\n${shader.fragmentShader}`.replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
              {
                float mouth = step(0.55, vFace.y);
                vec2 at = clamp(vFace.xy, 0.01, 0.99);
                vec4 other = texture2D(living, vec2((at.x + mouth) * 0.5, at.y));
                diffuseColor.rgb = mix(diffuseColor.rgb, other.rgb, other.a * smoothstep(0.3, 0.8, vFace.z) * mix(face.x, face.y, mouth));
              }`);
          }
          shader.uniforms.soaked = this.soaked;
          shader.uniforms.rained = this.rained;
          clearView(shader);
          // Cloth and hair that were under water are darker and shine, up to an uneven line.
          shader.fragmentShader = `uniform vec2 soaked, rained;\n${shader.fragmentShader}`.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
            float soak = soaked.y * (1.0 - smoothstep(-0.05, 0.05, vFogPlace.y - soaked.x + 0.03 * sin(vFogPlace.x * 31.0 + vFogPlace.z * 27.0)));
            // Rain wets shoulders and sleeves more than what hangs below them, and hardly a face under a hat.
            soak = max(soak, rained.y * (1.0 - 0.75 * smoothstep(-0.02, 0.06, vFogPlace.y - rained.x)) * (0.72 + 0.14 * sin(vFogPlace.x * 23.0 + vFogPlace.y * 17.0)));
            diffuseColor.rgb *= 1.0 - 0.42 * soak;
            roughnessFactor = mix(roughnessFactor, 0.34, soak * 0.8);`)
            // A soft rim of sky light lifts people off grass and soil.
            .replace('#include <opaque_fragment>', `outgoingLight += (diffuseColor.rgb * 0.7 + 0.06) * irradiance * 0.32 * pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.5);
            #include <opaque_fragment>`);
        };
      }
    });
    this.feet = ['RightFoot', 'LeftFoot'].map((name) => model.getObjectByName(`mixamorig${name}`)).filter((foot) => foot !== undefined);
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
    next.reset().setLoop(LoopRepeat, Infinity).setEffectiveWeight(1).fadeIn(0.26).play();
    this.gait.fadeOut(0.26);
    this.gait = next;
  }

  /** For people who hold things. */
  learnGrip(): void {
    this.root.traverse((node) => { if (node instanceof SkinnedMesh && !this.body) { this.body = node; teachGrip(node); } });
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

  /** What this person walks about with in the right hand; null for empty hands. */
  take(tool: ToolId | null): void {
    if (this.carried) CARRIED[this.carried].tool.removeFromParent();
    this.carried = tool;
  }
  private carried: ToolId | null = null;
  /** Where the camera is. */
  static readonly eye = new Vector3();
  private owed = 0;
  private skipped = false;
  /** What the hands do when there is nothing else to do. */
  habit: Habit | null = null;
  private settledIn = 0;
  /** How far this person has sunk into standing at ease. */
  private eased = 0;
  private fan: Object3D | null = null;
  /** Quạt mo cau: cut from the sheath of an areca leaf, flat in the right hand. */
  private waveFan(): void {
    this.palm ??= this.root.getObjectByName('mixamorigRightHand')!;
    if (!this.fan) this.root.add(this.fan = FAN.clone());
    this.fan.visible = this.settledIn > 0.5;
    this.root.worldToLocal(this.palm.getWorldPosition(this.fan.position));
    this.fan.position.z += 0.05;
    this.fan.rotation.set(0.25, 0.5 * Math.cos((clock.value + this.root.id) * 4.6), 0.35);
  }
  /** How long this person has stood, and how far what they carry has been set down since. */
  private still = 0;
  private rested = 0;
  /** How far the arm has been brought up to hold something over the shoulder. */
  private lifted = 0;
  /** Wading, balancing or talking: the tool is put away until the hands are free again. */
  handsFull = false;

  /** Keeps the tool in the palm while the arm swings. During a job the job decides where its own tool is. */
  private bear(): void {
    if (!this.carried) return;
    if (this.handsFull) return void CARRIED[this.carried].tool.removeFromParent();
    const { tool, pitch, behind } = CARRIED[this.carried];
    const busy = this.job && TOOLS[this.job.kind];
    if (this.job && busy !== tool) return void tool.removeFromParent();
    if (busy === tool && tool.visible && tool.scale.x > 0.5) return;
    if (tool.parent !== this.root) this.root.add(tool);
    tool.visible = true;
    tool.scale.setScalar(1);
    const over = pitch > Math.PI / 2;
    // Over the shoulder the blade hangs down behind the back.
    tool.rotation.set(-pitch, over ? -0.24 : 0, over ? Math.PI : 0);
    this.palm ??= this.root.getObjectByName('mixamorigRightHand') ?? this.root.getObjectByName('mixamorig:RightHand')!;
    this.root.worldToLocal(this.palm.getWorldPosition(tool.position));
    if (over) {
      // Standing still, its blade rests on the ground and the hand on its handle.
      tool.quaternion.slerp(UPRIGHT, this.rested);
      tool.position.y += (reachOf(tool) - tool.position.y) * this.rested;
      return;
    }
    tool.position.y -= 0.07 + Math.sin(pitch) * behind;
    tool.position.z -= Math.cos(pitch) * behind;
  }
  private palm: Object3D | null = null;

  /** Shows farm work at a moment from 0 to 1; null puts the tool away. */
  work(kind: Job | null, t = 0): void {
    if (this.job && this.job.kind !== kind) for (const thing of this.things(this.job.kind)) thing.removeFromParent();
    this.job = kind && { kind, t };
    if (kind) for (const thing of this.things(kind)) if (thing.parent !== this.root) this.root.add(thing);
  }
  private things(kind: Job): Object3D[] { return [TOOLS[kind], BASKETS[kind]].filter((thing): thing is Object3D => !!thing); }

  /** `depth` is how deep this person stands in water; out of it, clothes dry in about a minute. */
  soak(depth: number, delta: number): void {
    const wet = this.soaked.value;
    if (depth > 0.04) {
      this.wetTo = Math.max(wet.y > 0.05 ? this.wetTo : 0, depth + 0.06);
      wet.y = 1;
    } else wet.y = Math.max(0, wet.y - delta / 60);
    wet.x = this.root.position.y + this.wetTo;
  }
  /**
   * Gives this person something to wear or carry that follows one bone from then on. `thing` is placed as it should be
   * on somebody standing at the origin. Before the first movement, while the model still stands as it was made.
   */
  carry(thing: Object3D, bone: string): void {
    const part = this.root.getObjectByName(`mixamorig${bone}`) ?? this.root.getObjectByName(`mixamorig:${bone}`);
    if (!part) return;
    this.root.add(thing);
    this.root.updateMatrixWorld(true);
    part.attach(thing);
  }

  /** Out in the rain clothes are wet through in a quarter of a minute; under a roof they take a minute to dry. */
  private getRained(delta: number): void {
    const wet = this.rained.value;
    const out = touch.raining.value > 0 && !underRoof(this.root.position);
    wet.y = Math.min(Math.max(wet.y + (out ? delta / 15 : -delta / 60), 0), 1);
    if (!wet.y) return;
    this.neck ??= this.root.getObjectByName('mixamorigNeck') ?? this.root;
    wet.x = this.neck.getWorldPosition(new Vector3()).y + 0.04;
  }

  /** True while drops still fall from wet clothes. */
  get dripping(): boolean { return this.soaked.value.y > 0.75; }

  /** The moves came without the rise and fall of the body: walking, it is highest where the feet pass; running, where they are apart. */
  private rise(delta: number): void {
    const name = this.gait.getClip().name;
    const way = name === 'standard_walk' ? 1 : name === 'slow_run' ? -1 : 0;
    let want = 0;
    if (way && this.feet.length === 2) {
      const [a, b] = this.feet.map((foot) => foot.getWorldPosition(new Vector3()));
      const apart = Math.min(1, Math.hypot(a.x - b.x, a.z - b.z) / 0.6);
      want = way > 0 ? 0.026 * (1 - apart) : 0.05 * apart;
    }
    this.bob += (want - this.bob) * (1 - Math.exp(-22 * delta));
    this.model.position.y = this.bob;
  }

  turnTo(angle: number, amount = 1): void {
    const gap = Math.atan2(Math.sin(angle - this.root.rotation.y), Math.cos(angle - this.root.rotation.y));
    this.root.rotation.y += gap * amount;
  }

  update(delta: number): void {
    // From afar nobody sees that somebody moves only every other frame.
    this.owed += delta;
    const near = this.root.position.distanceToSquared(Actor.eye) < FAR * FAR;
    if (!near && (this.skipped = !this.skipped)) return;
    delta = this.owed;
    this.owed = 0;
    this.mixer.update(delta);
    this.rise(delta);
    this.getRained(delta);
    this.nextBlink -= delta;
    // Lids fall fast and rise a little slower. Now and then they blink twice.
    if (this.nextBlink < -0.24) this.nextBlink = Math.random() < 0.15 ? 0.12 : 2 + Math.random() * 3.5;
    const t = -this.nextBlink;
    const open = this.talking ? 0.5 + 0.5 * Math.sin(this.gait.time * 13) * Math.sin(this.gait.time * 5.3 + 1) : 0;
    this.face.value.set(t <= 0 ? 0 : t < 0.09 ? t / 0.09 : Math.max(0, 1 - (t - 0.09) / 0.15), this.face.value.y + (open - this.face.value.y) * (1 - Math.exp(-18 * delta)));
    if (this.seat !== null) this.poser.sit(this.seat, this.move === null);
    else this.poser.straighten();
    if (this.rail) Object.assign(this.gripped, this.rail);
    this.hold += ((this.rail ? 1 : 0) - this.hold) * (1 - Math.exp(-7 * delta));
    if (this.hold > 0.02) this.poser.balance(this.gripped.at, this.gripped.right, this.hold);
    this.still = this.gait.getClip().name.endsWith('idle') ? this.still + delta : 0;
    const idle = this.habit && !this.job && !this.move && !this.rail && this.still > 0.3 && !(this.talking && this.habit === 'tend');
    const atEase = this.still > 0.25 && this.seat === null && !this.job && !this.move && !this.rail;
    this.eased += ((atEase ? 1 : 0) - this.eased) * (1 - Math.exp(-(atEase ? 3.5 : 12) * delta));
    if (this.eased > 0.02 && near) this.poser.stance(clock.value + this.root.id * 7, this.eased, this.carried === null || this.handsFull);
    this.settledIn += ((idle ? 1 : 0) - this.settledIn) * (1 - Math.exp(-4 * delta));
    if (this.habit && this.settledIn > 0.02) this.poser.habit(this.habit, clock.value + this.root.id, this.settledIn);
    if (this.habit === 'fan') this.waveFan();
    if (this.watching) {
      const eyes = this.watching.position.clone();
      const gap = eyes.distanceTo(this.root.position);
      // Somebody who has been away for a while gets a wave.
      if (gap < 4.6 && this.alone > 20 && !this.talking && !this.move) this.once('waving', 2.1);
      this.alone = gap < 6 ? 0 : this.alone + delta;
      if (this.restless && this.seat === null && (this.settled -= delta) < 0) {
        this.settled = 7 + Math.random() * 8;
        this.walk(REST[Math.floor(Math.random() * REST.length)]);
      }
      this.interest += ((gap < 5.5 ? 0.85 : 0) - this.interest) * (1 - Math.exp(-3.5 * delta));
      if (this.interest > 0.02) this.poser.glance(eyes.setY(eyes.y + 1.45), this.interest);
    }
    if (this.body) {
      const tool = this.job && TOOLS[this.job.kind] !== null;
      const want: unknown[] = [tool || (this.carried !== null && !this.handsFull) || (this.rail && this.rail.right), (tool && !ONE_HANDED.includes(this.job!.kind)) || (this.job && BASKETS[this.job.kind]) || (this.rail && !this.rail.right)];
      this.closed = this.closed.map((now, i) => now + ((want[i] ? 1 : 0.12) - now) * (1 - Math.exp(-10 * delta)));
      this.body.morphTargetInfluences = this.closed;
    }
    const over = this.carried !== null && !this.job && !this.handsFull && CARRIED[this.carried].pitch > Math.PI / 2;
    this.lifted += ((over ? 1 : 0) - this.lifted) * (1 - Math.exp(-9 * delta));
    this.rested += ((over && this.still > 0.5 ? 1 : 0) - this.rested) * (1 - Math.exp(-7 * delta));
    if (this.lifted > 0.02) this.poser.shoulder(this.lifted * (1 - this.rested));
    if (this.rested > 0.02) this.poser.lean(this.rested);
    if (this.job) this.poser.apply(this.job.kind, this.job.t, TOOLS[this.job.kind], BASKETS[this.job.kind] ?? null);
    this.bear();
  }
}

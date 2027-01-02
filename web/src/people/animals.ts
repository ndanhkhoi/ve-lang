import { Color, DoubleSide, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, type Material, Matrix4, Mesh, MeshStandardMaterial, Quaternion, type Scene, Vector3 } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clock } from '../core/clock';
import { share } from '../gfx/look';
import { inMetres } from '../gfx/materials';
import { random, Shape } from '../gfx/shapes';
import { ring, touch } from '../gfx/touch';
import { canStand, COOP, groundHeight, type Point, shore, water } from '../world/layout';
import { Buffalo } from './buffalo';
import { Dog } from './dog';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const hex = (color: string) => new Color(color);
const UP = V(0, 1, 0);

/** A model from the designer's picture, and where it bends: metres from the ground, facing +z. */
type Kind = { file: string; /** Top of the legs. */ hip: number; /** Where the neck starts: height and distance ahead. */ neck: [number, number]; deep: number };
const DUCK: Kind = { file: 'duck', hip: 0.12, neck: [0.25, 0.07], deep: 0.15 };
const HEN: Kind = { file: 'hen', hip: 0.13, neck: [0.24, 0.05], deep: 0 };
const ROOSTER: Kind = { file: 'rooster', hip: 0.17, neck: [0.33, 0.06], deep: 0 };

/** Legs that step and a head that pecks and looks about, all bent while drawing. `motion` is step, walking, pecking, looking. */
function alive(material: Material, kind: Kind): void {
  const glsl = (v: number) => v.toFixed(3);
  material.onBeforeCompile = (shader) => {
    share(shader);
    shader.vertexShader = `attribute vec4 motion;\n${shader.vertexShader}`.replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
      float leg = clamp((${glsl(kind.hip)} - position.y) / ${glsl(kind.hip)}, 0.0, 1.0);
      float side = position.x > 0.0 ? 0.0 : 3.1416;
      transformed.z += leg * motion.y * 0.075 * sin(motion.x + side);
      transformed.y += leg * motion.y * 0.03 * max(0.0, cos(motion.x + side));
      float head = smoothstep(${glsl(kind.neck[0] - 0.05)}, ${glsl(kind.neck[0] + 0.07)}, position.y) * smoothstep(${glsl(kind.neck[1] - 0.09)}, ${glsl(kind.neck[1] + 0.01)}, position.z);
      vec2 arm = vec2(transformed.y - ${glsl(kind.neck[0])}, transformed.z - ${glsl(kind.neck[1])});
      float peck = head * motion.z;
      vec2 down = vec2(arm.x * cos(peck) - arm.y * sin(peck), arm.x * sin(peck) + arm.y * cos(peck));
      transformed.yz += down - arm;
      float look = head * head * motion.w;
      vec2 flat2 = vec2(transformed.x, transformed.z - ${glsl(kind.neck[1])});
      transformed.xz += vec2(flat2.x * cos(look) + flat2.y * sin(look), -flat2.x * sin(look) + flat2.y * cos(look)) - flat2;`);
  };
  material.customProgramCacheKey = () => `bird ${kind.file}`;
}

type Mind = { at: Point; yaw: number; goal: Point | null; rest: number; speed: number; peck: number; stride: number; home: Point; reach: number; scare: number; hurry: number };

/** One kind of bird, drawn in one call however many there are. */
class Flock {
  private minds: Mind[];
  private mesh: InstancedMesh | null = null;
  private motion: InstancedBufferAttribute;
  private r: ReturnType<typeof random>;
  private bent: [number, number][] = [];

  constructor(scene: Scene, models: GLTFLoader, private kind: Kind, count: number, home: Point, reach: number, private swims: boolean, seed: number) {
    this.r = random(seed);
    this.motion = new InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
    this.minds = Array.from({ length: count }, () => {
      const at = this.pick(home, reach) ?? home;
      return { at, yaw: this.r(0, 6.3), goal: null, rest: this.r(0, 4), speed: 0, peck: this.r(0, 9), stride: 0, home, reach, scare: 0, hurry: this.r(0.85, 1.15) };
    });
    models.load(`models/${kind.file}.glb`, (gltf) => {
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((node) => {
        if (!(node instanceof Mesh)) return;
        const geometry = inMetres(node);
        geometry.setAttribute('motion', this.motion);
        alive(node.material as Material, kind);
        this.mesh = new InstancedMesh(geometry, node.material as Material, count);
        this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        this.mesh.castShadow = this.mesh.receiveShadow = true;
        this.mesh.frustumCulled = false;
        scene.add(this.mesh);
      });
    });
  }

  /** Whether the player's boat lies here. */
  private aboard(p: Point): boolean {
    const { x, y: z, z: turn } = touch.boat.value;
    const [dx, dz] = [p.x - x, p.z - z];
    return Math.abs(dx * Math.sin(turn) + dz * Math.cos(turn)) < 2.5 && Math.abs(dx * Math.cos(turn) - dz * Math.sin(turn)) < 1;
  }
  private fits(p: Point): boolean { return this.swims ? shore(p) > 0.75 && !this.aboard(p) : canStand(p) && shore(p) < -0.35; }

  private pick(around: Point, reach: number): Point | null {
    for (let i = 0; i < 24; i++) {
      const a = this.r(0, 6.3);
      const d = Math.sqrt(this.r()) * reach;
      const p = { x: around.x + Math.sin(a) * d, z: around.z + Math.cos(a) * d };
      if (this.fits(p)) return p;
    }
    return null;
  }

  /** Returns true the moment the flock takes fright. */
  update(delta: number, player: Point, asleep: boolean): boolean {
    let startled = false;
    // Hens go in at dusk and when it rains; ducks could not care less.
    const indoors = !this.swims && (asleep || touch.raining.value > 0);
    if (this.mesh) this.mesh.visible = !indoors;
    if (indoors) return false;
    const t = clock.value;
    const world = new Matrix4();
    const turn = new Quaternion();
    const one = V(1, 1, 1);
    this.minds.forEach((m, i) => {
      const away = Math.hypot(m.at.x - player.x, m.at.z - player.z);
      if (away < (this.swims ? 2.6 : 1.5) && m.scare <= 0) {
        m.scare = 1.6;
        startled = true;
        const k = 3.2 / (away + 0.01);
        const flee = { x: m.at.x + (m.at.x - player.x) * k, z: m.at.z + (m.at.z - player.z) * k };
        m.goal = this.fits(flee) ? flee : this.pick(m.at, 3.5);
      }
      m.scare -= delta;
      if (!m.goal && (m.rest -= delta) < 0 && !asleep) m.goal = this.pick(this.swims && i ? this.minds[0].at : m.home, this.swims && i ? 1.8 : m.reach);
      const top = (this.swims ? 0.3 : 0.55) * m.hurry * (m.scare > 0 ? 3 : 1);
      if (m.goal) {
        const [dx, dz] = [m.goal.x - m.at.x, m.goal.z - m.at.z];
        const gap = Math.atan2(Math.sin(Math.atan2(dx, dz) - m.yaw), Math.cos(Math.atan2(dx, dz) - m.yaw));
        m.yaw += gap * (1 - Math.exp(-(this.swims ? 1.6 : 6) * delta));
        m.speed += (top * Math.max(0, Math.cos(gap)) - m.speed) * (1 - Math.exp(-3 * delta));
        const next = { x: m.at.x + Math.sin(m.yaw) * m.speed * delta, z: m.at.z + Math.cos(m.yaw) * m.speed * delta };
        if (this.fits(next) || (this.swims && this.aboard(m.at))) m.at = next;
        else m.goal = null;
        if (Math.hypot(dx, dz) < 0.15) m.goal = null;
        if (!m.goal) m.rest = this.r(1, this.swims ? 7 : 5);
      } else m.speed *= Math.exp(-3 * delta);
      const before = Math.floor(m.stride / 0.7);
      m.stride += m.speed * delta;
      if (this.swims && Math.floor(m.stride / 0.7) !== before) ring(m.at.x, m.at.z, 0.22);

      const walking = Math.min(1, m.speed / 0.3);
      const step = m.stride * 34;
      const y = this.swims ? water.level - this.kind.deep + 0.007 * Math.sin(t * 2 + i) : groundHeight(m.at) + 0.008 * walking * Math.abs(Math.sin(step));
      turn.setFromAxisAngle(UP, m.yaw).multiply(new Quaternion().setFromAxisAngle(V(0, 0, 1), walking * 0.06 * Math.sin(step) * (this.swims ? 0.4 : 1)));
      world.compose(V(m.at.x, y, m.at.z), turn, one.setScalar(m.hurry * 0.3 + 0.7));
      this.mesh?.setMatrixAt(i, world);
      // Standing, it pecks in little bursts and looks about; walking, the head nods with the step.
      m.peck += delta;
      const burst = (m.peck + i * 1.7) % 5.2;
      const down = !this.swims && !asleep && walking < 0.2 && burst < 2.2 ? 0.7 + 0.75 * Math.max(0, Math.sin(burst * 8.5)) : asleep ? 0.5 : 0;
      const at = this.bent[i] ??= [0, 0];
      at[0] += (down + walking * 0.1 * Math.sin(step * 2) - at[0]) * (1 - Math.exp(-14 * delta));
      at[1] += ((walking < 0.2 && !down ? 0.8 * Math.sin(t * 0.7 + i * 2) : 0) - at[1]) * (1 - Math.exp(-6 * delta));
      this.motion.setXYZW(i, this.swims ? t * 5 + i : step, this.swims ? 0.5 : walking, at[0], at[1]);
    });
    this.motion.needsUpdate = true;
    if (this.mesh) this.mesh.instanceMatrix.needsUpdate = true;
    return startled;
  }
}

/** Cò: white egrets that stalk the beds and lift off when somebody comes near. */
class Egrets {
  private birds: { root: Group; wings: Mesh[]; fly: number; from: Vector3; to: Vector3; wait: number }[];
  constructor(scene: Scene, models: GLTFLoader, private perches: Point[], count: number) {
    const white = new MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: DoubleSide });
    const wing = new Shape();
    for (let i = 0; i < 7; i++) wing.blade({ at: V(i * 0.055, 0, 0.05), yaw: Math.PI - i * 0.1, pitch: -0.05, length: 0.24 - i * 0.008, width: 0.085, segments: 2, color: hex('#dddcd5'), tip: hex('#dcdbd2') });
    const w = wing.build();
    this.birds = Array.from({ length: count }, (_, i) => {
      const root = new Group();
      const wings = [1, -1].map((side) => {
        const mesh = new Mesh(w, white);
        mesh.position.set(side * 0.05, 0.5, 0.02);
        mesh.scale.x = side;
        root.add(mesh);
        return mesh;
      });
      const p = perches[i % perches.length];
      root.position.set(p.x, groundHeight(p), p.z);
      scene.add(root);
      return { root, wings, fly: 0, from: new Vector3(), to: new Vector3(), wait: 15 + i * 23 };
    });
    models.load('models/egret.glb', ({ scene: body }) => {
      body.traverse((node) => { node.castShadow = node instanceof Mesh; });
      for (const bird of this.birds) bird.root.add(body.clone());
    });
  }

  update(delta: number, player: Point): void {
    const t = clock.value;
    for (const [i, bird] of this.birds.entries()) {
      const { root } = bird;
      if (!bird.fly) {
        bird.wait -= delta;
        if (Math.hypot(root.position.x - player.x, root.position.z - player.z) > 4.5 && bird.wait > 0) {
          root.rotation.set(0, root.rotation.y + Math.sin(t * 0.3 + i) * delta * 0.25, 0);
          for (const wing of bird.wings) wing.scale.setScalar(0.001);
          continue;
        }
        const far = this.perches.filter((p) => Math.hypot(p.x - player.x, p.z - player.z) > 8 && Math.hypot(p.x - root.position.x, p.z - root.position.z) > 3);
        const goal = far[Math.floor(Math.random() * far.length)];
        if (!goal) continue;
        bird.from.copy(root.position);
        bird.to.set(goal.x, groundHeight(goal), goal.z);
        bird.fly = 0.0001;
      }
      const length = bird.from.distanceTo(bird.to);
      bird.fly = Math.min(1, bird.fly + (delta * 4.2) / (length + 4));
      const s = bird.fly * bird.fly * (3 - 2 * bird.fly);
      root.position.lerpVectors(bird.from, bird.to, s).y += Math.sin(Math.PI * s) * Math.min(5, 1.5 + length * 0.2);
      root.rotation.set(-0.25 * Math.cos(Math.PI * s), Math.atan2(bird.to.x - bird.from.x, bird.to.z - bird.from.z), 0);
      const open = Math.min(1, bird.fly * 12, (1 - bird.fly) * 12);
      bird.wings.forEach((wing, k) => {
        const side = k ? -1 : 1;
        wing.scale.set(side * open, open, open);
        wing.rotation.z = side * (0.15 + 0.75 * Math.sin(t * 9 + i));
      });
      if (bird.fly === 1) Object.assign(bird, { fly: 0, wait: 25 + Math.random() * 50 });
    }
  }
}

/** The birds of the hamlet. `calls` are the sounds they make; `pan` is how far to the side. */
export class Animals {
  private ducks: Flock;
  private hens: Flock;
  private egrets: Egrets;

  constructor(scene: Scene, models: GLTFLoader, light: boolean, private calls: { duck(pan: number, volume: number): void; cluck(pan: number): void; bark(): void; moo(pan: number): void }) {
    this.ducks = new Flock(scene, models, DUCK, light ? 6 : 11, { x: -13, z: 11 }, 5, true, 61);
    this.hens = new Flock(scene, models, HEN, light ? 6 : 10, { x: COOP.x + 1, z: COOP.z - 3 }, 5.5, false, 62);
    this.yard = new Flock(scene, models, HEN, 4, { x: -3, z: 9.5 }, 3.6, false, 63);
    this.rooster = new Flock(scene, models, ROOSTER, 1, { x: -2, z: 11 }, 4.2, false, 64);
    this.buffalo = new Buffalo(scene, models);
    this.dog = new Dog(scene, models, () => this.calls.bark());
    this.egrets = new Egrets(scene, models, [{ x: 6.6, z: -2.2 }, { x: -7.9, z: -9.5 }, { x: 7.4, z: -14 }, { x: 8, z: -9.5 }, { x: 25, z: 7.5 }, { x: -2, z: -15.2 }, { x: -12.5, z: 15.9 }], light ? 2 : 4);
  }
  private yard: Flock;
  readonly dog: Dog;
  private buffalo: Buffalo;
  private rooster: Flock;

  update(delta: number, player: Point, asleep: boolean): void {
    if (this.ducks.update(delta, player, asleep)) this.calls.duck(Math.max(-0.8, Math.min(0.8, (-13 - player.x) / 12)), 1.5 * Math.max(0, 1 - Math.hypot(player.x + 13, player.z - 11) / 24));
    if (this.hens.update(delta, player, asleep)) this.calls.cluck(0.2);
    if (this.yard.update(delta, player, asleep)) this.calls.cluck(-0.2);
    this.rooster.update(delta, player, asleep);
    this.egrets.update(delta, player);
    this.dog.update(delta, player, asleep);
    if (this.buffalo.update(delta, player)) this.calls.moo(0.4);
  }
}

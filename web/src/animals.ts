import { Color, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, MathUtils, Matrix4, Mesh, MeshStandardMaterial, Quaternion, type Scene, Vector3 } from 'three';
import { clock } from './clock';
import { canStand, COOP, groundHeight, type Point, shore, WATER_LEVEL } from './layout';
import { random, Shape } from './shapes';
import { ring } from './touch';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const hex = (color: string) => new Color(color);
const UP = V(0, 1, 0);

type Kind = { body: ReturnType<Shape['build']>; head: ReturnType<Shape['build']>; leg?: ReturnType<Shape['build']>; neck: Vector3; hips: [number, number, number] };

/** Facing +z, feet at the origin. Heads are separate, so they can peck and look about. */
function bird(look: { body: string; back: string; tail: string; head: string; bill: string; leg: string; comb?: boolean; size: number; duck?: boolean }): Kind {
  const s = look.size;
  const [body, head, leg] = [new Shape(), new Shape(), new Shape()];
  const high = look.duck ? 0.13 * s : 0.22 * s;
  const shade = (u: number, v: number) => hex(look.back).lerp(hex(look.body), MathUtils.smoothstep(v, 0.3, 0.75)).multiplyScalar(0.72 + 0.5 * Math.abs(Math.sin(u * 50 + Math.floor(v * 12) * 1.6) * Math.sin(v * 38)));
  // The breast is fuller than the rump; `u` runs around the upright axis, a quarter turn is straight ahead.
  body.fruit(V(0, high, 0), V(0.095 * s, 0.095 * s, 0.17 * s), shade, (u, v) => 1 + 0.16 * Math.max(0, Math.sin(u * Math.PI * 2)) * Math.sin(v * Math.PI), 26, 18);
  for (const side of [-1, 1]) body.blade({ at: V(side * 0.088 * s, high + 0.045 * s, 0.09 * s), yaw: Math.PI, pitch: -0.12, length: 0.23 * s, width: 0.12 * s, roll: side * 1.35, segments: 4, color: hex(look.back), tip: hex(look.tail), fold: 0.15 });
  for (let i = -2; i <= 2; i++) {
    body.blade({ at: V(i * 0.012 * s, high + 0.045 * s, -0.13 * s), yaw: Math.PI + i * 0.16, pitch: look.duck ? 0.35 : 0.95, droop: look.duck ? -0.2 : 1.5, length: (look.duck ? 0.09 : 0.2) * s, width: 0.05 * s, segments: 4, color: hex(look.back), tip: hex(look.tail) });
  }
  const neck = V(0, high + 0.05 * s, 0.13 * s);
  const top = look.duck ? 0.15 * s : 0.16 * s;
  head.tube([V(0, -0.03 * s, -0.03 * s), V(0, top * 0.5, 0.02 * s), V(0, top, 0.03 * s)], (t) => (0.05 - 0.022 * t) * s, (t) => hex(look.body).lerp(hex(look.head), t * 1.4 > 1 ? 1 : t * 1.4), 10);
  head.fruit(V(0, top + 0.012 * s, 0.04 * s), V(0.034 * s, 0.036 * s, 0.043 * s), () => hex(look.head), undefined, 12, 9);
  head.blade({ at: V(0, top + 0.008 * s, 0.072 * s), yaw: 0, pitch: -0.15, length: (look.duck ? 0.062 : 0.032) * s, width: (look.duck ? 0.032 : 0.018) * s, segments: 2, color: hex(look.bill), tip: hex(look.bill), fold: -0.5, profile: (t) => (look.duck ? 1 : 1 - t) });
  for (const side of [-1, 1]) head.fruit(V(side * 0.03 * s, top + 0.022 * s, 0.052 * s), V(0.006 * s, 0.006 * s, 0.006 * s), () => hex('#0d0906'), undefined, 6, 5);
  if (look.comb) {
    for (let i = 0; i < 4; i++) head.fruit(V(0, top + (0.05 + 0.008 * Math.sin(i * 1.3)) * s, (0.065 - i * 0.017) * s), V(0.006 * s, 0.018 * s, 0.011 * s), () => hex('#b3201c'), undefined, 6, 5);
    for (const side of [-1, 1]) head.fruit(V(side * 0.01 * s, top - 0.03 * s, 0.07 * s), V(0.007 * s, 0.018 * s, 0.009 * s), () => hex('#b3201c'), undefined, 6, 5);
  }
  leg.tube([V(0, 0, 0), V(0, -high * 0.55, 0.008 * s), V(0, -high + 0.07 * s, 0)], () => 0.008 * s, () => hex(look.leg), 5);
  for (const yaw of [-0.55, 0, 0.55, Math.PI]) leg.blade({ at: V(0, -high + 0.075 * s, 0), yaw, pitch: -0.15, length: 0.05 * s, width: 0.013 * s, segments: 1, color: hex(look.leg) });
  return { body: body.build(), head: head.build(), leg: leg.build(), neck, hips: [0.035 * s, high - 0.07 * s, 0] };
}

type Mind = { at: Point; yaw: number; goal: Point | null; rest: number; speed: number; peck: number; stride: number; home: Point; reach: number; scare: number; hurry: number };

/** One kind of bird, drawn in a few calls however many there are. */
class Flock {
  private minds: Mind[];
  private parts: { body: InstancedMesh; head: InstancedMesh; legs: InstancedMesh };
  private r: ReturnType<typeof random>;

  constructor(scene: Scene, private kind: Kind, count: number, home: Point, reach: number, private swims: boolean, seed: number) {
    this.r = random(seed);
    const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: DoubleSide });
    const make = (geometry: Kind['body'], n: number) => {
      const mesh = new InstancedMesh(geometry, material, n);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      scene.add(mesh);
      return mesh;
    };
    this.parts = { body: make(kind.body, count), head: make(kind.head, count), legs: make(kind.leg!, count * 2) };
    this.minds = Array.from({ length: count }, () => {
      const at = this.pick(home, reach) ?? home;
      return { at, yaw: this.r(0, 6.3), goal: null, rest: this.r(0, 4), speed: 0, peck: this.r(0, 9), stride: 0, home, reach, scare: 0, hurry: this.r(0.85, 1.15) };
    });
  }

  private fits(p: Point): boolean { return this.swims ? shore(p) > 0.75 : canStand(p) && shore(p) < -0.35; }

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
        if (this.fits(next)) m.at = next;
        else m.goal = null;
        if (Math.hypot(dx, dz) < 0.15) m.goal = null;
        if (!m.goal) m.rest = this.r(1, this.swims ? 7 : 5);
      } else m.speed *= Math.exp(-3 * delta);
      const before = Math.floor(m.stride / 0.7);
      m.stride += m.speed * delta;
      if (this.swims && Math.floor(m.stride / 0.7) !== before) ring(m.at.x, m.at.z, 0.22);

      const walking = Math.min(1, m.speed / 0.3);
      const step = m.stride * 34;
      const y = this.swims ? WATER_LEVEL - 0.07 + 0.007 * Math.sin(t * 2 + i) : groundHeight(m.at) + 0.008 * walking * Math.abs(Math.sin(step));
      turn.setFromAxisAngle(UP, m.yaw).multiply(new Quaternion().setFromAxisAngle(V(0, 0, 1), walking * 0.07 * Math.sin(step) * (this.swims ? 0.4 : 1)));
      world.compose(V(m.at.x, y, m.at.z), turn, one);
      this.parts.body.setMatrixAt(i, world);
      // A hen's head stays still while the body moves under it; standing, it pecks in little bursts.
      m.peck += delta;
      const burst = (m.peck + i * 1.7) % 5.2;
      const down = !this.swims && !asleep && walking < 0.2 && burst < 2.2 ? Math.max(0, Math.sin(burst * 8.5)) * 1.55 : asleep ? 0.5 : 0;
      const nod = walking * 0.025 * Math.sin(step * 2);
      const head = new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromAxisAngle(UP, walking < 0.2 && !down ? 0.7 * Math.sin(t * 0.7 + i * 2) : 0).multiply(new Quaternion().setFromAxisAngle(V(1, 0, 0), down)));
      head.setPosition(this.kind.neck.x, this.kind.neck.y - down * 0.03, this.kind.neck.z + nod);
      this.parts.head.setMatrixAt(i, head.premultiply(world));
      for (const side of [0, 1]) {
        const swing = this.swims ? Math.sin(t * 5 + side * Math.PI) * 0.5 : Math.sin(step + side * Math.PI) * 0.65 * walking;
        const leg = new Matrix4().makeRotationX(swing).setPosition(this.kind.hips[0] * (side ? 1 : -1), this.kind.hips[1], this.kind.hips[2]);
        this.parts.legs.setMatrixAt(i * 2 + side, leg.premultiply(world));
      }
    });
    for (const mesh of Object.values(this.parts)) mesh.instanceMatrix.needsUpdate = true;
    return startled;
  }
}

/** Cò: white egrets that stalk the beds and lift off when somebody comes near. */
class Egrets {
  private birds: { root: Group; wings: Mesh[]; fly: number; from: Vector3; to: Vector3; wait: number }[];
  constructor(scene: Scene, private perches: Point[], count: number) {
    const white = new MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: DoubleSide });
    const body = new Shape();
    body.fruit(V(0, 0.46, 0), V(0.07, 0.08, 0.17), () => hex('#d9d8d0'), undefined, 12, 9);
    body.tube([V(0, 0.5, 0.12), V(0, 0.62, 0.2), V(0, 0.74, 0.12), V(0, 0.84, 0.19)], (t) => 0.026 - 0.01 * t, () => hex('#dddcd5'), 8);
    body.fruit(V(0, 0.85, 0.2), V(0.02, 0.022, 0.035), () => hex('#dddcd5'), undefined, 8, 6);
    body.blade({ at: V(0, 0.85, 0.22), yaw: 0, pitch: -0.15, length: 0.11, width: 0.014, segments: 1, color: hex('#d9a62e') });
    for (const x of [-0.025, 0.025]) body.tube([V(x, 0.42, -0.02), V(x, 0.2, -0.04), V(x, 0, 0)], () => 0.006, () => hex('#2b2a26'), 5);
    body.blade({ at: V(0, 0.47, -0.12), yaw: Math.PI, pitch: -0.3, length: 0.14, width: 0.09, segments: 2, color: hex('#eceae0') });
    const wing = new Shape();
    for (let i = 0; i < 7; i++) wing.blade({ at: V(i * 0.055, 0, 0.05), yaw: Math.PI - i * 0.1, pitch: -0.05, length: 0.24 - i * 0.008, width: 0.085, segments: 2, color: hex('#dddcd5'), tip: hex('#dcdbd2') });
    const [b, w] = [body.build(), wing.build()];
    this.birds = Array.from({ length: count }, (_, i) => {
      const root = new Group();
      const wings = [1, -1].map((side) => {
        const mesh = new Mesh(w, white);
        mesh.position.set(side * 0.05, 0.5, 0.02);
        mesh.scale.x = side;
        root.add(mesh);
        return mesh;
      });
      const torso = new Mesh(b, white);
      torso.castShadow = true;
      root.add(torso);
      const p = perches[i % perches.length];
      root.position.set(p.x, groundHeight(p), p.z);
      scene.add(root);
      return { root, wings, fly: 0, from: new Vector3(), to: new Vector3(), wait: 15 + i * 23 };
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

/** The birds of the hamlet. `onDuck` gives how far to the side and how loud a startled duck sounds. */
export class Animals {
  private ducks: Flock;
  private hens: Flock;
  private egrets: Egrets;

  constructor(scene: Scene, light: boolean, private onDuck: (pan: number, volume: number) => void) {
    const duck = bird({ body: '#cfc6b2', back: '#dad3c2', tail: '#b9ad95', head: '#dcd6c6', bill: '#e29a2c', leg: '#dd8a2a', size: 1.22, duck: true });
    const hen = bird({ body: '#7d4a26', back: '#5a2f17', tail: '#17120f', head: '#8d5a2c', bill: '#cfa24a', leg: '#c9a040', comb: true, size: 1.12 });
    this.ducks = new Flock(scene, duck, light ? 5 : 9, { x: -13, z: 11 }, 5, true, 61);
    this.hens = new Flock(scene, hen, light ? 5 : 9, { x: COOP.x + 1, z: COOP.z - 3 }, 5.5, false, 62);
    this.yard = new Flock(scene, hen, 3, { x: -3, z: 9.5 }, 3.6, false, 63);
    this.egrets = new Egrets(scene, [{ x: 6.6, z: -2.2 }, { x: -7.9, z: -9.5 }, { x: 7.4, z: -14 }, { x: 8, z: -9.5 }, { x: 25, z: 7.5 }, { x: -2, z: -15.2 }, { x: -12.5, z: 15.9 }], light ? 2 : 4);
  }
  private yard: Flock;

  update(delta: number, player: Point, asleep: boolean): void {
    if (this.ducks.update(delta, player, asleep)) this.onDuck(-0.3, 1);
    this.hens.update(delta, player, asleep);
    this.yard.update(delta, player, asleep);
    this.egrets.update(delta, player);
  }
}

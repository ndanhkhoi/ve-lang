import { type BufferGeometry, Color, type Group, InstancedMesh, Matrix4, type Scene, Vector3 } from 'three';
import { random } from '../gfx/shapes';
import { place, V } from './builder';
import { BAMBOO, basket, blank, cabbage, Craft, finish, flowerPot, greenStripes, hammock, hex, type Parts, pineapple, pumpkin, type Random, ribs, ROPE, shade, smooth } from './craft';

/**
 * Ghe hàng, built plank by plank after the designer's pictures (art/design/ghe-bac-ba.png and ghe-khom.png).
 * A boat lies along z with its painted bow at +z and floats at y = 0.
 */
export type BoatKind = 'thatched' | 'green' | 'blue';

const WOOD = { thatched: hex('#7d5636'), green: hex('#8a6a48'), blue: hex('#4b7480') };
const TRIM = { thatched: hex('#5f3f27'), green: hex('#3f5a44'), blue: hex('#7c5837') };
/** The painted bow. */
const BOW = { thatched: hex('#9a2c20'), green: hex('#2f6b4c'), blue: hex('#9a2c20') };
const DECK = hex('#8f6842');

/** The lines of the hull at `t`, from 0 at the stern to 1 at the bow: where along the boat, half its width, the top of its side, and its bottom. */
const LENGTH = 8.2;
const along = (t: number) => -3.9 + LENGTH * t;
const beam = (t: number) => 0.62 + 0.44 * smooth(t / 0.35) - 0.76 * smooth((t - 0.5) / 0.5) ** 1.35;
const sheer = (t: number) => 0.5 + 0.16 * (1 - smooth(t / 0.3)) + 0.62 * Math.max(0, (t - 0.58) / 0.42) ** 2.1;
const keel = (t: number) => -0.34 + 0.24 * (1 - smooth(t / 0.22)) + 0.72 * Math.max(0, (t - 0.68) / 0.32) ** 1.9;
/** How high the water line lies over the group a boat follows. */
const RIDES = 0.1;
const STATIONS = 26;
const FLOOR = 0.24;
/** Where somebody stands on the deck between the goods and the cabin. */
export const DECK_PLACE = new Vector3(-0.1, FLOOR + RIDES + 0.02, -0.3);
const CABIN = { from: -3.25, to: -0.75, wide: 0.86, high: 1.42 };

export class Boatyard {
  private shapes = new Map<BoatKind, Record<keyof Parts, BufferGeometry>>();

  /** `light` asks for fewer and plainer goods. */
  constructor(private scene: Scene, private craft: Craft, private light: boolean) {}

  private shape(kind: BoatKind): Record<keyof Parts, BufferGeometry> {
    let made = this.shapes.get(kind);
    if (!made) {
      const parts = blank();
      const r = random({ thatched: 3, green: 11, blue: 7 }[kind]);
      hull(parts, kind, r);
      if (kind === 'blue') woodenCabin(parts, r); else thatchedCabin(parts, r);
      if (kind === 'blue') pineapples(parts, r, this.light); else cargo(parts, r, this.light);
      pole(parts, kind, this.light);
      made = finish(parts);
      for (const shape of Object.values(made)) shape.translate(0, RIDES, 0);
      this.shapes.set(kind, made);
    }
    return made;
  }

  /** Boats of one kind that lie near each other, drawn together. Each follows its own group, which the caller moves. */
  fleet(kind: BoatKind, berths: Group[]): Fleet {
    const shapes = this.shape(kind);
    return new Fleet(berths, (Object.keys(shapes) as (keyof Parts)[]).filter((part) => shapes[part].index!.count).map((part) => {
      const mesh = new InstancedMesh(shapes[part], this.craft.materials[part], berths.length);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.renderOrder = part === 'fringe' ? 2 : 0;
      this.scene.add(mesh);
      return mesh;
    }));
  }
}

export class Fleet {
  constructor(private berths: Group[], private meshes: InstancedMesh[]) { this.follow(); }

  /** Takes over where each boat lies now. Those whose group is hidden are left out. */
  follow(): void {
    const out = this.berths.filter((berth) => berth.visible);
    for (const mesh of this.meshes) {
      out.forEach((berth, i) => { berth.updateMatrixWorld(); mesh.setMatrixAt(i, berth.matrixWorld); });
      mesh.count = out.length;
      mesh.visible = out.length > 0;
      mesh.instanceMatrix.needsUpdate = true;
      // They only rock where they lie, so the space they take is measured once.
      if (out.length === this.berths.length && !mesh.boundingSphere) mesh.computeBoundingSphere();
    }
  }
}

/** Sides of overlapping planks, a deck, a broad red bow with the boat's eyes, and a rail all round. */
function hull({ timber, plain }: Parts, kind: BoatKind, r: Random): void {
  const ts = Array.from({ length: STATIONS + 1 }, (_, i) => i / STATIONS);
  /** A point on the side: `up` runs from 0 at the bottom edge to 1 at the rail. */
  const side = (t: number, up: number, s: number, out = 0) => {
    const swell = 0.66 + 0.34 * Math.sin(Math.min(up, 1) * Math.PI * 0.5);
    return V(s * (beam(t) * swell + out), keel(t) + (sheer(t) - keel(t)) * up, along(t) + 0.34 * up * smooth((t - 0.8) / 0.2));
  };
  const STRAKES = 5;
  for (const s of [-1, 1]) {
    for (let k = 0; k < STRAKES; k++) {
      const tone = r(0.82, 1.08);
      const [low, high] = [k / STRAKES, (k + 1) / STRAKES];
      // Each plank laps over the one below it.
      timber.sheet(ts.map((t) => [side(t, low, s, 0.022), side(t, high, s, 0.004)]), (i, j) => [low * 0.9 + j * 0.2 + k * 0.31, along(ts[i])], (i) => (ts[i] > 0.83 && k > 0 ? shade(BOW[kind], tone) : shade(WOOD[kind], tone)));
      timber.sheet(ts.map((t) => [side(t, low, s, 0.022), side(t, low, s, 0)]), (i, j) => [j * 0.03, along(ts[i])], () => shade(WOOD[kind], 0.45));
    }
    // Inside, seen over the rail.
    timber.sheet(ts.map((t) => [side(t, 0.55, s, -0.06), side(t, 1, s, -0.06)]), (i, j) => [j * 0.35, along(ts[i])], () => shade(TRIM[kind], 0.8));
    // The rail, and a rubbing strake under it.
    const rail = (up: number, half: number, out: number, tall: number, color: (t: number) => Color) => {
      const at = (t: number, x: number, y: number) => side(t, up, s, out + x).setY(side(t, up, s).y + y);
      timber.sheet(ts.map((t) => [at(t, -half, 0), at(t, -half, tall), at(t, half, tall), at(t, half, 0)]), (i, j) => [j * 0.07, along(ts[i])], (i) => color(ts[i]));
    };
    rail(1, 0.065, -0.02, 0.05, (t) => (t > 0.83 ? shade(BOW[kind], 0.92) : TRIM[kind]));
    rail(0.72, 0.02, 0.03, 0.05, (t) => (t > 0.83 ? shade(BOW[kind], 0.8) : shade(TRIM[kind], 0.85)));
    // The eye: white, a black pupil, and a pale rim that runs on into the bow.
    const t0 = 0.875;
    const face = side(t0, 0.7, s, 0.032);
    const ahead = side(t0 + 0.03, 0.7, s, 0.032).sub(side(t0 - 0.03, 0.7, s, 0.032)).normalize();
    const up = side(t0, 0.86, s, 0.032).sub(side(t0, 0.54, s, 0.032)).normalize();
    const out = new Vector3().crossVectors(ahead, up).normalize().multiplyScalar(s > 0 ? -1 : 1);
    if (out.x * s < 0) out.negate();
    const disc = (w: number, h: number, lift: number, color: string, shift = 0) => {
      const n = 18;
      for (let i = 0; i < n; i++) {
        const p = (a: number) => face.clone().addScaledVector(ahead, Math.cos(a) * w + shift).addScaledVector(up, Math.sin(a) * h * (Math.cos(a) < 0 ? 1 : 0.85)).addScaledVector(out, lift);
        plain.quad([face.clone().addScaledVector(ahead, shift).addScaledVector(out, lift), p((i / n) * 6.2832), p(((i + 1) / n) * 6.2832)], [[0, 0], [1, 0], [1, 1]], hex(color));
      }
    };
    disc(0.33, 0.155, 0.004, '#efe7d6');
    disc(0.11, 0.11, 0.011, '#15110e', 0.03);
    disc(0.032, 0.032, 0.017, '#f6f1e6', 0.065);
  }
  // Transom at the stern and the blunt plate across the bow.
  for (const [t, color, push] of [[0, WOOD[kind], 0], [1, BOW[kind], 0]] as const) {
    const rows = [0, 0.25, 0.5, 0.75, 1].map((up) => [side(t, up, -1), side(t, up, 1)].map((p) => p.setZ(p.z + push)));
    timber.sheet(rows, (i, j) => [i * 0.22, j], () => shade(color, 0.95));
  }
  // The flat head of the bow, a board across where the rails meet.
  const tip = side(1, 1, 1);
  timber.block(V(0.56, 0.07, 0.3), place(0, tip.y + 0.045, tip.z - 0.06), shade(BOW[kind], 1.05));
  timber.sheet(ts.slice(21).map((t) => [side(t, 1, -1, -0.03), side(t, 1, 1, -0.03)]), (i, j) => [j * 0.6, i * 0.3], () => shade(BOW[kind], 0.85));
  // Deck boards, laid across.
  for (let z = -3.72; z < 2.75; z += 0.205) {
    const t = (z - along(0)) / LENGTH;
    timber.block(V(beam(t) * 1.84, 0.035, 0.192), place(r(-0.01, 0.01), FLOOR + r(-0.004, 0.004), z, r(-0.008, 0.008)), shade(DECK, r(0.78, 1.1)));
  }
  // Mooring posts on the foredeck and a tyre or two to take the knocks.
  for (const s of [-1, 1]) plain.tube([V(s * 0.3, FLOOR, 2.5), V(s * 0.3, FLOOR + 0.42, 2.5)], () => 0.05, () => shade(TRIM[kind], 1.1), 8);
  for (const s of [-1, 1]) for (const t of [0.2, 0.52]) {
    const c = side(t, 0.62, s, 0.1);
    const ring = Array.from({ length: 17 }, (_, i) => V(c.x, c.y + Math.cos((i / 16) * 6.2832) * 0.2, c.z + Math.sin((i / 16) * 6.2832) * 0.2));
    plain.tube(ring, () => 0.068, () => hex('#1d1c1b'), 9);
    const top = side(t, 1, s, 0.02);
    for (const d of [-0.06, 0.06]) plain.tube([V(c.x, c.y + 0.2, c.z + d), V(top.x, top.y + 0.03, top.z + d * 0.5)], () => 0.011, () => ROPE, 5);
  }
  // The long oar, resting over the stern.
  plain.tube([V(0.42, 1.02, -2.9), V(0.62, 0.66, -4.1), V(0.84, 0.0, -5.3)], () => 0.026, () => hex('#9a7246'), 7);
  timber.block(V(0.17, 0.024, 0.75), new Matrix4().makeRotationX(0.5).setPosition(0.9, -0.2, -5.6), hex('#8d6740'));
}

/** Bamboo posts under a round roof of nipa thatch, a hammock, and a row of pots with yellow flowers on top. */
function thatchedCabin(parts: Parts, r: Random): void {
  const { plain, roof, fringe } = parts;
  const { from, to, wide, high } = CABIN;
  const middle = (from + to) / 2;
  for (const s of [-1, 1]) for (const z of [from + 0.15, middle, to - 0.15]) plain.tube([V(s * wide, FLOOR, z), V(s * (wide - 0.03), high, z)], () => 0.034, (t) => shade(BAMBOO, 0.72 + 0.3 * Math.abs(Math.sin(t * 11))), 8, 3);
  for (const s of [-1, 1]) plain.tube([V(s * wide, high - 0.02, from), V(s * wide, high - 0.02, to)], () => 0.028, () => shade(BAMBOO, 0.85), 7);
  /** The arch, `a` from -1 at one eave over the ridge to 1 at the other. */
  const arch = (a: number, z: number, lift = 0) => V(Math.sin(a * 1.32) * (wide + 0.24) / Math.sin(1.32), high - 0.2 + (Math.cos(a * 1.32) - Math.cos(1.32)) * 0.86 + lift, z);
  const steps = Array.from({ length: 15 }, (_, i) => -1 + i / 7);
  const ends = [from - 0.3, from + 0.4, middle, to - 0.4, to + 0.3];
  // Two coats, the lower one showing at the edge.
  for (const [lift, grow, tone] of [[0, 0, 0.72], [0.055, -0.1, 1]] as const) {
    roof.sheet(ends.map((z) => steps.map((a) => arch(a, middle + (z - middle) * (1 + grow), lift))), (i, j) => [ends[i], j * 0.16], (i, j) => shade(hex('#ffffff'), tone * (0.9 + 0.12 * Math.sin(i * 5 + j * 2.3))));
  }
  for (const z of [from - 0.2, middle, to + 0.2]) plain.tube(steps.map((a) => arch(a, z, 0.085)), () => 0.017, () => shade(BAMBOO, 0.8), 6);
  // Loose leaf ends hang from the eaves and stick out at both mouths of the roof.
  for (const s of [-1, 1]) for (let z = from - 0.3; z < to + 0.25; z += 0.42) {
    const a = arch(s, z); const b = arch(s, z + 0.46); const drop = r(0.17, 0.27);
    fringe.quad([a, b, b.clone().add(V(s * 0.1, -drop, 0)), a.clone().add(V(s * 0.1, -drop, 0))], [[0, 1], [1, 1], [1, 0.25], [0, 0.25]], shade(hex('#f5d9a0'), r(0.85, 1.1)));
  }
  for (const [z, way] of [[from - 0.3, -1], [to + 0.3, 1]] as const) for (let i = 0; i < 14; i += 2) {
    const [a, b] = [arch(steps[i], z, 0.03), arch(steps[i + 2], z, 0.03)];
    const hang = V(0, -0.1, way * r(0.07, 0.15));
    fringe.quad([a, b, b.clone().add(hang), a.clone().add(hang)], [[0, 1], [1, 1], [1, 0.45], [0, 0.45]], shade(hex('#f5d9a0'), r(0.8, 1.05)));
  }
  // The hammock, slung along the boat.
  hammock(parts, V(-0.25, high - 0.35, from + 0.15), V(-0.25, high - 0.35, to - 0.15), 0.62, 0.26, hex('#cdae70'));
  for (let i = 0; i < 4; i++) {
    const at = arch(0.05, to - 0.2 - i * 0.52, 0.09);
    flowerPot(parts, at, 1, hex('#f2b71d'), r);
  }
}

/** Painted boards with a window, under a sheet of corrugated iron. */
function woodenCabin({ timber, plain }: Parts, r: Random): void {
  const [from, to, wide, low, high] = [-3.35, -1.55, 0.74, 0.45, 1.5];
  for (const s of [-1, 1]) for (const z of [from, (from + to) / 2, to]) timber.block(V(0.075, high - FLOOR, 0.075), place(s * wide, (high + FLOOR) / 2, z), TRIM.blue);
  for (const s of [-1, 1]) for (let y = 0.34; y < 1.0; y += 0.135) timber.block(V(0.025, 0.128, to - from), place(s * wide, y, (from + to) / 2), shade(WOOD.blue, r(0.85, 1.1)));
  for (let y = 0.34; y < 1.0; y += 0.135) timber.block(V(wide * 2, 0.128, 0.025), place(0, y, from), shade(WOOD.blue, r(0.85, 1.1)));
  for (const s of [-1, 1]) timber.block(V(0.06, 0.06, to - from + 0.1), place(s * wide, high - 0.06, (from + to) / 2), TRIM.blue);
  // Ridges run across the boat, so rain runs off to both sides.
  const rows = Array.from({ length: 45 }, (_, i) => { const z = from - 0.28 + (i / 44) * (to - from + 0.56); const wave = 0.016 * Math.sin(i * Math.PI * 0.5 * 1.0); return [-1, -0.33, 0.33, 1].map((u) => V(u * (wide + 0.26), high + 0.1 - 0.09 * u * u + wave, z)); });
  plain.sheet(rows, (i, j) => [j, i], (i, j) => hex('#8d979b').lerp(hex('#8a5a3c'), Math.max(0, Math.sin(i * 0.53 + j * 1.9) * Math.sin(i * 0.17 + j)) * 0.7));
  plain.tube([V(0, low, from + 0.5), V(0, low, from + 0.5001)], () => 0.01, () => ROPE, 4);
}

/** What a trader has on the foredeck: melons, pumpkins, pineapples, crates of greens, sacks, baskets and a conical hat. */
function cargo({ timber, plain }: Parts, r: Random, light: boolean): void {
  const [across, down] = light ? [10, 7] : [18, 12];
  const y = FLOOR + 0.02;
  const melons: [number, number, number][] = [[-0.5, 0, 1.5], [-0.24, 0, 1.68], [-0.52, 0, 1.84], [-0.26, 0, 1.36], [-0.38, 0.22, 1.6], [-0.05, 0, 1.52]];
  for (const [x, h, z] of melons) plain.fruit(V(x, y + 0.14 + h, z), V(0.165, 0.145, 0.15), greenStripes, undefined, across + 4, down);
  for (const [x, z, size] of [[0.33, 1.72, 0.2], [0.58, 1.44, 0.17], [0.3, 1.36, 0.15]]) plain.fruit(V(x, y + size * 0.72, z), V(size, size * 0.74, size), pumpkin, ribs, across + 4, down).tube([V(x, y + size * 1.3, z), V(x + 0.02, y + size * 1.7, z + 0.02)], () => 0.018, () => hex('#6e7a3a'), 5);
  for (let i = 0; i < 5; i++) pineapple(plain, V(0.1 + (i % 3) * 0.24, y + 0.11, 2.12 + Math.floor(i / 3) * 0.24), 0.2, 1.35, i * 1.3, light ? 5 : 9);
  // Two crates of morning glory and mustard greens.
  for (const [x, z] of [[-0.45, 0.72], [0.38, 0.78]]) {
    for (const [w, d, dx, dz] of [[0.66, 0.025, 0, 0.22], [0.66, 0.025, 0, -0.22], [0.025, 0.44, 0.33, 0], [0.025, 0.44, -0.33, 0]]) timber.block(V(w, 0.15, d), place(x + dx, y + 0.09, z + dz), shade(DECK, r(0.9, 1.15)));
    for (let i = 0; i < (light ? 26 : 60); i++) plain.blade({ at: V(x + r(-0.29, 0.29), y + 0.05, z + r(-0.18, 0.18)), yaw: r(0, 6.3), pitch: r(0.9, 1.5), length: r(0.17, 0.27), width: r(0.045, 0.08), droop: 0.8, segments: 2, color: hex('#3f7a24'), tip: hex('#83b64a'), fold: 0.25 });
  }
  cabbage(plain, V(-0.1, y + 0.13, 1.06), 0.14, r);
  cabbage(plain, V(0.16, y + 0.12, 1.14), 0.13, r);
  // Sacks of rice by the cabin, tied at the neck.
  for (const [x, z, tall] of [[0.52, -0.32, 0.46], [0.2, -0.38, 0.4], [0.5, 0.06, 0.38]]) {
    const wide = [0.84, 1, 1.02, 0.96, 0.8, 0.34, 0.5];
    plain.tube([0, 0.15, 0.4, 0.65, 0.84, 0.92, 1].map((t) => V(x + 0.02 * Math.sin(t * 5), y + tall * t, z)), (t) => 0.16 * wide[Math.round(t * 6)], (t) => shade(hex('#cbb186'), 0.82 + 0.25 * t), 12);
  }
  basket(plain, V(-0.5, y, -0.25), 0.22, 0.2);
  for (let i = 0; i < 9; i++) plain.fruit(V(-0.5 + Math.cos(i * 2.4) * 0.12 * (i ? 1 : 0), y + 0.2 + (i % 3) * 0.025, -0.25 + Math.sin(i * 2.4) * 0.12 * (i ? 1 : 0)), V(0.055, 0.055, 0.055), () => hex('#d8452a'), undefined, 8, 6);
  // The trader's hat, put down for a moment.
  plain.tube([V(-0.52, y + 0.02, 0.2), V(-0.52, y + 0.2, 0.2)], (t) => 0.235 * (1 - t) + 0.004, (t) => shade(hex('#e3cf9c'), 0.86 + 0.14 * Math.sin(t * 40)), 20, 1);
}

/** A boat with nothing but khóm: a heap from rail to rail. */
function pineapples({ timber, plain }: Parts, r: Random, light: boolean): void {
  for (const z of [-1.1, 2.3]) timber.block(V(beam((z + 3.9) / LENGTH) * 1.8, 0.3, 0.05), place(0, FLOOR + 0.16, z), TRIM.blue);
  const heap = (x: number, z: number) => 0.52 * (1 - (x / 1.0) ** 2) * smooth((z + 1.25) / 0.8) * smooth((2.5 - z) / 0.9);
  for (let z = -0.95; z < 2.2; z += 0.235) for (let x = -0.72; x < 0.75; x += 0.235) {
    const t = (z + 3.9) / LENGTH;
    if (Math.abs(x) > beam(t) - 0.16) continue;
    pineapple(plain, V(x + r(-0.04, 0.04), FLOOR + 0.1 + heap(x, z), z + r(-0.04, 0.04)), r(0.19, 0.23), r(0.5, 1.45), r(0, 6.3), light ? 3 : 7);
  }
}

/** Cây bẹo: a bamboo pole at the bow with a sample of everything that is for sale. */
function pole({ plain }: Parts, kind: BoatKind, light: boolean): void {
  const foot = V(0.06, FLOOR, 2.35);
  const top = V(0.3, kind === 'blue' ? 2.2 : 3.35, 2.75);
  const joints = 11;
  plain.tube(Array.from({ length: joints * 2 + 1 }, (_, i) => foot.clone().lerp(top, i / (joints * 2))), (t) => (0.036 - 0.014 * t) * (Math.round(t * joints * 2) % 2 ? 1 : 1.16), (t) => shade(BAMBOO, Math.round(t * joints * 2) % 2 ? 1 : 0.74), 8);
  // Each sample swings on its own string, now to one side of the pole, now to the other.
  let turn = -1;
  const hang = (t: number, drop: number) => {
    turn = -turn;
    const knot = foot.clone().lerp(top, t + 0.05);
    const at = knot.clone().add(V(turn * 0.2, -0.16 - drop, 0.05));
    plain.tube([knot, knot.clone().lerp(at, 0.5).add(V(turn * 0.05, 0.05, 0)), at], () => 0.006, () => ROPE, 4);
    return at;
  };
  const [across, down] = light ? [10, 7] : [16, 11];
  pineapple(plain, hang(0.93, 0.02).add(V(0, -0.12, 0)), 0.17, 0.05, 0, light ? 5 : 9);
  if (kind === 'blue') return;
  plain.fruit(hang(0.8, 0.02).add(V(0, -0.1, 0)), V(0.14, 0.105, 0.14), pumpkin, ribs, across + 4, down);
  cabbage(plain, hang(0.68, 0.02).add(V(0, -0.1, 0)), 0.105, random(4));
  const chilli = hang(0.57, 0.02);
  for (let i = 0; i < 11; i++) { const a = i * 2.4; const at = chilli.clone().add(V(Math.cos(a) * 0.045, -0.03 - (i % 4) * 0.045, Math.sin(a) * 0.045)); plain.tube([at, at.clone().add(V(Math.cos(a) * 0.035, -0.06, Math.sin(a) * 0.035)), at.clone().add(V(Math.cos(a) * 0.045, -0.12, Math.sin(a) * 0.045))], (t) => 0.014 * (1 - t) + 0.002, () => hex('#c4201a'), 6); }
}

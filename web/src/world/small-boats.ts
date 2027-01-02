import { type Color, Matrix4, Vector3 } from 'three';
import { random, type Shape } from '../gfx/shapes';
import { place, V } from './builder';
import { basket, blank, greenStripes, hex, parasol, type Parts, type Random, shade, smooth } from './craft';

/**
 * Xuồng ba lá, plank by plank after the designer's pictures (art/design/sampan.png and xuong-hu-tieu.png).
 * Each lies along x with its bow at +x, its bottom at y = 0; it draws little water.
 */
/** How high the bottom lies over the group such a boat follows, which itself rides 0.1 under the surface. */
export const AFLOAT = 0.03;
const OLD = hex('#a87b4e');
/** The boards somebody stands on, over the ribs. */
const SOLE = 0.11;

/** One hull: a flat bottom, lapped sides that flare, ribs, a bench, decks at both ends. */
function hull({ timber }: Parts, long: number, wide: number, color: Color, r: Random, bench: number[]): { half: (x: number) => number } {
  const ts = Array.from({ length: 29 }, (_, i) => i / 28);
  const ends = (t: number) => Math.abs(2 * t - 1);
  const half = (t: number) => wide * (0.1 + 0.4 * (1 - ends(t) ** 2.3));
  const low = (t: number) => 0.2 * ends(t) ** 3.2;
  const high = (t: number) => 0.4 + 0.24 * ends(t) ** 2.6;
  /** A point on the side, `up` from 0 at the bottom to 1 at the rail. */
  const side = (t: number, up: number, s: number, out = 0) => V((t - 0.5) * long * (0.93 + 0.07 * up), low(t) + (high(t) - low(t)) * up, s * (half(t) * (0.68 + 0.32 * up) + out));
  // The bottom stays wet and dark.
  timber.sheet(ts.map((t) => [-1, -0.33, 0.33, 1].map((u) => side(t, 0, 1).setZ(u * half(t) * 0.68))), (i, j) => [j * 0.25, i * 0.16], () => shade(color, 0.5));
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const tone = [0.6, 0.86, 0.98][k] * r(0.95, 1.05);
      timber.sheet(ts.map((t) => [side(t, k / 3, s, 0.016), side(t, (k + 1) / 3, s, 0.002)]), (i, j) => [k * 0.31 + j * 0.14, i * 0.16], (i) => shade(color, tone * (0.96 + 0.04 * Math.sin(i * 1.9 + k))));
      timber.sheet(ts.map((t) => [side(t, k / 3, s, 0.016), side(t, k / 3, s, -0.004)]), (i, j) => [j * 0.02, i * 0.16], () => shade(color, 0.32));
      timber.sheet(ts.map((t) => [side(t, k / 3, s, -0.022), side(t, (k + 1) / 3, s, -0.022)]), (i, j) => [k * 0.27 + j * 0.14, i * 0.16], () => shade(color, [0.52, 0.64, 0.74][k]));
    }
    // A rail of harder wood along the top.
    const edge = (t: number, x: number, y: number) => side(t, 1, s, x).add(V(0, y, 0));
    timber.sheet(ts.map((t) => [edge(t, -0.036, -0.03), edge(t, -0.036, 0.022), edge(t, 0.03, 0.022), edge(t, 0.03, -0.03)]), (i, j) => [j * 0.05, i * 0.16], () => shade(color, 0.74));
  }
  for (let i = 1; i < 10; i++) {
    const t = i / 10;
    for (const s of [-1, 1]) timber.sheet([0, 0.3, 0.6, 0.93].map((up) => [[-0.02, -0.02], [-0.02, -0.055], [0.02, -0.055], [0.02, -0.02]].map(([d, out]) => side(t, up, s, out).add(V(d, 0, 0)))), (a, b) => [b * 0.05, a * 0.13], (_, b) => shade(color, b === 1 || b === 2 ? 0.78 : 0.55));
  }
  // Loose boards to stand on.
  const inner = (x: number) => half(x / long + 0.5) * 0.7;
  for (let k = -2; k <= 2; k++) {
    const z = k * wide * 0.118;
    let reach = long * 0.44;
    while (inner(reach) < Math.abs(z) + 0.05) reach -= 0.05;
    timber.block(V(reach * 2, 0.02, wide * 0.108), place(0, SOLE - 0.01 + r(-0.003, 0.003), z), shade(color, r(0.66, 0.84)));
  }
  for (const t of bench) timber.block(V(0.24, 0.032, half(t) * 1.68), place((t - 0.5) * long, 0.27, 0), shade(color, 0.96));
  // Small decks at both ends, and the blunt head where the sides meet.
  for (const s of [-1, 1]) {
    for (let k = 0; k < 4; k++) { const t = 0.5 + s * (0.37 + k * 0.032); timber.block(V(long * 0.03, 0.024, half(t) * 1.8), new Matrix4().makeRotationZ(s * (0.13 + k * 0.05)).setPosition((t - 0.5) * long * 0.99, high(t) - 0.045, 0), shade(color, r(0.84, 1.02))); }
    timber.sheet([0, 0.5, 1].map((up) => [side(0.5 + s / 2, up, -1, 0.02), side(0.5 + s / 2, up, 1, 0.02)]), (i, j) => [i * 0.2, j * 0.2], () => shade(color, 0.72));
    timber.block(V(0.12, 0.1, wide * 0.27), new Matrix4().makeRotationZ(s * 0.3).setPosition(s * long * 0.492, high(1) + 0.01, 0), shade(color, 0.82));
  }
  return { half: inner };
}

export function sampan(): Parts {
  const parts = blank();
  hull(parts, 3.9, 1.12, OLD, random(71), [0.2, 0.5, 0.78]);
  // A coil of rope on the fore deck and a bailer in the stern.
  for (let k = 0; k < 3; k++) parts.plain.tube(ring(V(1.52, 0.5 + k * 0.02, 0.02), 0.1 - k * 0.012), () => 0.012, () => hex('#b59d6e'), 5);
  parts.plain.tube([V(-1.28, SOLE, 0.1), V(-1.28, SOLE + 0.13, 0.1)], (t) => 0.06 + 0.02 * t, () => hex('#4f8a94'), 10);
  return parts;
}

const ring = (at: Vector3, wide: number, n = 16) => Array.from({ length: n + 1 }, (_, i) => at.clone().add(V(Math.cos((i / n) * 6.2832) * wide, 0, Math.sin((i / n) * 6.2832) * wide)));
/** Something turned on a wheel: radii by height, in metres. */
const turned = (shape: Shape, at: Vector3, profile: [number, number][], color: Color, sides = 14) => shape.sheet(profile.map(([radius, y]) => ring(at.clone().add(V(0, y, 0)), radius, sides)), (i, j) => [j / sides, i], () => color);

/** Xuồng hủ tiếu: a clay stove with the soup on it, a glass case, bowls, herbs and a parasol. */
export function noodleBoat(): Parts {
  const parts = blank();
  const { timber, plain } = parts;
  const r = random(73);
  hull(parts, 4.3, 1.2, shade(OLD, 0.8), r, [0.14]);
  const tin = hex('#b9bec0');
  const stove = V(1.05, SOLE, 0);
  turned(plain, stove, [[0.15, 0], [0.17, 0.02], [0.18, 0.2], [0.23, 0.27], [0.2, 0.28], [0.17, 0.22]], hex('#b5583a'), 16);
  plain.block(V(0.02, 0.09, 0.12), place(stove.x - 0.175, SOLE + 0.09, 0), hex('#ff9a3c'));
  turned(plain, stove, [[0.19, 0.28], [0.21, 0.3], [0.21, 0.53], [0.225, 0.54], [0.2, 0.54], [0.195, 0.49]], tin, 18);
  turned(plain, stove, [[0.198, 0.49], [0.1, 0.495], [0, 0.495]], hex('#b57f3c'), 16);
  for (const s of [-1, 1]) plain.tube([V(1.0, 0.57, s * 0.21), V(1.0, 0.6, s * 0.27), V(1.1, 0.6, s * 0.27), V(1.1, 0.57, s * 0.21)], () => 0.01, () => shade(tin, 0.7), 5);
  plain.tube([V(1.0, 0.55, 0.05), V(0.82, 0.86, 0.12)], () => 0.009, () => shade(tin, 0.8), 5);
  // The glass case: frame, shelves, and what lies on them.
  const [cx, cz, base] = [0.42, -0.14, SOLE + 0.18];
  timber.block(V(0.56, 0.18, 0.42), place(cx, SOLE + 0.09, cz), shade(OLD, 0.62));
  for (const a of [-1, 1]) for (const b of [-1, 1]) timber.block(V(0.03, 0.56, 0.03), place(cx + a * 0.25, base + 0.28, cz + b * 0.18), shade(OLD, 0.6));
  for (const [y, t] of [[0, 0.7], [0.27, 0.8]]) timber.block(V(0.52, 0.018, 0.38), place(cx, base + y + 0.01, cz), shade(OLD, t));
  timber.block(V(0.62, 0.035, 0.48), place(cx, base + 0.57, cz), shade(OLD, 0.72));
  for (let i = 0; i < 10; i++) plain.fruit(V(cx - 0.2 + (i % 5) * 0.1, base + 0.06, cz - 0.08 + Math.floor(i / 5) * 0.16), V(0.05, 0.035, 0.05), () => shade(hex('#f0e6cb'), r(0.9, 1.05)), undefined, 8, 5);
  for (let i = 0; i < 9; i++) plain.fruit(V(cx - 0.2 + (i % 5) * 0.1, base + 0.33, cz - 0.08 + Math.floor(i / 5) * 0.16), V(0.045, 0.035, 0.06), () => shade(hex(i % 3 ? '#c8603c' : '#e9b9a0'), r(0.85, 1.05)), undefined, 8, 5);
  // Bowls with a blue line, a tray of herbs, limes, a kettle, chopsticks.
  const bowls = (x: number, z: number, n: number) => { for (let k = 0; k < n; k++) { const y = SOLE + k * 0.036; turned(plain, V(x, y, z), [[0.035, 0], [0.07, 0.03], [0.083, 0.06], [0.077, 0.06], [0.06, 0.03]], hex(k % 2 ? '#f2f0ea' : '#5c7fb4'), 12); } };
  bowls(0.4, 0.22, 7); bowls(0.2, 0.24, 5); bowls(0.58, 0.25, 4);
  basket(plain, V(-0.12, SOLE, 0.14), 0.17, 0.1);
  for (let i = 0; i < 46; i++) plain.blade({ at: V(-0.12 + r(-0.1, 0.1), SOLE + 0.09, 0.14 + r(-0.1, 0.1)), yaw: r(0, 6.3), pitch: r(0.2, 1.1), length: r(0.07, 0.13), width: 0.035, segments: 2, color: hex('#3f7d2c'), tip: hex('#79ab45') });
  basket(plain, V(-0.14, SOLE, -0.24), 0.13, 0.08);
  for (let i = 0; i < 9; i++) plain.fruit(V(-0.14 + r(-0.07, 0.07), SOLE + 0.09 + (i > 6 ? 0.04 : 0), -0.24 + r(-0.07, 0.07)), V(0.032, 0.03, 0.032), () => hex('#8fb53a'), undefined, 8, 6);
  turned(plain, V(-0.45, SOLE, 0.2), [[0.07, 0], [0.095, 0.05], [0.07, 0.11], [0.02, 0.13], [0, 0.15]], tin, 12);
  plain.tube([V(-0.52, 0.2, 0.2), V(-0.5, 0.3, 0.2), V(-0.4, 0.3, 0.2), V(-0.38, 0.2, 0.2)], () => 0.008, () => shade(tin, 0.6), 5);
  turned(plain, V(-0.42, SOLE, -0.1), [[0.03, 0], [0.035, 0.1]], hex('#a8743e'), 8);
  for (let i = 0; i < 9; i++) plain.tube([V(-0.42, SOLE + 0.02, -0.1), V(-0.42 + r(-0.03, 0.03), SOLE + 0.21, -0.1 + r(-0.03, 0.03))], () => 0.004, () => hex('#c99c5c'), 4);
  parasol(parts, V(0, SOLE, -0.02), 1.86, 1.0, [hex('#3f7486'), hex('#396b7c')], V(0.07, 0, 0.04));
  // The paddle rests across the rails.
  plain.tube([V(-1.3, 0.5, -0.62), V(-1.0, 0.5, 0.62)], () => 0.017, () => hex('#9a6c3c'), 7);
  timber.block(V(0.14, 0.022, 0.42), place(-0.95, 0.5, 0.84, 0.23), hex('#8f6236'));
  return parts;
}

/** A load of watermelons, loose in the middle and in baskets astern. */
export function melonBoat(light: boolean): Parts {
  const parts = blank();
  const { plain } = parts;
  const r = random(79);
  const { half } = hull(parts, 4.5, 1.3, hex('#7c6650'), r, [0.12]);
  const melon = (at: Vector3, size: number) => plain.fruit(at, V(size * 1.12, size, size), greenStripes, undefined, light ? 9 : 16, light ? 7 : 11);
  for (let layer = 0; layer < 3; layer++) {
    const reach = 0.95 - layer * 0.26;
    for (let x = -reach; x <= reach; x += 0.235) {
      const room = half(x + 0.45) - 0.1 - layer * 0.13;
      for (let z = -room; z <= room; z += 0.225) melon(V(x + 0.45 + r(-0.02, 0.02) + (layer % 2) * 0.1, SOLE + 0.11 + layer * 0.165 * smooth(1), z + r(-0.02, 0.02)), r(0.1, 0.128));
    }
  }
  for (const [x, z] of [[-0.95, -0.2], [-0.95, 0.2], [-1.34, 0]]) {
    basket(plain, V(x, SOLE, z), 0.2, 0.24);
    for (let i = 0; i < 5; i++) melon(V(x + Math.cos(i * 1.57) * (i < 4 ? 0.1 : 0), SOLE + (i < 4 ? 0.26 : 0.38), z + Math.sin(i * 1.57) * (i < 4 ? 0.1 : 0)), 0.1);
  }
  return parts;
}

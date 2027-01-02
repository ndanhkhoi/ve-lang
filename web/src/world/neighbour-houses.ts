import { type Color, Matrix4, type Scene, Vector3 } from 'three';
import { random } from '../gfx/shapes';
import { place, V } from './builder';
import { bamboo, blank, type Craft, flowerPot, hammock, hex, type Parts, type Random, shade, smooth } from './craft';
import { groundHeight, NEIGHBOURS } from './layout';
import { stool } from './trades';

/** Where each house has its windows, seen from its own middle: place, width, height. */
type Pane = [Matrix4, number, number];
const TIN_WINDOWS: Pane[] = [[place(-1.6, 1.6, -2.45), 0.78, 0.88], [place(1.9, 1.6, -2.45), 0.68, 0.88], ...[-1, 1].map((s): Pane => [place(s * 2.75, 1.62, 0.07, s * -Math.PI / 2), 0.82, 0.84])];
const STILT_WINDOWS: Pane[] = [[place(-1.85, 2.33, -1.2), 0.76, 0.82], [place(1.65, 2.33, -1.2), 0.76, 0.82], ...[-1, 1].map((s): Pane => [place(s * 2.85, 2.33, 1.1, s * -Math.PI / 2), 0.78, 0.82])];
const atTin = () => place(NEIGHBOURS.tin.x, groundHeight(NEIGHBOURS.tin), NEIGHBOURS.tin.z);
const atRiver = () => place(NEIGHBOURS.river.x, 0, NEIGHBOURS.river.z, -Math.PI / 2);

/** A sheet just in front of the dark behind every window bar, one metre square until it is stretched: for the lamplight in the evening. */
export const neighbourPanes = (): Matrix4[] => [[atTin(), TIN_WINDOWS], [atRiver(), STILT_WINDOWS]].flatMap(([house, panes]) =>
  (panes as Pane[]).map(([at, wide, tall]) => (house as Matrix4).clone().multiply(at).multiply(place(0, 0, 0.04, Math.PI)).scale(V(wide, tall, 1))));

/** The two houses next door, after the designer's pictures (art/design/tin-house.png and stilt-house.png). Both face -z before they are turned. */
export function buildNeighbourHouses(scene: Scene, craft: Craft): void {
  const first = craft.stand(tinHouse(craft.light));
  first.applyMatrix4(atTin());
  // Nhà sàn: its porch and its steps look out over the water towards our garden.
  const second = craft.stand(stiltHouse(craft.light));
  second.applyMatrix4(atRiver());
  scene.add(first, second);
}

const GREY = hex('#8d6f53');
const TEAL = hex('#5f9a92');

type Wall = { from: [number, number]; to: [number, number]; low: number; high: number; color: Color; upright?: boolean; /** Openings along the wall: from, to, sill, head. */ gaps?: [number, number, number, number][] };
/** A wall of boards between two corners, upright or lying, with openings left out. */
function boards({ timber }: Parts, { from, to, low, high, color, upright = false, gaps = [] }: Wall, r: Random): void {
  const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const turn = -Math.atan2(to[1] - from[1], to[0] - from[0]);
  const at = (s: number, y: number) => place(from[0] + ((to[0] - from[0]) * s) / long, y, from[1] + ((to[1] - from[1]) * s) / long, turn);
  const piece = (a: number, b: number, c: number, d: number, tone: number) => { if (b - a > 0.02 && d - c > 0.02) timber.block(V(b - a, d - c, 0.03), at((a + b) / 2, (c + d) / 2), shade(color, tone)); };
  const step = upright ? 0.17 : 0.16;
  for (let k = 0; k * step < (upright ? long : high - low); k++) {
    const tone = r(0.72, 1.08);
    const [a, b] = upright ? [k * step, Math.min(long, (k + 1) * step - 0.008)] : [low + k * step, Math.min(high, low + (k + 1) * step - 0.006)];
    let runs: [number, number][] = [upright ? [low - r(0, 0.03), high] : [0, long]];
    for (const [g0, g1, sill, head] of gaps) {
      const [hitFrom, hitTo, cutFrom, cutTo] = upright ? [g0, g1, sill, head] : [sill, head, g0, g1];
      if (b <= hitFrom || a >= hitTo) continue;
      runs = runs.flatMap(([c, d]) => [[c, Math.min(d, cutFrom)], [Math.max(c, cutTo), d]] as [number, number][]).filter(([c, d]) => d > c);
    }
    for (const [c, d] of runs) if (upright) piece(a, b, c, d, tone); else piece(c, d, a, b, tone);
  }
}

/** Corrugated iron between an eave and a ridge: grey where it is newest, rust where the rain has been at it. */
function iron({ plain }: Parts, eave: [Vector3, Vector3], ridge: [Vector3, Vector3], r: Random, light: boolean): void {
  const long = eave[0].distanceTo(eave[1]);
  const columns = Math.round(long / (light ? 0.075 : 0.042));
  const rows = 5;
  const out = new Vector3().crossVectors(eave[1].clone().sub(eave[0]), ridge[0].clone().sub(eave[0])).normalize();
  if (out.y < 0) out.negate();
  const panels = Array.from({ length: Math.ceil(long / 0.82) * 2 }, () => [r(), r(0, 6.3), r(0.85, 1.1)]);
  plain.sheet(Array.from({ length: rows + 1 }, (_, i) => Array.from({ length: columns + 1 }, (_, j) => {
    const u = j / columns; const v = i / rows;
    const p = eave[0].clone().lerp(eave[1], u).lerp(ridge[0].clone().lerp(ridge[1], u), v);
    return p.addScaledVector(out, 0.016 * Math.sin(j * Math.PI * (light ? 1 : 0.5)) + (v > 0.5 ? 0.012 : 0));
  })), (i, j) => [j, i], (i, j) => {
    const [age, seed, tone] = panels[Math.floor(((j / columns) * long) / 0.82) * 2 + (i > rows / 2 ? 1 : 0)] ?? panels[0];
    const streak = smooth(0.5 + 0.5 * Math.sin(j * 0.31 + seed) * Math.sin(i * 1.7 + seed * 2) + (age - 0.55) * 1.3);
    return shade(hex('#8f9a9e').lerp(hex('#8a4b2c'), streak * 0.85), tone);
  });
}

/** A roof with a ridge along x, closed by boards under its ends. */
function ironGable(parts: Parts, { x, front, back, eave, ridge, color }: { x: number; front: number; back: number; eave: number; ridge: number; color: Color }, r: Random, light: boolean): void {
  const middle = (front + back) / 2;
  const top: [Vector3, Vector3] = [V(-x - 0.35, ridge, middle), V(x + 0.35, ridge, middle)];
  const fall = (ridge - eave) / (middle - front);
  for (const z of [front - 0.35, back + 0.35]) iron(parts, [V(-x - 0.35, eave - 0.35 * fall, z), V(x + 0.35, eave - 0.35 * fall, z)], top, r, light);
  parts.timber.block(V(x * 2 + 0.75, 0.05, 0.26), place(0, ridge + 0.03, middle), hex('#76706a'));
  for (const s of [-1, 1]) for (let z = front + 0.085; z < back; z += 0.17) {
    const h = eave + (ridge - eave) * (1 - Math.abs(z - middle) / (middle - front));
    parts.timber.block(V(0.03, h - eave + 0.02, 0.16), place(s * x, (h + eave) / 2 - 0.02, z), shade(color, r(0.72, 1.05)));
  }
}

/** A window: a dark room behind bars, and two shutters folded back. */
function window_({ timber, plain }: Parts, at: Matrix4, wide: number, tall: number, paint: Color): void {
  const put = (size: Vector3, x: number, y: number, z: number, color: Color, turn = 0) => timber.block(size, at.clone().multiply(place(x, y, z, turn)), color);
  plain.block(V(wide, tall, 0.02), at.clone().multiply(place(0, 0, 0.06)), hex('#15110d'));
  for (const s of [-1, 1]) { put(V(0.06, tall + 0.12, 0.08), s * (wide / 2 + 0.03), 0, 0, shade(paint, 0.7)); put(V(wide + 0.12, 0.06, 0.08), 0, s * (tall / 2 + 0.03), 0, shade(paint, 0.7)); }
  for (let i = 1; i < 6; i++) put(V(0.018, tall, 0.018), -wide / 2 + (i * wide) / 6, 0, 0.01, shade(GREY, 0.8));
  for (const s of [-1, 1]) {
    const x = s * (wide / 2 + wide * 0.27);
    for (const e of [-1, 1]) put(V(0.045, tall, 0.03), x + e * wide * 0.22, 0, -0.06, shade(paint, 0.85));
    for (let i = 0; i < 9; i++) put(V(wide * 0.42, tall / 11, 0.018), x, -tall / 2 + ((i + 0.5) * tall) / 9, -0.06, shade(paint, 0.95 + (i % 2) * 0.1));
  }
}

function door({ timber, plain }: Parts, x: number, floor: number, z: number, wide: number, color: Color): void {
  plain.block(V(wide, 1.95, 0.02), place(x, floor + 0.98, z + 0.04), hex('#120e0b'));
  for (const s of [-1, 1]) timber.block(V(0.08, 2.05, 0.1), place(x + s * (wide / 2 + 0.03), floor + 1.0, z), shade(color, 0.7));
  timber.block(V(wide + 0.2, 0.08, 0.1), place(x, floor + 2.02, z), shade(color, 0.7));
  // One leaf stands open.
  for (let i = 0; i < 3; i++) timber.block(V(0.03, 1.9, wide / 6.4), place(x + wide / 2, floor + 0.97, z - 0.1 - (i * wide) / 6, 0.12), shade(color, 0.9 + i * 0.07));
}

/** Clothes on a line. */
function washing({ plain }: Parts, from: Vector3, to: Vector3, colors: string[]): void {
  plain.tube([from, from.clone().lerp(to, 0.5).add(V(0, -0.06, 0)), to], () => 0.006, () => hex('#4a4a46'), 4);
  const along = to.clone().sub(from);
  const side = along.clone().normalize();
  colors.forEach((color, i) => {
    const at = from.clone().addScaledVector(along, (i + 0.5) / colors.length).add(V(0, -0.05, 0));
    const wide = along.length() / colors.length * 0.38;
    plain.sheet([0, 0.33, 0.66, 1].map((v) => [-1, -0.4, 0.4, 1].map((u) => at.clone().addScaledVector(side, u * wide * (v < 0.3 ? 1 : 0.72)).add(V(0.02 * Math.sin(u * 4 + v * 5 + i), -v * (i % 2 ? 0.62 : 0.5), 0.03 * Math.cos(u * 5 + i))))), (a, b) => [b, a], (a) => shade(hex(color), 1 - 0.07 * a));
  });
}

/** Nhà tôn: turquoise boards on a concrete floor, a porch under the eave of the lane side and a lean-to at one end. */
function tinHouse(light: boolean): Parts {
  const parts = blank();
  const { timber, plain } = parts;
  const r = random(61);
  const [x, front, back, floor, eave, ridge] = [2.75, -2.45, 3.3, 0.28, 2.62, 4.0];
  plain.block(V(7, floor, 9.1), place(0, floor / 2 - 0.02, -0.05), hex('#9a958b')).block(V(1.5, 0.14, 0.5), place(0.4, 0.07, -4.8), hex('#8d887e'));
  // Red tiles on the porch.
  for (let i = 0; i < 17; i++) for (let j = 0; j < 5; j++) plain.block(V(0.385, 0.012, 0.385), place(-3.2 + i * 0.4, floor + 0.004, -4.35 + j * 0.4), shade(hex('#a5543c'), r(0.82, 1.08)));
  boards(parts, { from: [-x, front], to: [x, front], low: floor, high: eave, color: TEAL, upright: true, gaps: [[2.75, 3.65, floor, floor + 2], [0.75, 1.55, 1.15, 2.05], [4.3, 5.0, 1.15, 2.05]] }, r);
  for (const s of [-1, 1]) boards(parts, { from: [s * x, front], to: [s * x, back], low: floor, high: eave, color: TEAL, upright: true, gaps: [[2.1, 2.95, 1.2, 2.05]] }, r);
  boards(parts, { from: [-x, back], to: [x, back], low: floor, high: eave, color: TEAL, upright: true }, r);
  for (const a of [-1, 1]) for (const z of [front, back]) timber.block(V(0.12, eave - floor, 0.12), place(a * x, (eave + floor) / 2, z), shade(GREY, 0.75));
  ironGable(parts, { x, front, back, eave, ridge, color: TEAL }, r, light);
  door(parts, 0.45, floor, front, 0.86, hex('#7d5636'));
  for (const [at, wide, tall] of TIN_WINDOWS) window_(parts, at, wide, tall, hex('#4f6a72'));
  // The porch: posts, a beam, and a lower sheet of iron.
  for (const a of [-3.25, -1.1, 1.1, 3.25]) timber.block(V(0.1, 2.05, 0.1), place(a, floor + 1.0, -4.35), shade(GREY, r(0.7, 0.9)));
  timber.block(V(6.9, 0.1, 0.08), place(0, 2.3, -4.35), shade(GREY, 0.75));
  iron(parts, [V(-3.6, 2.28, -4.75), V(3.6, 2.28, -4.75)], [V(-3.6, 2.9, front + 0.1), V(3.6, 2.9, front + 0.1)], r, light);
  // And the lean-to on the east side with firewood, crates and a jar.
  for (const z of [-1.9, 0.6, 3.1]) timber.block(V(0.09, 2, 0.09), place(3.4, 1.0, z), shade(GREY, r(0.7, 0.9)));
  iron(parts, [V(3.65, 2.0, 3.4), V(3.65, 2.0, -2.2)], [V(x, 2.5, 3.4), V(x, 2.5, -2.2)], r, light);
  for (let i = 0; i < 22; i++) { const row = Math.floor(i / 6); plain.tube([V(2.85, floor + 0.07 + row * 0.115, 1.0 + (i % 6) * 0.13 + (row % 2) * 0.06), V(3.35, floor + 0.07 + row * 0.115, 1.0 + (i % 6) * 0.13 + (row % 2) * 0.06)], () => 0.06, () => shade(hex('#8a6642'), r(0.75, 1.15)), 7); }
  for (const [z, y] of [[-1.3, 0], [-0.85, 0], [-1.1, 0.29]]) for (let k = 0; k < 3; k++) for (const [w, d, dx, dz] of [[0.36, 0.02, 0, 0.19], [0.36, 0.02, 0, -0.19], [0.02, 0.38, 0.18, 0], [0.02, 0.38, -0.18, 0]]) plain.block(V(w, 0.07, d), place(3.08 + dx, floor + y + 0.05 + k * 0.09, z + dz), hex('#2f7a45'));
  hammock(parts, V(-3.2, 1.55, -4.3), V(-1.15, 1.55, -3.0), 0.66, 0.3, hex('#5d8f4a'));
  stool(parts, 2.2, -3.55, '#b5281f', floor); stool(parts, 2.75, -3.35, '#b5281f', floor);
  timber.block(V(0.62, 0.03, 0.62), place(2.45, floor + 0.48, -3.0), shade(GREY, 1.1)).block(V(0.08, 0.46, 0.08), place(2.45, floor + 0.24, -3.0), shade(GREY, 0.8));
  washing(parts, V(-3.3, 2.0, -3.1), V(-1.2, 2.05, -2.65), ['#e9e4d6', '#5f86ad', '#c9574a']);
  for (const [a, b, color] of [[-3.4, -4.55, '#d6418f'], [3.35, -4.55, '#e2b12e'], [1.35, -4.6, '#d6418f'], [-0.45, -4.6, '#e9e4d6']] as const) flowerPot(parts, V(a, floor - 0.02, b), 2.3, hex(color), r);
  // An aerial, and old tyres that hold the iron down in a storm.
  plain.tube([V(1.7, ridge, 0.5), V(1.7, ridge + 1.15, 0.5)], () => 0.014, () => hex('#8a8f92'), 5);
  for (let i = 0; i < 5; i++) plain.tube([V(1.35 + i * 0.16, ridge + 1.1, 0.5 - 0.3 + i * 0.03), V(1.35 + i * 0.16, ridge + 1.1, 0.5 + 0.3 - i * 0.03)], () => 0.007, () => hex('#8a8f92'), 4);
  plain.tube([V(1.25, ridge + 1.1, 0.5), V(2.1, ridge + 1.1, 0.5)], () => 0.009, () => hex('#8a8f92'), 4);
  return parts;
}

/** Nhà sàn: bare boards gone silver on posts over the water, a railed porch, and steps down to the landing. */
function stiltHouse(light: boolean): Parts {
  const parts = blank();
  const { timber, plain } = parts;
  const r = random(67);
  const WORN = hex('#927659');
  const [x, front, back, floor, eave, ridge, porch] = [2.85, -1.2, 3.9, 1.05, 3.1, 4.4, -3.2];
  for (const a of [-x, 0, x]) for (const z of [porch + 0.1, front, 1.3, back]) {
    timber.block(V(0.17, floor + 1.7, 0.17), place(a, (floor - 1.7) / 2, z, r(-0.1, 0.1)), shade(WORN, r(0.55, 0.72)));
    plain.block(V(0.36, 0.5, 0.36), place(a, -0.5, z), hex('#8b867c'));
  }
  // Braces between the posts.
  for (const a of [-x, x]) for (const [z0, z1] of [[front, 1.3], [1.3, back]]) plain.tube([V(a, -0.2, z0), V(a, floor - 0.1, z1)], () => 0.035, () => shade(WORN, 0.6), 6);
  for (const z of [porch + 0.05, front, 1.3, back]) timber.block(V(x * 2 + 0.3, 0.14, 0.1), place(0, floor - 0.12, z), shade(WORN, 0.7));
  for (let z = porch; z < back + 0.05; z += 0.2) timber.block(V(x * 2 + 0.24, 0.04, 0.185), place(r(-0.02, 0.02), floor - 0.03, z), shade(WORN, r(0.72, 1.02)));
  boards(parts, { from: [-x, front], to: [x, front], low: floor, high: eave, color: WORN, gaps: [[2.2, 3.1, floor, floor + 2], [0.6, 1.4, floor + 0.85, floor + 1.7], [4.1, 4.9, floor + 0.85, floor + 1.7]] }, r);
  for (const s of [-1, 1]) boards(parts, { from: [s * x, front], to: [s * x, back], low: floor, high: eave, color: WORN, gaps: [[1.9, 2.7, floor + 0.85, floor + 1.7]] }, r);
  boards(parts, { from: [-x, back], to: [x, back], low: floor, high: eave, color: WORN }, r);
  for (const a of [-1, 1]) for (const z of [front, back]) timber.block(V(0.13, eave - floor, 0.13), place(a * x, (eave + floor) / 2, z), shade(WORN, 0.65));
  ironGable(parts, { x, front, back, eave, ridge, color: WORN }, r, light);
  door(parts, -0.2, floor, front, 0.86, hex('#7d5636'));
  for (const [at, wide, tall] of STILT_WINDOWS) window_(parts, at, wide, tall, hex('#7a5a3c'));
  // Porch roof, posts and rails; the middle is open for the steps.
  for (const a of [-x, -0.85, 0.5, x]) timber.block(V(0.1, 1.9, 0.1), place(a, floor + 0.95, porch + 0.1), shade(WORN, r(0.62, 0.8)));
  timber.block(V(x * 2 + 0.3, 0.1, 0.09), place(0, floor + 1.86, porch + 0.1), shade(WORN, 0.7));
  iron(parts, [V(-x - 0.4, floor + 1.78, porch - 0.4), V(x + 0.4, floor + 1.78, porch - 0.4)], [V(-x - 0.4, floor + 2.3, front + 0.08), V(x + 0.4, floor + 2.3, front + 0.08)], r, light);
  const rail = (a: [number, number], b: [number, number]) => {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const turn = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (const y of [0.34, 0.82]) timber.block(V(long, 0.055, 0.045), place((a[0] + b[0]) / 2, floor + y, (a[1] + b[1]) / 2, turn), shade(WORN, 0.8));
    for (let s = 0.12; s < long; s += 0.17) timber.block(V(0.035, 0.5, 0.028), place(a[0] + ((b[0] - a[0]) * s) / long, floor + 0.58, a[1] + ((b[1] - a[1]) * s) / long, turn), shade(WORN, r(0.7, 0.95)));
  };
  rail([-x, porch + 0.1], [-0.85, porch + 0.1]); rail([0.5, porch + 0.1], [x, porch + 0.1]); rail([-x, porch + 0.1], [-x, front]); rail([x, porch + 0.1], [x, front]);
  // Steps from the porch to the water's edge.
  for (let i = 0; i < 6; i++) timber.block(V(1.15, 0.045, 0.24), place(-0.17, floor - 0.18 - i * 0.21, porch - 0.12 - i * 0.24), shade(WORN, r(0.75, 1)));
  for (const s of [-1, 1]) timber.block(V(0.06, 0.2, 2.0), new Matrix4().makeRotationX(-0.72).setPosition(-0.17 + s * 0.56, floor - 0.72, porch - 0.72), shade(WORN, 0.68));
  hammock(parts, V(1.0, floor + 1.35, porch + 0.35), V(x - 0.1, floor + 1.35, front - 0.15), 0.62, 0.28, hex('#b99a5f'));
  washing(parts, V(-x + 0.1, floor + 1.55, porch + 0.5), V(-x + 0.1, floor + 1.55, front - 0.1), ['#d9d3c2', '#8a5a6b', '#57748c']);
  for (const [a, b, color] of [[-1.2, porch + 0.35, '#e2b12e'], [0.85, porch + 0.3, '#d6418f'], [-x + 0.3, porch + 0.35, '#e9e4d6']] as const) flowerPot(parts, V(a, floor, b), 1.9, hex(color), r);
  bamboo(parts, V(x + 0.3, -0.9, porch - 0.5), V(x + 0.34, 1.5, porch - 0.5), 0.045, 0.8);
  return parts;
}

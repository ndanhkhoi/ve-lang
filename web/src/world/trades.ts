import { Color, type Group, Matrix4, type Scene, Vector3 } from 'three';
import { random } from '../gfx/shapes';
import { place, V } from './builder';
import { BAMBOO, bamboo, basket, blank, cabbage, type Craft, gable, greenStripes, hammock, hex, joined, parasol, type Parts, pineapple, pumpkin, type Random, ribs, ROPE, shade, veil } from './craft';
import { BICYCLES, CAFE, CAKES, CLOTHES, COOP, groundHeight, type Point, SLIP, STALLS, TARPS, TRELLIS } from './layout';
import { bicycle, coop, tarpStall } from './market-things';
import { buildNeighbourHouses } from './neighbour-houses';
import { luffaTrellis } from './trellis';

/** Where people of the hamlet make their living, built by hand after the designer's pictures (art/design/quan-vong, dong-xuong, mam-banh, p-stall). Returns our own washing, which comes in when it rains. */
export function buildTrades(scene: Scene, craft: Craft): Group {
  const put = (thing: Group, { x, z }: Point, turn = 0) => { thing.position.set(x, groundHeight({ x, z }), z); thing.rotation.y = turn; return thing; };
  buildNeighbourHouses(scene, craft);
  scene.add(veil(joined([
    put(craft.stand(coffeeHut(craft.light)), CAFE), put(craft.stand(slipway()), SLIP), put(craft.stand(cakeTable(craft.light)), CAKES),
    ...STALLS.map((p, i) => put(craft.stand(stall(craft.light, i)), p, (i - 1) * 0.06)),
  ]), 0.7));
  scene.add(joined([...BICYCLES.map((p) => put(craft.stand(bicycle(craft.light)), p, p.turn)), put(craft.stand(coop(craft.light)), COOP)]));
  // A tarpaulin stretched at head height would otherwise fill the whole view of somebody behind it.
  scene.add(veil(joined(TARPS.map((p, i) => put(craft.stand(tarpStall(craft.light, i)), p, p.turn))), 0.35));
  scene.add(put(craft.stand(linePosts()), CLOTHES, Math.PI / 2));
  scene.add(veil(put(craft.stand(luffaTrellis(craft.light)), TRELLIS), 0.4));
  const washing = craft.stand(ourWashing());
  scene.add(put(washing, CLOTHES, Math.PI / 2));
  return washing;
}

/** The clothes line: two bamboo crotches and a pole across. */
function linePosts(): Parts {
  const parts = blank();
  for (const s of [-1, 1]) {
    bamboo(parts, V(s * 1.28, -0.1, 0), V(s * 1.22, 1.72, 0), 0.035);
    bamboo(parts, V(s * 1.52, -0.05, 0.34), V(s * 1.2, 1.66, -0.06), 0.026, 0.85);
    parts.plain.tube(circle(V(s * 1.22, 1.6, 0), 0.05, 8), () => 0.014, () => ROPE, 5);
  }
  bamboo(parts, V(-1.55, 1.68, 0), V(1.55, 1.7, 0), 0.024, 1.1);
  return parts;
}

/** Áo bà ba, quần đen, khăn rằn and a child's shirt, hung over the pole. */
function ourWashing(): Parts {
  const parts = blank();
  const { plain } = parts;
  // A piece of cloth from the pole down: how wide it is and how far it has come, at `v` from 0 to 1.
  const cloth = (x: number, long: number, half: (v: number) => number, color: (u: number, v: number) => Color, lean = 0, z = 0) => plain.sheet(
    Array.from({ length: 11 }, (_, i) => Array.from({ length: 11 }, (_, j) => { const [v, u] = [i / 10, j / 5 - 1]; return V(x + u * half(v) + lean * v, 1.7 - v * long, z + 0.03 + (0.008 + 0.03 * v) * Math.sin(u * 5.2 + x * 7 + v * 1.6)); })),
    (i, j) => [j, i], (i, j) => shade(color(j / 5 - 1, i / 10), 0.94 + 0.08 * Math.cos((j / 5 - 1) * 5.2 + x * 7)));
  const shirt = (x: number, size: number, color: Color) => {
    const seam = (u: number, v: number) => shade(color, Math.abs(u) < 0.06 ? 0.72 : v > 0.94 ? 0.82 : 1);
    cloth(x, 0.66 * size, (v) => size * (0.2 + 0.035 * v), seam);
    for (const s of [-1, 1]) cloth(x + s * 0.23 * size, 0.5 * size, (v) => size * (0.085 - 0.015 * v), () => color, s * 0.13 * size, -0.01);
  };
  shirt(-0.86, 1, hex('#8a5f86'));
  shirt(0.92, 0.72, hex('#d9c45a'));
  for (const s of [-1, 1]) cloth(-0.18 + s * 0.085, 0.86, (v) => 0.1 + 0.02 * v, () => hex('#2b2a2e'), s * 0.03);
  cloth(0.38, 0.62, () => 0.15, (u, v) => hex('#efe9dc').lerp(hex('#26262b'), (Math.sin(u * 15) > 0 ? 0.45 : 0) + (Math.sin(v * 40) > 0 ? 0.45 : 0)));
  return parts;
}

const PLANK = hex('#8a6440');
const circle = (at: Vector3, r: number, n = 18) => Array.from({ length: n + 1 }, (_, i) => at.clone().add(V(Math.cos((i / n) * 6.2832) * r, 0, Math.sin((i / n) * 6.2832) * r)));

/** Four legs and a slatted top. */
function table({ timber }: Parts, x: number, y: number, z: number, wide: number, deep: number, tone = 1): void {
  for (const a of [-1, 1]) for (const b of [-1, 1]) timber.block(V(0.06, y, 0.06), place(x + a * (wide / 2 - 0.07), y / 2, z + b * (deep / 2 - 0.07)), shade(PLANK, 0.8 * tone));
  for (const b of [-1, 1]) timber.block(V(wide - 0.1, 0.06, 0.035), place(x, y - 0.06, z + b * (deep / 2 - 0.06)), shade(PLANK, 0.75 * tone));
  const slats = Math.round(deep / 0.13);
  for (let i = 0; i < slats; i++) timber.block(V(wide, 0.028, deep / slats - 0.01), place(x, y + 0.012, z - deep / 2 + ((i + 0.5) * deep) / slats), shade(PLANK, tone * (0.9 + 0.16 * ((i * 7) % 5) / 5)));
}

/** A moulded plastic stool, the kind every street stall has. */
export function stool({ plain }: Parts, x: number, z: number, color: string, floor = 0): void {
  const tone = hex(color);
  for (const a of [-1, 1]) for (const b of [-1, 1]) plain.block(V(0.05, 0.27, 0.05), new Matrix4().makeRotationZ(a * 0.1).setPosition(x + a * 0.115, floor + 0.135, z + b * 0.115), shade(tone, 0.82));
  plain.block(V(0.27, 0.035, 0.27), place(x, floor + 0.28, z), tone).block(V(0.25, 0.05, 0.25), place(x, floor + 0.25, z), shade(tone, 0.72));
}

/** Quán cà phê võng: thatch on bamboo, three hammocks, a counter with jars, a cloth filter and an ice box. */
function coffeeHut(light: boolean): Parts {
  const parts = blank();
  const { timber, plain } = parts;
  const r = random(41);
  const [wide, deep, high] = [2.3, 1.45, 2.05];
  for (const x of [-wide, 0, wide]) for (const z of [-deep, deep]) bamboo(parts, V(x, -0.1, z), V(x, high + (Math.abs(z) < 0.1 ? 0.5 : 0), z), 0.056);
  for (const z of [-deep, deep]) bamboo(parts, V(-wide - 0.25, high, z), V(wide + 0.25, high, z), 0.045, 0.92);
  for (const x of [-wide, 0, wide]) {
    bamboo(parts, V(x, high + 0.03, -deep - 0.2), V(x, high + 0.03, deep + 0.2), 0.04, 0.88);
    for (const s of [-1, 1]) bamboo(parts, V(x, high + 0.02, s * (deep + 0.32)), V(x, high + 0.92, 0), 0.034, 0.82);
  }
  for (const s of [-1, 1]) for (const x of [-wide, wide]) bamboo(parts, V(x, high - 0.45, s * deep), V(x * 0.8, high, s * deep), 0.026, 0.9);
  gable(parts, V(0, high - 0.02, 0), wide * 2 + 0.9, deep * 2 + 1.15, 1.0, r, light ? 5 : 7);
  hammock(parts, V(-wide, 1.18, -deep), V(0, 1.18, -deep), 0.66, 0.3, hex('#b8323a'));
  hammock(parts, V(-wide, 1.18, deep), V(0, 1.18, deep), 0.64, 0.3, hex('#2f6fb3'));
  hammock(parts, V(-wide, 1.2, -deep + 0.05), V(-wide, 1.2, deep - 0.05), 0.68, 0.3, hex('#2f8f4a'));
  // The counter of upright boards, and what stands on it.
  const [cx, cz, top] = [1.25, 0.35, 0.86];
  for (let i = 0; i < 11; i++) timber.block(V(0.148, top - 0.03, 0.03), place(cx - 0.78 + i * 0.156, (top - 0.03) / 2, cz - 0.28), shade(PLANK, r(0.75, 1.02)));
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) timber.block(V(0.03, top - 0.03, 0.135), place(cx + s * 0.85, (top - 0.03) / 2, cz - 0.21 + i * 0.145), shade(PLANK, r(0.7, 0.95)));
  timber.block(V(1.86, 0.045, 0.72), place(cx, top, cz), shade(PLANK, 1.1));
  const jar = (x: number, z: number, inside: string) => {
    plain.tube([V(x, top + 0.02, z), V(x, top + 0.17, z)], () => 0.052, (t) => (t > 0.75 ? hex('#cfd8d6') : hex(inside)), 12);
    plain.tube([V(x, top + 0.17, z), V(x, top + 0.2, z), V(x, top + 0.201, z)], (t) => (t > 0.9 ? 0 : 0.056), () => hex('#a33127'), 12);
  };
  jar(0.55, 0.3, '#3a2114'); jar(0.69, 0.42, '#5d3a1f'); jar(0.83, 0.3, '#e7dcc0');
  // Phin vợt: a cloth bag on a stand over the pot.
  plain.tube([V(1.1, top + 0.02, 0.4), V(1.1, top + 0.14, 0.4), V(1.1, top + 0.2, 0.4)], (t) => 0.075 - 0.02 * t, () => hex('#a9b1b3'), 14);
  for (const s of [-1, 1]) plain.tube([V(1.1 + s * 0.09, top + 0.02, 0.4), V(1.1 + s * 0.09, top + 0.42, 0.4)], () => 0.007, () => hex('#5a5f60'), 5);
  plain.tube(circle(V(1.1, top + 0.42, 0.4), 0.088), () => 0.007, () => hex('#5a5f60'), 5).tube([V(1.1, top + 0.42, 0.4), V(1.1, top + 0.3, 0.4), V(1.1, top + 0.22, 0.4)], (t) => 0.085 * (1 - t * 0.8), () => hex('#6d4a2e'), 12);
  plain.block(V(0.44, 0.26, 0.3), place(1.62, top + 0.15, 0.38), hex('#b62a24')).block(V(0.47, 0.06, 0.33), place(1.62, top + 0.31, 0.38), hex('#e9e6df'));
  for (let i = 0; i < 4; i++) plain.tube([V(0.95 + i * 0.1, top + 0.02, 0.14), V(0.95 + i * 0.1, top + 0.13, 0.14)], (t) => 0.026 + 0.008 * t, () => hex(i % 2 ? '#caa06a' : '#3b2215'), 9);
  // Bananas on a string from the beam.
  plain.tube([V(1.9, high, -deep), V(1.9, 1.72, -deep)], () => 0.006, () => ROPE, 4);
  for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.28; const at = V(1.9 + Math.cos(a) * 0.05, 1.7, -deep + Math.sin(a) * 0.05); plain.tube([at, at.clone().add(V(Math.cos(a) * 0.07, -0.1, Math.sin(a) * 0.07)), at.clone().add(V(Math.cos(a) * 0.05, -0.2, Math.sin(a) * 0.05))], (t) => 0.024 * Math.sin(0.5 + t * 2.3), () => hex('#e2b92f'), 7); }
  // A low table out in front with stools round it.
  table(parts, 1.2, 0.42, -2.0, 0.62, 0.46, 0.85);
  for (const [x, z, c] of [[0.66, -2.05, '#b5281f'], [1.74, -1.95, '#2b62a8'], [1.2, -2.55, '#b5281f']] as const) stool(parts, x, z, c);
  for (const x of [1.08, 1.3]) plain.tube([V(x, 0.44, -2), V(x, 0.56, -2)], (t) => 0.03 + 0.008 * t, () => hex('#4a2b18'), 9);
  return parts;
}

/** A sampan half built: fresh planks on two trestles, ribs inside, one side still open, shavings on the ground. */
function slipway(): Parts {
  const parts = blank();
  const { timber, plain } = parts;
  const r = random(43);
  const fresh = hex('#d8b27a');
  const LONG = 3.7;
  const ts = Array.from({ length: 21 }, (_, i) => i / 20);
  const half = (t: number) => 0.06 + 0.5 * Math.sin(Math.PI * t) ** 0.62;
  const rise = (t: number) => 0.34 * Math.abs(2 * t - 1) ** 2.4;
  const at = (t: number, up: number, s: number, out = 0) => V((t - 0.5) * LONG, 0.66 + rise(t) + up * 0.42, s * (half(t) * (0.66 + 0.34 * up) + out));
  timber.sheet(ts.map((t) => [-1, -0.33, 0.33, 1].map((u) => at(t, 0, 1).setZ(u * half(t) * 0.66))), (i, j) => [j * 0.25, i * 0.19], () => shade(fresh, 0.86));
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
    // The top plank on the near side is not on yet.
    if (s < 0 && k === 2) continue;
    timber.sheet(ts.map((t) => [at(t, k / 3, s, 0.014), at(t, (k + 1) / 3, s, 0.002)]), (i, j) => [k * 0.3 + j * 0.14, i * 0.19], () => shade(fresh, 0.92 + k * 0.06));
  }
  for (let i = 1; i < 8; i++) { const t = i / 8; timber.sheet([-1, -0.72, -0.3, 0.3, 0.72, 1].map((u) => [-0.022, 0.022].map((d) => at(t, Math.max(0, (Math.abs(u) - 0.6) / 0.4), Math.sign(u), -0.03).setZ(u * half(t) * (Math.abs(u) > 0.7 ? 0.94 : 0.9)).add(V(d, 0.035, 0)))), (a, b) => [b * 0.05, a * 0.2], () => shade(fresh, 0.76)); }
  for (const t of [0.16, 0.5, 0.84]) timber.block(V(0.2, 0.03, half(t) * 1.8), place((t - 0.5) * LONG, 0.66 + rise(t) + 0.34, 0), shade(fresh, 1.05));
  for (const s of [-1, 1]) timber.block(V(0.16, 0.3, 0.16), place(s * (LONG / 2), 1.2, 0), shade(fresh, 0.95));
  // Trestles.
  for (const x of [-0.95, 0.95]) {
    timber.block(V(0.1, 0.1, 1.25), place(x, 0.63, 0), shade(PLANK, 0.95));
    for (const a of [-1, 1]) for (const b of [-1, 1]) timber.block(V(0.06, 0.68, 0.06), new Matrix4().makeRotationZ(a * 0.26).setPosition(x + a * 0.1, 0.32, b * 0.48), shade(PLANK, 0.85));
    for (const b of [-1, 1]) timber.block(V(0.34, 0.05, 0.04), place(x, 0.26, b * 0.48), shade(PLANK, 0.8));
  }
  for (let i = 0; i < 4; i++) timber.block(V(2.1, 0.035, 0.19), place(0.5 + i * 0.05, 0.03 + i * 0.037, -0.95 + r(-0.05, 0.05), r(-0.09, 0.09)), shade(fresh, r(0.88, 1.06)));
  // A hammer on the pile, and curls from the plane.
  plain.tube([V(0.2, 0.2, -1.0), V(0.5, 0.2, -0.86)], () => 0.014, () => hex('#9a7246'), 7).block(V(0.05, 0.05, 0.13), place(0.2, 0.2, -1, 0.44), hex('#55595c'));
  for (let i = 0; i < 26; i++) { const p = V(r(-1.5, 1.6), 0.025, r(-1.3, 0.9)); const a = r(0, 6.3); plain.sheet([0, 1, 2, 3, 4, 5].map((k) => [-0.014, 0.014].map((d) => p.clone().add(V(Math.cos(a) * 0.03 * Math.cos(k) - Math.sin(a) * d, 0.022 + 0.026 * Math.sin(k), Math.sin(a) * 0.03 * Math.cos(k) + Math.cos(a) * d)))), (x, y) => [x, y], () => shade(hex('#ecd3a2'), r(0.85, 1.05))); }
  return parts;
}

/** A flat woven tray with a leaf on it. */
function tray({ plain }: Parts, at: Vector3, wide: number): void {
  plain.tube(circle(at.clone().add(V(0, 0.02, 0)), wide), () => 0.014, (t) => shade(hex('#b58d4f'), Math.round(t * 60) % 2 ? 1.1 : 0.8), 6);
  plain.tube([at, at.clone().add(V(0, 0.004, 0)), at.clone().add(V(0, 0.005, 0))], (t) => (t > 0.9 ? 0 : wide), () => hex('#a98243'), 18);
  for (let i = 0; i < 3; i++) plain.blade({ at: at.clone().add(V(-wide * 0.85, 0.012 + i * 0.002, (i - 1) * wide * 0.5)), yaw: Math.PI / 2, pitch: 0, length: wide * 1.7, width: wide * 0.62, segments: 2, color: hex('#3f7f2f'), tip: hex('#5c9a3e'), profile: () => 1 });
}

/** Mâm bánh: trays of cakes on banana leaf under a striped parasol, with a pot steaming beside them. */
function cakeTable(light: boolean): Parts {
  const parts = blank();
  const { plain } = parts;
  const [wide, deep, top] = [1.55, 0.82, 0.55];
  table(parts, 0, top, 0, wide, deep);
  const y = top + 0.035;
  const spots: [number, number][] = [[-0.5, -0.16], [0, -0.2], [0.5, -0.16], [-0.26, 0.2], [0.28, 0.2]];
  for (const [x, z] of spots) tray(parts, V(x, y, z), 0.19);
  const ring = (k: number, n: number, d: number) => [Math.cos((k / n) * 6.28) * d, Math.sin((k / n) * 6.28) * d];
  // Bánh ít in leaf pyramids.
  for (let k = 0; k < 7; k++) { const [a, b] = k ? ring(k, 6, 0.105) : [0, 0]; plain.tube([V(-0.5 + a, y + 0.02, -0.16 + b), V(-0.5 + a, y + 0.1, -0.16 + b)], (t) => 0.055 * (1 - t) + 0.002, (t) => shade(hex('#2f6a2a'), 0.8 + 0.5 * t), 4); }
  // Bánh tét, in slices and whole.
  for (let k = 0; k < 5; k++) { const [a, b] = ring(k, 5, 0.09); const at = V(a, y + 0.05, -0.2 + b); plain.tube([at, at.clone().add(V(0, 0.03, 0))], () => 0.045, () => hex('#4d8038'), 12).tube([at.clone().add(V(0, 0.03, 0)), at.clone().add(V(0, 0.033, 0)), at.clone().add(V(0, 0.034, 0))], (t) => (t > 0.9 ? 0 : 0.043), () => hex('#e6e2b8'), 12).tube([at.clone().add(V(0, 0.034, 0)), at.clone().add(V(0, 0.036, 0)), at.clone().add(V(0, 0.037, 0))], (t) => (t > 0.9 ? 0 : 0.018), () => hex('#a8435c'), 10); }
  for (let k = 0; k < 8; k++) { const [a, b] = k ? ring(k, 7, 0.11) : [0, 0]; plain.fruit(V(0.5 + a, y + 0.035, -0.16 + b), V(0.052, 0.022, 0.034), () => hex('#dda032'), undefined, light ? 8 : 12, 6); }
  for (let k = 0; k < 7; k++) { const [a, b] = k ? ring(k, 6, 0.11) : [0, 0]; plain.fruit(V(-0.26 + a, y + 0.04, 0.2 + b), V(0.045, 0.034, 0.045), (_, v) => hex('#7cb342').lerp(hex('#d6ecb0'), v < 0.3 ? 0.6 : 0), undefined, light ? 8 : 12, 6); }
  for (let k = 0; k < 6; k++) { const [a, b] = ring(k, 6, 0.1); for (let n = 0; n < 2; n++) plain.block(V(0.075, 0.024, 0.06), place(0.28 + a, y + 0.03 + n * 0.026, 0.2 + b, k), hex(n ? '#a7d36b' : '#5f9c3c')); }
  // Clay stove and pot.
  const s = V(1.12, 0, 0.05);
  plain.tube([0, 0.3, 0.55, 1].map((t) => s.clone().add(V(0, 0.34 * t, 0))), (t) => [0.15, 0.17, 0.19, 0.2][Math.round(t * 3)], (t) => shade(hex('#b3603c'), 0.8 + 0.25 * t), 16);
  plain.block(V(0.12, 0.09, 0.02), place(s.x - 0.02, 0.13, s.z - 0.172), hex('#2a1610')).block(V(0.08, 0.05, 0.022), place(s.x - 0.02, 0.12, s.z - 0.174), hex('#f08a2c'));
  plain.tube([0.34, 0.36, 0.56, 0.58].map((h) => s.clone().setY(h)), (t) => [0.17, 0.185, 0.185, 0.195][Math.round(t * 3)], () => hex('#b9c0c2'), 20);
  plain.tube([0.58, 0.62, 0.645, 0.646].map((h) => s.clone().setY(h)), (t) => [0.195, 0.14, 0.05, 0][Math.round(t * 3)], () => hex('#cdd3d4'), 20).fruit(s.clone().setY(0.665), V(0.022, 0.018, 0.022), () => hex('#3a3a3a'), undefined, 8, 6);
  parasol(parts, V(-0.55, 0, 0.5), 2.25, 1.15, [hex('#b8392f'), hex('#eadfc8')]);
  return parts;
}

/** A market stall: thatch on rough posts, a counter heaped with what the gardens gave that morning. */
/** What lies in heaps on each counter: size of one, colour, how many in a row, how far apart, how many. */
const HEAPS: [Vector3, string, number, number, number][][] = [
  [[V(0.052, 0.046, 0.052), '#d23a24', 4, 0.1, 20], [V(0.042, 0.042, 0.11), '#5a2f6b', 3, 0.095, 12], [V(0.032, 0.032, 0.13), '#5f9a3c', 3, 0.085, 12]],
  [[V(0.062, 0.06, 0.062), '#e8862a', 4, 0.118, 23], [V(0.05, 0.05, 0.085), '#e6b23a', 3, 0.11, 14], [V(0.07, 0.07, 0.09), '#c23563', 2, 0.14, 9]],
  [[V(0.04, 0.04, 0.12), '#e3bd3c', 4, 0.09, 17], [V(0.05, 0.045, 0.1), '#9a4654', 3, 0.108, 14], [V(0.05, 0.048, 0.05), '#a9c65c', 3, 0.1, 13]],
];
const AWNINGS = [null, ['#2f6cae', '#efe9da'], ['#b8402f', '#ecd9a8']] as const;

function stall(light: boolean, which: number): Parts {
  const parts = blank();
  const { timber, plain } = parts;
  const r: Random = random(47 + which);
  const [wide, deep, high] = [1.28, 0.78, 2.02];
  for (const x of [-wide, wide]) for (const z of [-deep, deep]) timber.block(V(0.09, high + 0.1, 0.09), place(x, high / 2 - 0.05, z, r(-0.2, 0.2)), shade(PLANK, r(0.62, 0.8)));
  for (const z of [-deep, deep]) bamboo(parts, V(-wide - 0.2, high, z), V(wide + 0.2, high, z), 0.04, 0.85);
  for (const x of [-wide, wide]) { bamboo(parts, V(x, high + 0.02, -deep - 0.25), V(x, high + 0.02, deep + 0.25), 0.036, 0.8); for (const s of [-1, 1]) bamboo(parts, V(x, high, s * (deep + 0.3)), V(x, high + 0.62, 0), 0.03, 0.78); }
  gable(parts, V(0, high - 0.02, 0), wide * 2 + 0.66, deep * 2 + 0.9, 0.7, r, light ? 4 : 5);
  // The counter faces the lane; its top slopes towards the buyer, held in by a lip.
  const front = -0.74;
  for (let i = 0; i < 15; i++) timber.block(V(0.166, 0.62, 0.03), place(-1.19 + i * 0.17, 0.33, front), shade(PLANK, r(0.68, 1)));
  const slope = new Matrix4().makeRotationX(-0.24).setPosition(0, 0.74, front + 0.3);
  timber.block(V(2.6, 0.035, 0.78), slope, shade(PLANK, 0.95)).block(V(2.62, 0.1, 0.035), place(0, 0.68, front - 0.09), shade(PLANK, 1.05));
  const on = (x: number, d: number, lift: number) => V(x, 0.66 + d * 0.24 + lift, front - 0.02 + d);
  // Heaps, from left to right: cabbages, tomatoes, aubergines, cucumbers, chillies, greens, pumpkins.
  for (let i = 0; i < 5; i++) cabbage(plain, on(-1.08 + (i % 3) * 0.2, 0.12 + Math.floor(i / 3) * 0.24, 0.12), 0.105, r);
  const pile = (x: number, count: number, size: Vector3, color: string, cols: number, step: number) => { for (let i = 0; i < count; i++) plain.fruit(on(x + (i % cols) * step + r(-0.01, 0.01), 0.08 + Math.floor((i % (cols * 4)) / cols) * step, 0.05 + Math.floor(i / (cols * 4)) * step * 0.8), size, (_, v) => (v < 0.12 ? hex('#4b7a34') : hex(color)), undefined, light ? 7 : 11, light ? 5 : 8); };
  [-0.5, -0.07, 0.24].forEach((x, i) => { const [size, color, cols, step, count] = HEAPS[which][i]; pile(x, count, size, color, cols, step); });
  // A strip of cloth keeps the morning sun off two of them.
  const cloth = AWNINGS[which];
  if (cloth) plain.sheet([0, 0.5, 1, 1.15].map((v) => Array.from({ length: 27 }, (_, j) => V(-1.5 + (j / 26) * 3, high - 0.04 - v * 0.34 - (v > 1 ? 0.06 + 0.03 * Math.sin(j * 1.4) : 0.05 * Math.sin((j / 26) * 9.4) * v), -deep - 0.2 - Math.min(v, 1) * 0.72))), (i, j) => [j, i], (i, j) => shade(hex(cloth[Math.floor(j / 3) % 2]), i > 2 ? 0.8 : 1));
  for (let i = 0; i < (light ? 30 : 70); i++) plain.blade({ at: on(0.52 + r(0, 0.34), r(0.05, 0.5), 0.03), yaw: r(0, 6.3), pitch: r(0.3, 1.2), length: r(0.14, 0.24), width: r(0.05, 0.09), droop: 0.9, segments: 2, color: hex('#3f7a24'), tip: hex('#86b94c'), fold: 0.2 });
  for (const [x, d, size] of [[1.02, 0.16, 0.13], [1.06, 0.44, 0.15]] as const) plain.fruit(on(x, d, size * 0.75), V(size, size * 0.74, size), pumpkin, ribs, light ? 12 : 20, light ? 7 : 11);
  // On the ground in front: a basket of khóm and two melons. Strings of garlic hang from the beam.
  basket(plain, V(-0.98, 0, front - 0.36), 0.27, 0.24);
  for (let i = 0; i < 5; i++) pineapple(plain, V(-0.98 + Math.cos(i * 1.26) * 0.13, 0.27, front - 0.36 + Math.sin(i * 1.26) * 0.13), 0.17, 0.35, i * 1.26, light ? 4 : 8);
  for (const [x, z] of [[0.84, -0.3], [1.16, -0.34], [1.0, -0.56]]) plain.fruit(V(x, 0.135, front + z), V(0.17, 0.14, 0.145), greenStripes, undefined, light ? 14 : 22, light ? 7 : 12);
  // Two of them keep their stock in crates and open sacks.
  if (which) for (const [x, z, y] of [[0.1, -0.34, 0], [0.5, -0.38, 0], [0.28, -0.35, 0.27]] as const) { for (let k = 0; k < 3; k++) { for (const s of [-1, 1]) { timber.block(V(0.38, 0.065, 0.014), place(x, y + 0.05 + k * 0.085, front + z + s * 0.14), shade(PLANK, r(0.9, 1.2))); timber.block(V(0.014, 0.065, 0.28), place(x + s * 0.19, y + 0.05 + k * 0.085, front + z), shade(PLANK, r(0.9, 1.2))); } } for (let k = 0; k < 12; k++) plain.fruit(V(x - 0.13 + (k % 4) * 0.088, y + 0.23, front + z - 0.09 + Math.floor(k / 4) * 0.09), V(0.047, 0.045, 0.047), () => hex(HEAPS[which][which - 1][1]), undefined, 8, 6); }
  for (const x of which ? [-1.1, 1.05] : [-0.8, -0.55, 0.6, 0.85]) for (let i = 0; i < 6; i++) plain.fruit(V(x + (i % 2 ? 0.022 : -0.022), high - 0.12 - i * 0.055, -deep), V(0.03, 0.028, 0.03), () => hex('#e9dfcf'), undefined, 7, 5);
  // Shelf and sacks behind the seller.
  timber.block(V(2.4, 0.03, 0.32), place(0, 0.82, deep - 0.16), shade(PLANK, 0.85));
  for (let i = 0; i < 4; i++) {
    const [x, z, size] = [-0.92 + i * 0.6 + r(-0.07, 0.07), deep - 0.16, r(0.8, 1.15)];
    const stock = (i * 2 + which) % 3;
    if (stock === 0) {
      // A glazed jar of mắm, its mouth tied up in red cloth.
      plain.tube([0, 0.1, 0.45, 0.8, 1].map((t) => V(x, 0.835 + 0.25 * size * t, z)), (t) => [0.07, 0.1, 0.125, 0.085, 0.06][Math.round(t * 4)] * size, (t) => shade(hex('#6e3a1c'), 0.7 + 0.55 * t), 12);
      plain.fruit(V(x, 0.835 + 0.25 * size, z), V(0.075, 0.03, 0.075).multiplyScalar(size), () => hex('#a8322a'), undefined, 10, 5);
    } else if (stock === 1) {
      // A slumped sack with a tied neck.
      plain.fruit(V(x, 0.94, z), V(0.16, 0.13, 0.13).multiplyScalar(size), (_, v) => shade(hex('#cbb485'), 0.72 + 0.4 * v), undefined, 11, 7);
      plain.tube([V(x, 1.02, z), V(x + 0.01, 1.06, z), V(x + 0.03, 1.12, z)], (t) => 0.035 + 0.03 * t * t, () => hex('#b79f70'), 8);
    } else {
      basket(plain, V(x, 0.835, z), 0.15 * size, 0.13);
      for (let k = 0; k < 6; k++) plain.fruit(V(x + Math.cos(k * 1.05) * 0.08, 0.965 + (k % 2) * 0.03, z + Math.sin(k * 1.05) * 0.08), V(0.045, 0.04, 0.045), () => hex(which ? '#d8a23a' : '#8a9a3c'), undefined, 8, 5);
    }
  }
  plain.tube([V(1.1, 1.72, -deep), V(1.1, 1.52, -deep)], () => 0.004, () => BAMBOO, 4);
  return parts;
}

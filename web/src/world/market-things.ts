import { Vector3 } from 'three';
import { random } from '../gfx/shapes';
import { place, V } from './builder';
import { bamboo, basket, blank, cabbage, gable, hex, type Parts, pineapple, ROPE, shade } from './craft';

const ring = (at: Vector3, r: number, n: number, axis: 'x' | 'y' | 'z'): Vector3[] => Array.from({ length: n + 1 }, (_, i) => {
  const [a, b] = [Math.cos((i / n) * Math.PI * 2) * r, Math.sin((i / n) * Math.PI * 2) * r];
  return at.clone().add(axis === 'z' ? V(a, b, 0) : axis === 'y' ? V(a, 0, b) : V(0, a, b));
});
const PAINT = hex('#2c5a50');
const STEEL = hex('#a9adb0');

/** A delivery bicycle on its stand, khóm and papayas in a flat crate behind and a basket in front. It faces +x. */
export function bicycle(light: boolean): Parts {
  const parts = blank();
  const { plain, timber } = parts;
  const around = light ? 22 : 34;
  const [back, front, R] = [V(-0.5, 0.33, 0), V(0.54, 0.33, 0), 0.325];
  for (const hub of [back, front]) {
    plain.tube(ring(hub, R, around, 'z'), () => 0.021, () => hex('#232323'), 7).tube(ring(hub, R - 0.028, around, 'z'), () => 0.011, () => STEEL, 5);
    plain.tube([hub.clone().setZ(-0.05), hub.clone().setZ(0.05)], () => 0.022, () => STEEL, 8);
    for (let i = 0; i < 16; i++) { const a = (i / 16) * 6.2832; plain.tube([hub.clone().setZ(i % 2 ? 0.03 : -0.03), hub.clone().add(V(Math.cos(a) * (R - 0.03), Math.sin(a) * (R - 0.03), 0))], () => 0.0028, () => STEEL, 3); }
    // Mudguard over the upper half.
    plain.tube(Array.from({ length: 11 }, (_, i) => { const a = 0.15 + (i / 10) * 2.7 - (hub === back ? -0.15 : 0.1); return hub.clone().add(V(Math.cos(a) * (R + 0.035), Math.sin(a) * (R + 0.035), 0)); }), () => 0.016, () => PAINT, 6);
  }
  const [crank, seat, head, fork] = [V(-0.06, 0.3, 0), V(-0.2, 0.78, 0), V(0.34, 0.86, 0), V(0.38, 0.72, 0)];
  const pipe = (a: Vector3, b: Vector3, thick = 0.017, color = PAINT) => plain.tube([a, b], () => thick, () => color, 8);
  pipe(crank, seat); pipe(crank, fork); pipe(seat.clone().lerp(crank, 0.12), head.clone().add(V(0, -0.05, 0)));
  for (const s of [-0.045, 0.045]) {
    pipe(back.clone().setZ(s), crank.clone().setZ(s * 0.5), 0.011); pipe(back.clone().setZ(s), seat.clone().add(V(0.02, -0.06, s * 0.4)), 0.011);
    plain.tube([fork.clone().setZ(s * 0.5), V(0.43, 0.56, s), front.clone().setZ(s)], () => 0.012, () => PAINT, 7);
  }
  pipe(fork, head.clone().add(V(-0.02, 0.12, 0)), 0.018, STEEL);
  // Handlebar, grips, bell; saddle; chain wheel and pedals.
  plain.tube([V(0.2, 1.0, -0.3), V(0.33, 1.01, -0.2), V(0.33, 0.98, 0), V(0.33, 1.01, 0.2), V(0.2, 1.0, 0.3)], () => 0.011, () => STEEL, 7);
  for (const s of [-1, 1]) plain.tube([V(0.15, 0.995, s * 0.315), V(0.25, 1.005, s * 0.27)], () => 0.018, () => hex('#2a2422'), 7);
  plain.fruit(V(0.3, 1.035, 0.14), V(0.026, 0.02, 0.026), () => STEEL, undefined, 10, 6);
  pipe(seat, V(-0.225, 0.9, 0), 0.012, STEEL);
  plain.fruit(V(-0.24, 0.925, 0), V(0.14, 0.035, 0.085), () => hex('#3a2a22'), (u) => 0.75 + 0.25 * Math.cos(u * 6.2832 + Math.PI), 14, 7);
  plain.tube(ring(crank.clone().setZ(0.055), 0.085, 16, 'z'), () => 0.008, () => STEEL, 5);
  for (const s of [-1, 1]) { plain.tube([crank.clone().setZ(s * 0.06), crank.clone().add(V(s * 0.1, -s * 0.11, s * 0.085))], () => 0.009, () => STEEL, 5); plain.block(V(0.09, 0.022, 0.07), place(crank.x + s * 0.1, crank.y - s * 0.11, s * 0.13), hex('#2a2422')); }
  for (const s of [-1, 1]) plain.tube([back.clone().setZ(s * 0.06), V(-0.42, 0.01, s * 0.15)], () => 0.011, () => STEEL, 6);
  // The load behind: a slatted crate across the carrier, tied down.
  const y = 0.74;
  for (const s of [-1, 1]) pipe(back.clone().setZ(s * 0.06), V(-0.55, y, s * 0.08), 0.009, STEEL);
  for (let i = 0; i < 5; i++) timber.block(V(0.088, 0.016, 0.74), place(-0.72 + i * 0.1, y + 0.01, 0), shade(hex('#a9763f'), 0.8 + 0.1 * (i % 3)));
  for (let k = 0; k < 2; k++) { for (const s of [-1, 1]) timber.block(V(0.5, 0.07, 0.014), place(-0.52, y + 0.06 + k * 0.085, s * 0.37), shade(hex('#b58348'), 0.95 - k * 0.1)); for (const s of [-1, 1]) timber.block(V(0.014, 0.07, 0.74), place(-0.52 + s * 0.25, y + 0.06 + k * 0.085, 0), shade(hex('#b58348'), 0.88)); }
  for (let i = 0; i < 6; i++) { const at = V(-0.64 + (i % 2) * 0.24, y + 0.06, -0.24 + Math.floor(i / 2) * 0.24); if (i % 3) plain.fruit(at.add(V(0, 0.07, 0)), V(0.085, 0.085, 0.12), (_, v) => hex('#e0902c').lerp(hex('#7f9a3a'), v < 0.25 ? 0.6 : 0), undefined, light ? 10 : 16, 8); else pineapple(plain, at, 0.17, 0.2, i, light ? 5 : 8); }
  plain.tube([V(-0.52, y, -0.385), V(-0.52, y + 0.3, -0.1), V(-0.52, y + 0.3, 0.1), V(-0.52, y, 0.385)], () => 0.008, () => ROPE, 5);
  basket(plain, V(0.56, 0.72, 0), 0.15, 0.2);
  // Khóm heaped on top, crowns up, and greens in the front basket.
  for (let i = 0; i < 5; i++) pineapple(plain, V(-0.6 + (i % 2) * 0.17, y + 0.17, -0.27 + i * 0.135), 0.19, 0.28, i * 1.7, light ? 6 : 9);
  for (let i = 0; i < 16; i++) plain.blade({ at: V(0.56, 0.86, 0), yaw: i * 2.4, pitch: 0.7 + 0.4 * Math.sin(i * 1.7), length: 0.24, width: 0.06, droop: 0.9, segments: 2, color: hex('#3c7a28'), tip: hex('#7fb350'), fold: 0.2 });
  return parts;
}

/** A stall under a striped tarpaulin: a low table with greens in flat baskets, and two plastic stools. */
export function tarpStall(light: boolean, which: number): Parts {
  const parts = blank();
  const { plain, timber } = parts;
  const r = random(83 + which);
  const [wide, deep, high] = [1.0, 0.72, 1.98];
  for (const x of [-wide, wide]) for (const z of [-deep, deep]) bamboo(parts, V(x, -0.1, z), V(x * 1.02, high + (z > 0 ? 0.22 : 0), z), 0.04);
  for (const z of [-deep, deep]) bamboo(parts, V(-wide - 0.2, high + (z > 0 ? 0.2 : -0.02), z), V(wide + 0.2, high + (z > 0 ? 0.2 : -0.02), z), 0.032, 0.9);
  // Bạt sọc: blue, white and red plastic, sagging between the poles, its edge hanging over in front.
  const across = light ? 24 : 40;
  const stripe = ['#2c5fae', '#ece8dc', '#c2382f'];
  plain.sheet([0, 0.25, 0.5, 0.75, 1, 1.1].map((v, i) => Array.from({ length: across + 1 }, (_, j) => {
    const u = j / across;
    const sag = 0.1 * Math.sin(Math.PI * Math.min(v, 1)) * Math.sin(Math.PI * u) + 0.014 * Math.sin(u * 29 + v * 5);
    return V(-1.18 + u * 2.36, high + 0.25 - 0.22 * Math.min(v, 1) - sag - (i === 5 ? 0.15 + 0.02 * Math.sin(u * 23) : 0), deep + 0.16 - Math.min(v, 1) * (deep * 2 + 0.4) - (i === 5 ? 0.03 : 0));
  })), (i, j) => [j, i], (i, j) => shade(hex(stripe[Math.floor((j / (across + 1)) * 12) % 3]), (i === 5 ? 0.82 : 1) * (0.93 + 0.07 * Math.sin(j * 1.3 + i))));
  for (let i = 0; i < 6; i++) timber.block(V(1.78, 0.03, 0.145), place(0, 0.62, -0.38 + i * 0.152), shade(hex('#8a6440'), r(0.8, 1.1)));
  for (const x of [-0.8, 0.8]) for (const z of [-0.36, 0.36]) timber.block(V(0.07, 0.62, 0.07), place(x, 0.3, z), shade(hex('#7a5636'), 0.8));
  timber.block(V(1.7, 0.07, 0.03), place(0, 0.55, -0.41), shade(hex('#7a5636'), 0.9));
  [-0.58, 0, 0.58].forEach((x, i) => [-0.2, 0.2].forEach((z, j) => {
    basket(plain, V(x, 0.637, z), 0.2, 0.075);
    const [y, kind] = [0.69, (i * 2 + j + which) % 6];
    const spot = (k: number, n: number, d: number) => V(x + Math.cos((k / n) * 6.28) * d, y, z + Math.sin((k / n) * 6.28) * d);
    if (kind === 0) for (let k = 0; k < 4; k++) cabbage(plain, (k ? spot(k, 3, 0.095) : V(x, y + 0.07, z)).add(V(0, 0.04, 0)), 0.075, r);
    else if (kind === 1) for (let k = 0; k < 14; k++) plain.fruit((k < 9 ? spot(k, 9, 0.12) : spot(k, 5, 0.055)).add(V(0, k < 9 ? 0.03 : 0.07, 0)), V(0.042, 0.038, 0.042), () => hex(k % 4 ? '#cf3a25' : '#dd6a2c'), undefined, light ? 9 : 14, light ? 6 : 9);
    else if (kind === 2) for (let k = 0; k < 9; k++) plain.fruit(V(x - 0.11 + (k % 5) * 0.055, y + 0.03 + (k > 4 ? 0.045 : 0), z), V(0.027, 0.027, 0.13), () => hex(k % 3 ? '#4f8a34' : '#6fa544'), undefined, light ? 7 : 12, 6);
    else if (kind === 3) for (let k = 0; k < 26; k++) plain.blade({ at: V(x + r(-0.09, 0.09), y + 0.02, z + r(-0.09, 0.09)), yaw: r(0, 6.3), pitch: r(0.3, 1.1), length: r(0.14, 0.22), width: r(0.04, 0.07), droop: 1, segments: 2, color: hex('#3c7a28'), tip: hex('#79b04a'), fold: 0.2 });
    else if (kind === 4) for (let k = 0; k < 8; k++) plain.fruit((k ? spot(k, 7, 0.11) : V(x, y + 0.03, z)).add(V(0, 0.035, 0)), V(0.055, 0.048, 0.055), () => hex(k % 3 ? '#b4c95a' : '#e0b53a'), undefined, light ? 9 : 14, light ? 6 : 9);
    else for (let k = 0; k < 30; k++) { const at = V(x + r(-0.12, 0.12), y + r(0.02, 0.07), z + r(-0.12, 0.12)); plain.tube([at, at.clone().add(V(r(-0.05, 0.05), 0.008, r(-0.05, 0.05)))], (t) => 0.011 * (1 - 0.8 * t), () => hex('#d02c1e'), 4); }
  }));
  for (const [x, z, color] of [[-0.35, -0.95, '#b5281f'], [1.35, 0.2, '#2c5fae']] as const) {
    plain.block(V(0.27, 0.025, 0.27), place(x, 0.3, z, 0.2), hex(color));
    for (const a of [-1, 1]) for (const b of [-1, 1]) plain.tube([V(x + a * 0.1, 0.295, z + b * 0.1), V(x + a * 0.13, 0, z + b * 0.13)], () => 0.017, () => shade(hex(color), 0.85), 5);
  }
  return parts;
}

/** Chuồng gà: split bamboo on short legs under a little nipa roof, a hatch and a ladder for the hens. It looks to -z. */
export function coop(light: boolean): Parts {
  const parts = blank();
  const { timber } = parts;
  const r = random(29);
  const [wide, deep, floor, eave] = [0.72, 0.5, 0.42, 1.15];
  for (const x of [-wide, wide]) for (const z of [-deep, deep]) bamboo(parts, V(x, -0.1, z), V(x, eave + 0.03, z), 0.035);
  for (const y of [floor, eave]) { for (const z of [-deep, deep]) bamboo(parts, V(-wide - 0.06, y, z), V(wide + 0.06, y, z), 0.026, 0.9); for (const x of [-wide, wide]) bamboo(parts, V(x, y, -deep - 0.06), V(x, y, deep + 0.06), 0.026, 0.9); }
  for (let i = 0; i < 12; i++) timber.block(V(0.115, 0.018, deep * 2), place(-0.66 + i * 0.12, floor + 0.03, 0), shade(hex('#a8895a'), r(0.7, 1)));
  const slat = (from: Vector3, along: Vector3, n: number, skip: (i: number) => boolean) => { for (let i = 0; i < n; i++) { if (skip(i)) continue; const at = from.clone().addScaledVector(along, (i + 0.5) / n); timber.block(V(Math.abs(along.x) ? 0.042 : 0.014, eave - floor, Math.abs(along.x) ? 0.014 : 0.042), place(at.x, (eave + floor) / 2, at.z), shade(hex('#c2a266'), r(0.72, 1.06))); } };
  slat(V(-wide, 0, -deep), V(wide * 2, 0, 0), 24, (i) => i > 9 && i < 15);
  slat(V(-wide, 0, deep), V(wide * 2, 0, 0), 24, () => false);
  for (const x of [-wide, wide]) slat(V(x, 0, -deep), V(0, 0, deep * 2), 16, () => false);
  for (const z of [-deep - 0.012, deep + 0.012]) bamboo(parts, V(-wide, (floor + eave) / 2, z), V(z < 0 ? -0.14 : wide, (floor + eave) / 2, z), 0.016, 0.8);
  bamboo(parts, V(0.2, (floor + eave) / 2, -deep - 0.012), V(wide, (floor + eave) / 2, -deep - 0.012), 0.016, 0.8);
  for (const s of [-1, 1]) timber.block(V(0.035, 0.8, 0.02), place(0.03 + s * 0.15, 0.24, -deep - 0.28).multiply(place(0, 0, 0)), shade(hex('#8a6a42'), 0.9));
  for (let i = 0; i < 5; i++) timber.block(V(0.34, 0.022, 0.03), place(0.03, 0.05 + i * 0.1, -deep - 0.29), shade(hex('#a8895a'), r(0.8, 1)));
  gable(parts, V(0, eave - 0.02, 0), wide * 2 + 0.5, deep * 2 + 0.55, 0.45, r, light ? 3 : 4);
  return parts;
}

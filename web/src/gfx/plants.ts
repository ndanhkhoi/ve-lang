import { BufferGeometry, Color, Vector3 } from 'three';
import { type CropId, CROPS, type PestId } from '../rules/goods';
import { random, Shape } from './shapes';

const hex = (value: string) => new Color(value);
const mix = (a: Color, b: Color, t: number) => a.clone().lerp(b, t);
const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
const TAU = Math.PI * 2;

/** One feather-shaped palm leaf: a stem with thin leaflets hanging from both sides. */
function frond(shape: Shape, o: {
  at: Vector3; yaw: number; pitch: number; length: number; droop: number; pairs: number; leaflet: number; width: number;
  hang: number; color: Color; tip: Color; r: ReturnType<typeof random>;
}) {
  const { r } = o;
  const spine = shape.blade({
    at: o.at, yaw: o.yaw, pitch: o.pitch, length: o.length, width: 0.07, droop: o.droop, segments: 9,
    color: hex('#8a8a45'), tip: o.color, fold: 0.6, profile: (t) => 1.1 - t * 0.8,
  });
  for (let i = 0; i < o.pairs; i++) {
    const t = 0.14 + (0.86 * i) / (o.pairs - 1);
    const f = Math.min(t * 9, 8.999);
    const a = spine[Math.floor(f)];
    const b = spine[Math.floor(f) + 1];
    const at = a.at.clone().lerp(b.at, f % 1);
    const size = o.leaflet * Math.sin(Math.PI * Math.min(0.2 + t * 0.78, 1)) ** 0.7;
    for (const side of [-1, 1]) {
      const color = mix(o.color, o.tip, r(0, 0.7));
      shape.blade({
        at, yaw: o.yaw + side * (1.15 - t * 0.75) + r(-0.06, 0.06), pitch: a.pitch * 0.5 - o.hang * 0.35 + r(-0.1, 0.1),
        length: size * r(0.9, 1.05), width: o.width, droop: o.hang + r(0, 0.25), segments: 2, color, tip: mix(color, o.tip, 0.5),
        profile: (k) => (k === 0 ? 0.6 : 1 - k * 0.92), roll: side * 0.5,
      });
    }
  }
}

/** Coconut palm. The trunk is returned apart, because it wears bark. */
export function coconutPalm(seed: number, far = false, light = false): { trunk: BufferGeometry; crown: BufferGeometry } {
  const r = random(seed);
  const height = r(5.2, 7.2);
  const lean = r(0.3, 1.1);
  const way = r(0, TAU);
  const path = Array.from({ length: far ? 4 : 9 }, (_, i, all = far ? 3 : 8) => {
    const t = i / all;
    return V(Math.sin(way) * lean * t ** 1.8, -0.3 + (height + 0.3) * t, Math.cos(way) * lean * t ** 1.8);
  });
  const trunk = new Shape().tube(path, (t) => 0.1 + 0.05 * (1 - t) + 0.12 * Math.max(0, 1 - t * 9), () => hex('#ffffff'), far ? 5 : 10, 5).build();
  const crown = new Shape();
  const top = path[path.length - 1];
  const count = far ? 13 : light ? 17 : 20;
  for (let i = 0; i < count; i++) {
    const age = i / count;
    frond(crown, {
      at: top.clone(), yaw: i * 2.4 + r(-0.2, 0.2), pitch: 1.25 - age * 1.45, length: r(2.5, 3.1), droop: 0.9 + age * 0.5,
      pairs: far ? 9 : light ? 15 : 27, leaflet: 0.72, width: far ? 0.16 : light ? 0.095 : 0.055, hang: 0.55 + age * 0.5,
      color: mix(hex('#3f6b22'), hex('#5b7a2a'), r()), tip: age > 0.85 ? hex('#a08a4a') : hex('#8aa243'), r,
    });
  }
  for (let i = 0; i < (far ? 0 : light ? 5 : 9); i++) {
    const a = i * 2.2;
    crown.fruit(top.clone().add(V(Math.sin(a) * 0.24, -0.16 - r(0, 0.22), Math.cos(a) * 0.24)), V(0.11, 0.14, 0.11),
      () => mix(hex('#6f8a2e'), hex('#9a8a3a'), (i % 3) / 3), undefined, 8, 6);
  }
  return { trunk, crown: crown.build() };
}

/** Dừa nước: palm leaves standing straight out of the bank, without a trunk. */
export function nipaPalm(seed: number, far = false, light = false): BufferGeometry {
  const r = random(seed);
  const shape = new Shape();
  for (let i = 0; i < (far ? 6 : 9); i++) {
    frond(shape, {
      at: V(r(-0.25, 0.25), -0.5, r(-0.25, 0.25)), yaw: i * 2.4 + r(-0.3, 0.3), pitch: r(1.1, 1.42), length: r(3, 4.3), droop: r(0.35, 0.8),
      pairs: far ? 9 : light ? 14 : 24, leaflet: 0.85, width: far ? 0.2 : light ? 0.14 : 0.085, hang: 0.35,
      color: mix(hex('#35601f'), hex('#4c7426'), r()), tip: hex('#85983c'), r,
    });
  }
  return shape.build();
}

/** Bụi chuối: three stems of different age. Every leaf is a bent strip that shows the designer's picture of one torn leaf. */
export function bananaPlant(seed: number): { trunk: BufferGeometry; crown: BufferGeometry } {
  const r = random(seed);
  const trunk = new Shape();
  const crown = new Shape();
  for (const [x, z, size] of [[0, 0, 1], [0.55, 0.25, 0.72], [-0.3, 0.5, 0.5]]) {
    const height = 2.1 * size;
    trunk.tube([V(x, -0.2, z), V(x + 0.01, height * 0.25, z), V(x + 0.03, height * 0.6, z), V(x + 0.06, height + 0.1, z)], (t) => (0.14 - 0.085 * t) * size + 0.012,
      (t) => mix(hex('#77693c'), hex('#9fb35a'), Math.min(1, t * 1.3)), 10);
    for (let i = 0; i < 9; i++) {
      const old = i > 6;
      const tone = new Color().setScalar(r(0.78, 1));
      crown.blade({
        at: V(x + 0.06, height - 0.02 - i * 0.02, z), yaw: i * 2.4 + r(-0.2, 0.2), pitch: old ? r(0, 0.3) : r(1.15, 1.45) - i * 0.1, length: r(1.8, 2.3) * size, width: 0.6 * size,
        droop: old ? 1.5 : r(1, 1.7), segments: 9, fold: 0.24, roll: r(-0.3, 0.3), color: old ? new Color(0.95, 0.78, 0.5) : tone, tip: old ? new Color(0.9, 0.66, 0.4) : tone, profile: () => 1,
      });
    }
  }
  return { trunk: trunk.build(), crown: crown.build() };
}

/** Cards of foliage around `center`, lit as one round mass. */
function foliage(shape: Shape, normals: Vector3[], center: Vector3, size: Vector3, cards: number, r: ReturnType<typeof random>) {
  for (let i = 0; i < cards; i++) {
    const out = V(r(-1, 1), r(-0.8, 1), r(-1, 1)).normalize();
    const at = center.clone().add(out.clone().multiply(size).multiplyScalar(r(0.5, 1.2)));
    const a = V(r(-1, 1), r(-1, 1), r(-1, 1)).cross(out).normalize().multiplyScalar(size.x * r(0.42, 0.7));
    const b = a.clone().cross(out).normalize().multiplyScalar(a.length());
    const shade = new Color().setScalar((0.34 + 0.6 * (out.y * 0.5 + 0.5)) * r(0.82, 1.1));
    shape.quad([at.clone().sub(a).sub(b), at.clone().add(a).sub(b), at.clone().add(a).add(b), at.clone().sub(a).add(b)], [[0, 0], [1, 0], [1, 1], [0, 1]], shade);
    for (let k = 0; k < 4; k++) normals.push(out.clone().setY(out.y + 0.35).normalize());
  }
}

/** A round leafy fruit tree, like a mango. */
export function fruitTree(seed: number): { trunk: BufferGeometry; crown: BufferGeometry } {
  const r = random(seed);
  const trunk = new Shape();
  const crown = new Shape();
  const normals: Vector3[] = [];
  const wood = () => hex('#7d7264');
  trunk.tube([V(0, -0.3, 0), V(0.05, 1, 0.03), V(0, 2, 0.1)], (t) => 0.2 - 0.06 * t, wood, 7, 2);
  for (let i = 0; i < 15; i++) {
    const a = i * 2.4;
    const d = i === 0 ? 0 : r(0.6, 2);
    const center = V(Math.sin(a) * d, r(2.1, 5) - d * 0.45, Math.cos(a) * d);
    trunk.tube([V(0, 1.9, 0.1), center], (t) => 0.09 - 0.06 * t, wood, 4);
    foliage(crown, normals, center, V(1, 0.7, 1).multiplyScalar(r(0.6, 1.05)), 12, r);
  }
  return { trunk: trunk.build(), crown: crown.build(normals) };
}

/** Tràm: a slender paperbark that leans and bends, flared at the foot, with loose layers of bark and a high, airy crown. Its water line is at y = 0. */
export function paperbark(seed: number, light: boolean): { trunk: BufferGeometry; crown: BufferGeometry } {
  const r = random(seed);
  const trunk = new Shape();
  const crown = new Shape();
  const normals: Vector3[] = [];
  const tall = r(6.2, 7.6);
  const [bendX, bendZ, phase] = [r(-0.5, 0.5), r(-0.5, 0.5), r(0, TAU)];
  /** The middle of the trunk at a height. */
  const at = (y: number) => { const t = Math.max(y, 0) / tall; return V(bendX * t * t + 0.09 * Math.sin(t * 7 + phase) * t, y, bendZ * t * t + 0.09 * Math.cos(t * 6 + phase) * t); };
  const thick = (y: number) => 0.155 - 0.095 * Math.max(y, 0) / tall + 0.17 * Math.exp(-Math.max(y + 0.25, 0) * 2.6);
  const bark = (shade: number) => hex('#e9e0cc').multiplyScalar(shade);
  const sides = light ? 12 : 16;
  const heights = [-0.9, -0.4, -0.1, 0.12, 0.35, 0.7, 1.2, 1.9, 2.7, 3.6, 4.6, 5.6, tall];
  // Ridges run up from the roots and lose themselves in the trunk.
  trunk.sheet(heights.map((y) => Array.from({ length: sides + 1 }, (_, j) => {
    const a = (j / sides) * TAU;
    const ridge = 1 + 0.17 * Math.exp(-Math.max(y + 0.2, 0) * 1.6) * Math.cos(a * 4 + phase) + 0.06 * Math.sin(a * 3 + y * 2.3 + phase);
    return at(y).add(V(Math.cos(a) * thick(y) * ridge, 0, Math.sin(a) * thick(y) * ridge));
  })), (i, j) => [heights[i] * 0.35, (j / sides) * 1.6], (i, j) => bark(0.86 + 0.16 * Math.sin((j / sides) * TAU * 2 + i * 1.3 + phase)));
  // Papery sheets that have come loose, curling away from the wood.
  for (let k = 0; k < (light ? 10 : 34); k++) {
    const [y, a, long, wide, curl, drift] = [r(0.5, tall * 0.75), r(0, TAU), r(0.35, 1.1), r(0.1, 0.26), r(0.01, 0.06), r(-0.25, 0.25)];
    trunk.sheet([0, 0.25, 0.5, 0.75, 1].map((v, i) => [1, 0, -1].map((u) => {
      const half = wide * [0.25, 0.9, 1, 0.7, 0.12][i];
      const out = thick(y + long * (1 - v)) * 1.03 + 0.006 + curl * v * v * v + 0.008 * u * u;
      const turn = a + drift * v + u * half;
      return at(y + long * (1 - v)).add(V(Math.cos(turn) * out, 0, Math.sin(turn) * out));
    })), (i, j) => [i * 0.08, j * 0.06], (i) => bark([0.8, 0.98, 1.04, 1.0, 0.8][i]));
  }
  for (let i = 0; i < 9; i++) {
    const from = at(r(0.52, 0.95) * tall);
    const a = i * 2.4 + phase;
    const reach = r(0.5, 1.35);
    const tip = from.clone().add(V(Math.cos(a) * reach, r(0.5, 1.2), Math.sin(a) * reach));
    trunk.tube([from, from.clone().lerp(tip, 0.5).add(V(0, -0.08, 0)), tip], (t) => 0.045 - 0.03 * t, () => bark(0.8), 5);
    foliage(crown, normals, tip, V(1, 0.75, 1).multiplyScalar(r(0.5, 0.82)), light ? 7 : 11, r);
  }
  foliage(crown, normals, at(tall), V(0.7, 0.8, 0.7), light ? 8 : 12, r);
  return { trunk: trunk.build(), crown: crown.build(normals) };
}

/** Undergrowth that closes the view between the trunks. */
export function bush(seed: number): { leaves: BufferGeometry; flowers: BufferGeometry } {
  const r = random(seed);
  const shape = new Shape();
  const normals: Vector3[] = [];
  const lobes = Array.from({ length: 7 }, () => {
    const at = V(r(-1.2, 1.2), r(0.1, 1.1), r(-0.95, 0.95));
    const size = V(1, 0.8, 1).multiplyScalar(r(0.5, 0.95));
    foliage(shape, normals, at, size, 8, r);
    return { at, size };
  });
  // Bông bụp: red cups with a yellow tongue, sitting on the outer leaves. For a hedge, where the whole bush is half this size.
  const flowers = new Shape();
  for (const { at, size } of lobes) {
    for (let i = 0; i < 2; i++) {
      const a = r(0, TAU);
      const out = V(Math.sin(a), r(0.1, 0.9), Math.cos(a)).normalize();
      const on = at.clone().add(out.multiply(size).multiplyScalar(0.96));
      for (let k = 0; k < 5; k++) flowers.blade({ at: on, yaw: a + k * (TAU / 5), pitch: 0.5 + 0.3 * Math.sin(k), length: 0.19, width: 0.17, droop: 0.9, segments: 3, color: hex('#8a1020'), tip: hex('#e8383f'), profile: (t) => 0.22 + Math.sin(t * 2.5) * 0.8 });
      flowers.blade({ at: on, yaw: a, pitch: 0.9, length: 0.2, width: 0.026, segments: 1, color: hex('#e9c04a') });
    }
  }
  return { leaves: shape.build(normals), flowers: flowers.build() };
}

/** Lục bình: a raft of glossy round leaves on swollen stems, with spikes of lavender flowers, after the designer's picture. */
export function hyacinth(light: boolean): BufferGeometry {
  const r = random(97);
  const shape = new Shape();
  const leaves = light ? 15 : 28;
  for (let i = 0; i < leaves; i++) {
    const a = i * 2.4;
    const out = 0.47 * Math.sqrt((i + 0.5) / leaves);
    const root = V(Math.cos(a) * out, -0.02, Math.sin(a) * out);
    const lean = 0.25 + out * 1.1;
    const tip = root.clone().add(V(Math.cos(a) * lean * 0.14, r(0.1, 0.19), Math.sin(a) * lean * 0.14));
    const fresh = mix(hex('#5f9a32'), hex('#3c7a2b'), r());
    shape.tube([root, root.clone().lerp(tip, 0.45), tip], (t) => (t < 0.3 ? 0.02 : t < 0.8 ? 0.026 : 0.007), (t) => mix(hex('#86b04a'), fresh, t), light ? 4 : 5);
    shape.blade({ at: tip, yaw: Math.PI / 2 - a + r(-0.5, 0.5), pitch: r(0.15, 0.95), length: r(0.13, 0.19), width: r(0.14, 0.19), droop: r(0.3, 0.9), segments: light ? 3 : 4, color: fresh, tip: mix(fresh, hex('#8fc455'), 0.45), fold: 0.16, profile: (t) => Math.sin(Math.PI * (0.12 + 0.86 * t)) ** 0.55 });
  }
  // The older leaves lie flat on the water and close the raft.
  const flat = light ? 15 : 30;
  for (let i = 0; i < flat; i++) {
    const a = i * 2.4 + 0.9;
    const out = 0.52 * Math.sqrt((i + 0.3) / flat);
    const old = mix(hex('#2f5f22'), hex('#557f2c'), r());
    shape.blade({ at: V(Math.cos(a) * out * 0.8, 0.012 + r(0, 0.03), Math.sin(a) * out * 0.8), yaw: Math.PI / 2 - a + r(-0.7, 0.7), pitch: r(0.02, 0.22), length: r(0.16, 0.22), width: r(0.16, 0.21), droop: 0.12, segments: 3, color: old, tip: mix(old, hex('#7da244'), 0.4), fold: 0.1, profile: (t) => Math.sin(Math.PI * (0.12 + 0.86 * t)) ** 0.5 });
  }
  for (const [x, z] of [[-0.2, 0.08], [0.16, -0.12], [0.1, 0.24]]) {
    const high = r(0.26, 0.34);
    shape.tube([V(x, 0, z), V(x + 0.01, high, z)], () => 0.008, () => hex('#6f9a3c'), 4);
    const florets = light ? 6 : 10;
    for (let k = 0; k < florets; k++) {
      const a = k * 2.4;
      const up = k / florets;
      const at = V(x + Math.cos(a) * 0.022, high - 0.1 + up * 0.15, z + Math.sin(a) * 0.022);
      for (let p = 0; p < (light ? 4 : 6); p++) {
        const spin = (p / (light ? 4 : 6)) * TAU;
        shape.blade({ at, yaw: Math.PI / 2 - a + Math.cos(spin) * 0.75, pitch: 0.35 + Math.sin(spin) * 0.75, length: 0.062 * (1 - up * 0.3), width: 0.034, segments: 1, color: hex('#7a5cc0'), tip: mix(hex('#c5b2f0'), hex('#a98fe6'), r()), profile: (t) => (t < 0.5 ? 0.55 : 1) });
      }
    }
  }
  return shape.build();
}

/** Xuyến chi: the white daisies with a yellow eye that come up wherever nobody hoes. */
export function daisies(seed: number): BufferGeometry {
  const r = random(seed);
  const shape = new Shape();
  for (let i = 0; i < 7; i++) {
    const foot = V(r(-0.2, 0.2), -0.02, r(-0.2, 0.2));
    const head = foot.clone().add(V(r(-0.07, 0.07), r(0.16, 0.34), r(-0.07, 0.07)));
    shape.tube([foot, head], () => 0.005, () => hex('#4d7030'), 3);
    for (let k = 0; k < 4; k++) shape.blade({ at: foot.clone().lerp(head, 0.15 + k * 0.16), yaw: k * 2.4 + i, pitch: 0.35, length: 0.1, width: 0.045, droop: 0.5, segments: 1, color: hex('#35601f'), tip: hex('#5f8c34') });
    for (let k = 0; k < 5; k++) shape.blade({ at: head, yaw: (k * TAU) / 5 + i, pitch: 0.3, length: 0.045, width: 0.034, segments: 1, color: hex('#e9e6d8'), tip: hex('#fbfaf2'), profile: () => 1 });
    for (let k = 0; k < 3; k++) shape.blade({ at: head.clone().add(V(0, 0.008, 0)), yaw: k * 2.1, pitch: 0.5, length: 0.018, width: 0.02, segments: 1, color: hex('#dca21e'), profile: () => 1 });
  }
  return shape.build();
}

/** `plain`: three broad blades instead of seven fine ones, for a distance. */
export function grassTuft(seed: number, height: number, plain = false): BufferGeometry {
  const r = random(seed);
  const shape = new Shape();
  for (let i = 0; i < (plain ? 3 : 7); i++) {
    shape.blade({
      at: V(r(-0.14, 0.14), -0.02, r(-0.13, 0.13)), yaw: r(0, TAU), pitch: r(0.95, 1.5), length: height * r(0.55, 1.1), width: plain ? 0.042 : 0.017, droop: r(0.3, 1.2),
      segments: plain ? 1 : 2, color: hex('#31501f'), tip: mix(hex('#6b9a3c'), hex('#96a950'), r()),
    });
  }
  return shape.build();
}

function rice(growth: number): BufferGeometry {
  const r = random(11);
  const shape = new Shape();
  const ripe = growth >= 1;
  const size = 0.22 + 0.62 * growth;
  for (let i = 0; i < 25; i++) {
    const at = V(((i % 5) - 2) * 0.28 + r(-0.04, 0.04), 0, (Math.floor(i / 5) - 2) * 0.28 + r(-0.04, 0.04));
    for (let j = 0; j < (growth === 0 ? 5 : 12); j++) {
      const green = mix(hex('#5a8a26'), hex('#86ad3c'), r());
      shape.blade({
        at: at.clone().add(V(r(-0.025, 0.025), 0, r(-0.025, 0.025))), yaw: r(0, TAU), pitch: r(1.2, 1.52), length: size * r(0.75, 1.1), width: 0.016,
        droop: r(0.3, 1.1), segments: 4, color: ripe ? mix(hex('#8b8f3a'), hex('#a99a45'), r()) : green,
        tip: ripe ? hex('#d3b25c') : mix(green, hex('#b6cf62'), 0.5),
      });
    }
    for (let j = 0; ripe && j < 6; j++) {
      const yaw = r(0, TAU);
      const stem = shape.blade({
        at, yaw, pitch: 1.5, length: size * 1.12, width: 0.008, droop: 2.3, segments: 8, color: hex('#a59a48'), tip: hex('#d9b44e'), profile: () => 1,
      });
      for (let k = 5; k < stem.length; k++) {
        for (const side of [-1, 0, 1]) {
          shape.blade({
            at: stem[k].at, yaw: yaw + side * 0.9, pitch: stem[k].pitch - 0.2, length: 0.055, width: 0.022, segments: 2,
            color: hex('#c99b35'), tip: hex('#ecc866'), fold: 0.8, profile: (t) => 1.15 - Math.abs(t - 0.4) * 1.3,
          });
        }
      }
    }
  }
  return shape.build();
}

type Vine = { seed: number; green: [string, string]; leaf: number; fruit: (shape: Shape, size: number) => void; flowers?: string };

/** Creepers with lobed leaves: watermelon, cucumber, pumpkin. */
function vineCrop(growth: number, o: Vine): BufferGeometry {
  const r = random(o.seed);
  const shape = new Shape();
  const reach = 0.2 + 0.5 * growth;
  for (let i = 0; i < 6; i++) {
    const yaw = (i / 6) * TAU + 0.3;
    const vine = Array.from({ length: 7 }, (_, k) => {
      const d = (k / 6) * reach;
      return V(Math.sin(yaw + d * 0.9) * d, 0.025 + 0.02 * Math.sin(k * 2), Math.cos(yaw + d * 0.9) * d);
    });
    shape.tube(vine, () => 0.007, () => hex('#7c9a4a'), 4);
    for (let k = 1; k < 7; k++) {
      for (const side of growth < 0.4 ? [1] : [-1, 1]) {
        const turn = yaw + side * r(0.8, 1.6);
        const color = mix(hex(o.green[0]), hex(o.green[1]), r());
        const size = o.leaf * (0.5 + 0.5 * growth) * r(0.8, 1.15);
        // Lobed like a real melon leaf: a middle blade with two shorter ones beside it.
        for (const [spread, share] of [[0, 1], [-0.75, 0.72], [0.75, 0.72]]) {
          shape.blade({
            at: vine[k].clone().add(V(0, 0.05 + 0.07 * growth, 0)), yaw: turn + spread, pitch: 0.35, length: size * share, width: size * 0.62 * share,
            droop: 0.9, segments: 5, fold: 0.15, color, tip: mix(color, hex('#9db768'), 0.4),
            profile: (t) => Math.max(0.08, Math.sin(Math.PI * Math.min(t + 0.05, 1)) * (0.82 + 0.18 * Math.cos(t * 19))),
          });
        }
      }
    }
  }
  for (let i = 0; o.flowers && growth >= 0.3 && growth < 1 && i < 7; i++) {
    const yaw = i * 2.4;
    const at = V(Math.sin(yaw) * reach * 0.7, 0.15, Math.cos(yaw) * reach * 0.7);
    for (let k = 0; k < 5; k++) shape.blade({ at, yaw: k * 1.257, pitch: 0.5, length: 0.05, width: 0.04, droop: 0.6, segments: 2, color: hex(o.flowers), profile: (t) => 1 - Math.abs(t - 0.5) });
  }
  if (growth >= 0.6) o.fruit(shape, growth >= 1 ? 1 : 0.4);
  return shape.build();
}

const melon = (growth: number) => vineCrop(growth, {
  seed: 23, green: ['#456f2c', '#6b9142'], leaf: 0.27,
  fruit: (shape, size) => {
    const fruit = (at: Vector3, s: number) => shape.fruit(at, V(0.2, 0.155, 0.155).multiplyScalar(s), (u, v) => {
      const wave = Math.sin(u * TAU * 9 + 1.3 * Math.sin(v * 21 + u * 5));
      return mix(hex('#1e4a1f'), hex('#8fb062'), wave > 0.35 ? 0.85 : 0.08);
    }, undefined, 54, 18);
    fruit(V(0.16, 0.14 * size, 0.18), size);
    fruit(V(-0.24, 0.12 * size, -0.16), size * 0.85);
  },
});

const pumpkin = (growth: number) => vineCrop(growth, {
  seed: 29, green: ['#3c6a33', '#6d9450'], leaf: 0.34, flowers: '#f0a51e',
  fruit: (shape, size) => {
    for (const [x, z, s] of [[0.2, 0.16, 1], [-0.24, -0.14, 0.82]]) {
      const k = s * size;
      shape.fruit(V(x, 0.115 * k, z), V(0.2, 0.125, 0.2).multiplyScalar(k), (u, v) => mix(hex('#c9661d'), hex('#5f7a33'), Math.max(0, Math.sin(u * TAU * 10)) * 0.55 * (1 - v * 0.6)),
        (u) => 0.93 + 0.08 * Math.abs(Math.sin(u * TAU * 5)), 60, 16);
      shape.tube([V(x, 0.22 * k, z), V(x + 0.02, 0.3 * k, z)], () => 0.016 * k, () => hex('#7c8450'), 6);
    }
  },
});

const cucumber = (growth: number) => vineCrop(growth, {
  seed: 31, green: ['#4a7a33', '#7ba14f'], leaf: 0.2, flowers: '#f4d03a',
  fruit: (shape, size) => {
    for (let i = 0; i < 7; i++) {
      const yaw = i * 2.4;
      const at = V(Math.sin(yaw) * 0.4, 0.05, Math.cos(yaw) * 0.4);
      const way = V(Math.sin(yaw + 1.3), 0, Math.cos(yaw + 1.3)).multiplyScalar(0.085 * size);
      shape.tube([at.clone().sub(way), at.clone().addScaledVector(way, -0.5).setY(0.058), at.clone().addScaledVector(way, 0.5).setY(0.058), at.clone().add(way)],
        (t) => 0.026 * size * (0.45 + 0.75 * Math.sin(Math.PI * (0.12 + t * 0.76))), (t) => mix(hex('#3f7a2c'), hex('#a5c06a'), Math.abs(t - 0.5)), 8);
    }
  },
});

/** Cải xanh: broad frilly leaves in a rosette. */
function greens(growth: number): BufferGeometry {
  const r = random(43);
  const shape = new Shape();
  for (let n = 0; n < 9; n++) {
    const [x, z] = [(n % 3 - 1) * 0.45, (Math.floor(n / 3) - 1) * 0.45];
    const leaves = 4 + Math.round(9 * growth);
    for (let i = 0; i < leaves; i++) {
      const color = mix(hex('#4f8a2b'), hex('#8cbc4a'), i / leaves);
      shape.blade({
        at: V(x, 0.01, z), yaw: i * 2.4 + n, pitch: 0.55 + 0.75 * (i / leaves), length: (0.09 + 0.24 * growth) * r(0.85, 1.1), width: 0.05 + 0.1 * growth, droop: 0.8, segments: 8, fold: 0.22,
        color: mix(color, hex('#d3e0a5'), 0.35), tip: color, profile: (t) => (t < 0.3 ? 0.2 : Math.sin(Math.PI * Math.min((t - 0.22) * 1.24, 1)) ** 0.6 * (0.86 + 0.16 * Math.cos(t * 44 + i))),
      });
    }
  }
  return shape.build();
}

/** Sả: tall tufts of long narrow leaves. */
function lemongrass(growth: number): BufferGeometry {
  const r = random(47);
  const shape = new Shape();
  for (const [x, z] of [[-0.36, -0.36], [0.36, -0.36], [0, 0], [-0.36, 0.36], [0.36, 0.36]]) {
    for (let i = 0; i < 10 + 30 * growth; i++) {
      shape.blade({
        at: V(x + r(-0.05, 0.05), 0, z + r(-0.05, 0.05)), yaw: r(0, TAU), pitch: r(1.15, 1.5), length: (0.18 + 0.72 * growth) * r(0.7, 1.1), width: 0.02, droop: r(0.5, 1.5), segments: 6, fold: 0.3,
        color: mix(hex('#c9cfa0'), hex('#8fa86a'), r()), tip: mix(hex('#6f9a5a'), hex('#a5bb7a'), r()),
      });
    }
  }
  return shape.build();
}

function pineapple(growth: number): BufferGeometry {
  const r = random(37);
  const shape = new Shape();
  for (const [x, z] of [[-0.33, -0.33], [0.33, -0.33], [-0.33, 0.33], [0.33, 0.33]]) {
    const size = 0.16 + 0.36 * growth;
    const leaves = 12 + Math.round(18 * growth);
    for (let i = 0; i < leaves; i++) {
      const age = i / leaves;
      const color = mix(hex('#55713f'), hex('#7d9161'), r());
      shape.blade({
        at: V(x, 0.01 + 0.07 * age * growth, z), yaw: i * 2.4 + r(-0.1, 0.1), pitch: 0.35 + age * 0.95, length: size * r(0.85, 1.1), width: 0.045, droop: r(0.25, 0.7),
        segments: 5, fold: 0.55, color, tip: mix(color, hex('#a8705a'), 0.55), profile: (t) => 1 - t ** 1.6,
      });
    }
    if (growth < 0.7) continue;
    const ripe = growth >= 1;
    const s = ripe ? 1 : 0.55;
    const base = 0.24;
    shape.tube([V(x, 0, z), V(x, base, z)], () => 0.018, () => hex('#7d8b55'), 6);
    const eyes = (u: number, v: number) => Math.abs(Math.sin((u * 8 + v * 5) * Math.PI) * Math.sin((u * 8 - v * 5) * Math.PI));
    shape.fruit(V(x, base + 0.12 * s, z), V(0.082, 0.13, 0.082).multiplyScalar(s),
      (u, v) => mix(ripe ? hex('#8a5a1c') : hex('#4e5d2b'), ripe ? hex('#e8a52e') : hex('#8d9a4c'), eyes(u, v)), (u, v) => 0.92 + 0.13 * eyes(u, v), 48, 24);
    for (let i = 0; i < 20; i++) {
      shape.blade({
        at: V(x, base + 0.235 * s, z), yaw: i * 2.4, pitch: 0.5 + (i / 20) * 0.95, length: 0.14 * s, width: 0.024, droop: 0.5, segments: 3, fold: 0.5,
        color: hex('#56753f'), tip: hex('#8fa468'), profile: (t) => 1 - t ** 1.5,
      });
    }
  }
  return shape.build();
}

/** Rau muống: a dense bed of hollow stems with arrow-shaped leaves. */
function spinach(growth: number): BufferGeometry {
  const r = random(51);
  const shape = new Shape();
  for (let i = 0; i < 20 + 44 * growth; i++) {
    const height = (0.09 + 0.24 * growth) * r(0.7, 1.15);
    const yaw = r(0, TAU);
    const stem = shape.blade({
      at: V(r(-0.66, 0.66), 0, r(-0.66, 0.66)), yaw, pitch: r(1.1, 1.5), length: height, width: 0.011, droop: r(0.1, 0.5), segments: 3,
      color: hex('#7f9a4a'), tip: hex('#9bb35c'), profile: () => 1,
    });
    for (let k = 1; k < 4; k++) {
      const color = mix(hex('#3d7526'), hex('#6ba13c'), r());
      shape.blade({
        at: stem[k].at, yaw: yaw + k * 2.3, pitch: 0.55, length: (0.06 + 0.08 * growth) * r(0.8, 1.2), width: 0.045, droop: 0.9, segments: 3, fold: 0.3, color,
        tip: mix(color, hex('#a6c866'), 0.4), profile: (t) => (t < 0.15 ? 0.35 : 1.15 - t * 1.05),
      });
    }
  }
  return shape.build();
}

/** A small branching bush with fruit hanging under the leaves: chilli and eggplant. */
function bushCrop(growth: number, o: { seed: number; height: number; leaf: number; leaves: number; green: [string, string]; fruit: (shape: Shape, at: Vector3, r: ReturnType<typeof random>) => void; fruits: number }) {
  const r = random(o.seed);
  const shape = new Shape();
  for (const [x, z] of [[-0.36, -0.36], [0.36, -0.34], [-0.34, 0.36], [0.36, 0.36]]) {
    const height = o.height * (0.22 + 0.78 * growth);
    const wood = () => hex('#6d7a42');
    shape.tube([V(x, 0, z), V(x + 0.01, height * 0.5, z), V(x, height * 0.8, z)], (t) => 0.012 - 0.006 * t, wood, 5);
    const spread = 0.27 * (0.3 + 0.7 * growth);
    for (let i = 0; i < o.leaves * (0.25 + 0.75 * growth); i++) {
      const yaw = i * 2.4;
      const up = r(0.35, 1);
      const out = spread * Math.sqrt(r(0.05, 1)) * (1.15 - 0.45 * up);
      const color = mix(hex(o.green[0]), hex(o.green[1]), r());
      shape.blade({
        at: V(x + Math.sin(yaw) * out, height * up, z + Math.cos(yaw) * out), yaw: yaw + r(-0.5, 0.5), pitch: r(-0.1, 0.5), length: o.leaf * (0.5 + 0.5 * growth) * r(0.8, 1.2),
        width: o.leaf * 0.55 * (0.5 + 0.5 * growth), droop: 0.8, segments: 4, fold: 0.25, color, tip: mix(color, hex('#a9c26b'), 0.3),
        profile: (t) => Math.max(0.06, Math.sin(Math.PI * Math.min(t * 0.95 + 0.04, 1))),
      });
    }
    for (let i = 0; growth >= 1 && i < o.fruits; i++) {
      const yaw = i * 2.4 + 0.5;
      const out = spread * r(0.7, 1.1);
      o.fruit(shape, V(x + Math.sin(yaw) * out, height * r(0.5, 0.95), z + Math.cos(yaw) * out), r);
    }
  }
  return shape.build();
}

const chilli = (growth: number) => bushCrop(growth, {
  seed: 61, height: 0.6, leaf: 0.11, leaves: 75, green: ['#2f5f22', '#5c8f35'], fruits: 15,
  fruit: (shape, at, r) => {
    shape.tube([at, at.clone().add(V(0.006, 0.035, 0)), at.clone().add(V(r(-0.01, 0.01), 0.085, 0.004))], (t) => 0.011 * (1 - t * 0.85), (t) => mix(hex('#c4200f'), hex('#ef4a22'), t), 6);
  },
});

const tomato = (growth: number) => bushCrop(growth, {
  seed: 63, height: 0.75, leaf: 0.14, leaves: 62, green: ['#3a6a2a', '#6a9440'], fruits: 9,
  fruit: (shape, at) => {
    at.y = Math.max(at.y, 0.1);
    shape.fruit(at, V(0.042, 0.037, 0.042), (_u, v) => mix(hex('#e0471f'), hex('#b71e12'), v), (u) => 0.96 + 0.04 * Math.cos(u * TAU * 5), 12, 9);
    for (let k = 0; k < 5; k++) shape.blade({ at: at.clone().add(V(0, 0.036, 0)), yaw: k * 1.257, pitch: 0.2, length: 0.03, width: 0.012, droop: 0.6, segments: 2, color: hex('#5d8a3c') });
  },
});

const okra = (growth: number) => bushCrop(growth, {
  seed: 67, height: 1.05, leaf: 0.22, leaves: 36, green: ['#48782f', '#7fa550'], fruits: 9,
  fruit: (shape, at) => {
    shape.tube([at, at.clone().add(V(0.004, 0.06, 0)), at.clone().add(V(0.012, 0.15, 0.004))], (t) => 0.015 * (1 - t ** 1.6) + 0.002, (t) => mix(hex('#86ab4a'), hex('#5c8a33'), t), 5);
  },
});

const eggplant = (growth: number) => bushCrop(growth, {
  seed: 71, height: 0.72, leaf: 0.21, leaves: 42, green: ['#3d6336', '#6f9656'], fruits: 4,
  fruit: (shape, at) => {
    at.y = Math.max(at.y, 0.3);
    shape.tube([at, at.clone().add(V(0, -0.03, 0))], () => 0.016, () => hex('#5d8a3c'), 7);
    shape.fruit(at.clone().add(V(0, -0.14, 0)), V(0.033, 0.12, 0.033), (_u, v) => mix(hex('#3a1a4c'), hex('#5a2a6e'), v), (_u, v) => 0.75 + 0.35 * v, 12, 10);
  },
});

/** Khoai lang: heart-shaped leaves running over the ground; ripe roots push up through the earth. */
function sweetPotato(growth: number): BufferGeometry {
  const r = random(81);
  const shape = new Shape();
  for (let i = 0; i < 14 + 84 * growth; i++) {
    const yaw = r(0, TAU);
    const out = (0.16 + 0.56 * growth) * Math.sqrt(r());
    const at = V(Math.sin(yaw) * out * 1.05, 0.02, Math.cos(yaw) * out * 1.05);
    const top = at.clone().add(V(0, 0.05 + 0.1 * growth * r(0.5, 1.2), 0));
    shape.tube([at, top], () => 0.004, () => hex('#8a6a5a'), 3);
    const color = mix(hex('#3e6f2b'), hex('#6f9f43'), r());
    shape.blade({
      at: top, yaw: r(0, TAU), pitch: 0.25, length: 0.14 * r(0.8, 1.2), width: 0.125, droop: 0.7, segments: 5, fold: 0.18, color, tip: mix(color, hex('#a88a5a'), 0.18),
      profile: (t) => (t < 0.08 ? 0.72 : Math.max(0.04, (1 - t) ** 0.62)),
    });
  }
  for (let i = 0; growth >= 1 && i < 6; i++) {
    const yaw = i * 1.1;
    shape.fruit(V(Math.sin(yaw) * 0.42, 0.045, Math.cos(yaw) * 0.42), V(0.095, 0.045, 0.045), (u) => mix(hex('#8c4340'), hex('#b0605a'), Math.sin(u * 30) * 0.5 + 0.5), undefined, 12, 8);
  }
  return shape.build();
}

function corn(growth: number): BufferGeometry {
  const r = random(91);
  const shape = new Shape();
  for (const [x, z] of [[-0.44, -0.3], [0.02, -0.36], [0.46, -0.28], [-0.42, 0.32], [0.04, 0.3], [0.45, 0.34]]) {
    const height = (0.14 + 1.36 * growth) * r(0.9, 1.08);
    shape.tube([V(x, 0, z), V(x + 0.01, height * 0.5, z), V(x, height, z)], (t) => 0.017 - 0.009 * t, () => hex('#7f9c48'), 6);
    const leaves = 4 + Math.round(7 * growth);
    for (let i = 0; i < leaves; i++) {
      const t = (i + 0.6) / leaves;
      const color = mix(hex('#47782a'), hex('#79a440'), r());
      shape.blade({
        at: V(x, height * t * 0.92, z), yaw: i * Math.PI + r(-0.4, 0.4) + x, pitch: 1.1, length: (0.16 + 0.5 * growth) * (1.15 - 0.55 * Math.abs(t - 0.45)), width: 0.055,
        droop: r(1.5, 2.1), segments: 7, fold: 0.35, color, tip: growth >= 1 ? hex('#b5a75a') : mix(color, hex('#a8c65f'), 0.4), profile: (k) => Math.min(1, 0.5 + k * 3) * (1 - k ** 2.4),
      });
    }
    for (let i = 0; growth >= 0.75 && i < 7; i++) {
      shape.blade({ at: V(x, height - 0.02, z), yaw: i * 0.9, pitch: 1.2, length: 0.2, width: 0.014, droop: 0.7, segments: 3, color: hex('#b9a255'), tip: hex('#d8c27a') });
    }
    if (growth < 1) continue;
    const side = x > 0 ? 1 : -1;
    const at = V(x + side * 0.05, height * 0.52, z + 0.02);
    shape.fruit(at, V(0.034, 0.115, 0.034), (u, v) => mix(hex('#d99a1f'), hex('#f6cf52'), Math.abs(Math.sin(u * 38) * Math.sin(v * 60))), undefined, 14, 12);
    for (let i = 0; i < 4; i++) {
      shape.blade({ at: at.clone().add(V(0, -0.12, 0)), yaw: i * 1.57 + 0.4, pitch: 1.5, length: 0.19, width: 0.075, droop: -0.12, segments: 4, fold: -0.5, color: hex('#8fae55'), tip: hex('#c9cf8a') });
    }
  }
  return shape.build();
}

const BUILD: Record<CropId, (growth: number) => BufferGeometry> = {
  muong: spinach, lua: rice, cai: greens, sa: lemongrass, khoai: sweetPotato, dua: melon, dua_leo: cucumber, ot: chilli, ca_chua: tomato, dau_bap: okra, bap: corn, khom: pineapple,
  bi: pumpkin, ca: eggplant,
};
const grown = new Map<string, BufferGeometry>();

/** The look of a crop after this many watered days; each look is built once and shared. */
export function cropGeometry(crop: CropId, days: number): BufferGeometry {
  const key = `${crop}-${days}`;
  let geometry = grown.get(key);
  if (!geometry) grown.set(key, (geometry = BUILD[crop](days / CROPS[crop].days)));
  return geometry;
}

/** Small finds on the ground, built like the crops. */
export function coconuts(): BufferGeometry {
  const shape = new Shape();
  for (const [x, z, turn] of [[0, 0, 0], [0.24, 0.1, 1]]) {
    shape.fruit(V(x, 0.12, z), V(0.12, 0.13, 0.12), (_u, v) => mix(hex('#8fa23c'), hex('#5f7f2c'), v + turn * 0.1), (u) => 1 + 0.05 * Math.cos(u * TAU * 3), 18, 12);
    shape.tube([V(x, 0.24, z), V(x + 0.02, 0.28, z)], () => 0.018, () => hex('#7a6a3a'), 6);
  }
  return shape.build();
}

/** Điên điển: thin shrubs on the bank, bright with yellow flowers. */
export function sesbania(): BufferGeometry {
  const r = random(97);
  const shape = new Shape();
  for (let i = 0; i < 9; i++) {
    const yaw = i * 2.4;
    const stem = shape.blade({ at: V(Math.sin(yaw) * 0.1, 0, Math.cos(yaw) * 0.1), yaw, pitch: 1.35, length: r(0.9, 1.3), width: 0.014, droop: 0.55, segments: 8, color: hex('#6f8f45'), profile: () => 1 });
    for (let k = 2; k < 9; k++) {
      for (let j = 0; j < 4; j++) {
        const color = mix(hex('#5c8f3a'), hex('#8fb85a'), r());
        shape.blade({ at: stem[k].at, yaw: yaw + j * 1.57 + k, pitch: 0.2, length: 0.13, width: 0.03, droop: 0.6, segments: 3, color });
      }
      if (k < 4) continue;
      for (let j = 0; j < 3; j++) {
        shape.blade({ at: stem[k].at, yaw: yaw + j * 2.1 + k * 0.7, pitch: -0.5, length: 0.05, width: 0.042, droop: 0.7, segments: 3, color: hex('#e9b81f'), tip: hex('#ffdc4a'), profile: (t) => 1 - Math.abs(t - 0.6) });
      }
    }
  }
  return shape.build();
}

/** Pests big enough to be seen on a plot from a few steps away. */
const PEST_SHAPES: Record<PestId, () => BufferGeometry> = {
  oc: () => {
    const r = random(101);
    const shape = new Shape();
    for (let i = 0; i < 9; i++) {
      const at = V(r(-0.6, 0.6), 0.05, r(-0.6, 0.6));
      const yaw = r(0, TAU);
      const side = V(Math.sin(yaw), 0, Math.cos(yaw));
      shape.fruit(at, V(0.05, 0.048, 0.05), (u, v) => mix(hex('#a8742a'), hex('#5e3c18'), Math.sin(v * 22 + u * 6) * 0.5 + 0.5), undefined, 14, 10);
      shape.fruit(at.clone().addScaledVector(side, 0.03).setY(0.088), V(0.027, 0.024, 0.027), () => hex('#8a5d22'), undefined, 10, 7);
      shape.fruit(at.clone().addScaledVector(side, -0.05).setY(0.018), V(0.045, 0.016, 0.045), () => hex('#4c4436'), undefined, 10, 6);
    }
    // Bright eggs on the stems, the sure sign of these snails.
    for (let i = 0; i < 4; i++) {
      const at = V(r(-0.55, 0.55), r(0.18, 0.3), r(-0.55, 0.55));
      shape.tube([at.clone().setY(0), at.clone().setY(at.y + 0.08)], () => 0.006, () => hex('#7c9a4a'), 4);
      shape.fruit(at, V(0.017, 0.04, 0.017), () => hex('#f0788a'), (u, v) => 1 + 0.15 * Math.sin(u * 40) * Math.sin(v * 30), 12, 10);
    }
    return shape.build();
  },
  ray: () => {
    const r = random(103);
    const shape = new Shape();
    for (let i = 0; i < 90; i++) {
      const at = V(r(-0.62, 0.62), r(0.06, 0.55), r(-0.62, 0.62));
      shape.blade({ at, yaw: r(0, TAU), pitch: r(0.3, 1.2), length: 0.036, width: 0.017, segments: 2, color: hex('#5b3a1c'), tip: hex('#a98550'), profile: (t) => 1 - Math.abs(t - 0.4) });
    }
    return shape.build();
  },
  sau: () => {
    const r = random(107);
    const shape = new Shape();
    for (let i = 0; i < 9; i++) {
      const yaw = r(0, TAU);
      const at = V(r(-0.5, 0.5), r(0.1, 0.3), r(-0.5, 0.5));
      const path = Array.from({ length: 9 }, (_, k) => at.clone().add(V(Math.sin(yaw) * k * 0.016, 0.018 * Math.abs(Math.sin(k * 0.8)), Math.cos(yaw) * k * 0.016)));
      shape.tube(path, (t) => 0.0135 * (1 - Math.abs(t - 0.5) ** 3 * 4) * (1 + 0.15 * Math.sin(t * 50)), (t) => (t > 0.9 ? hex('#6a3b1c') : mix(hex('#9ccf3a'), hex('#5f9a24'), Math.sin(t * 50) * 0.5 + 0.5)), 7);
    }
    return shape.build();
  },
  chuot: () => {
    const shape = new Shape();
    for (const [x, z, yaw] of [[0.15, 0.1, 0.6], [-0.35, -0.25, 2.6]]) {
      const way = V(Math.sin(yaw), 0, Math.cos(yaw));
      const on = (along: number, y: number) => V(x, y, z).addScaledVector(way, along);
      const fur = (t: number) => mix(hex('#6f5740'), hex('#8f755a'), t);
      shape.tube([on(-0.11, 0.05), on(-0.07, 0.062), on(0, 0.07), on(0.07, 0.066), on(0.13, 0.055), on(0.17, 0.045)], (t) => 0.05 * Math.sin(Math.PI * (0.16 + t * 0.78)) ** 0.8, fur, 10);
      shape.tube([on(-0.1, 0.035), on(-0.2, 0.018), on(-0.3, 0.02), on(-0.36, 0.035)], (t) => 0.007 - 0.005 * t, () => hex('#a58876'), 5);
      for (const s of [-1, 1]) shape.fruit(on(0.1, 0.095).add(V(way.z * s * 0.024, 0, -way.x * s * 0.024)), V(0.015, 0.018, 0.015), () => hex('#a58070'), undefined, 8, 6);
    }
    return shape.build();
  },
};
const crawling = new Map<PestId, BufferGeometry>();
export function pestGeometry(pest: PestId): BufferGeometry {
  let geometry = crawling.get(pest);
  if (!geometry) crawling.set(pest, (geometry = PEST_SHAPES[pest]()));
  return geometry;
}

/** Bông bụp: red hibiscus flowers over a stretch of hedge; the hedge itself is a small bush. */

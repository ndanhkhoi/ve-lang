import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BufferGeometry, Color, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { Textures } from '../gfx/materials';
import { random, Shape } from '../gfx/shapes';
import { V } from './builder';
import { leafPicture, painted } from './house';

/** What is made by hand here rather than from a picture: boats, huts, stalls. Four surfaces do for all of it. */
export type Parts = { /** Painted or bare boards. */ timber: Shape; /** Everything with a colour of its own. */ plain: Shape; /** Nipa thatch. */ roof: Shape; /** Loose leaf ends, cut out. */ fringe: Shape };
export type Random = ReturnType<typeof random>;

export const hex = (color: string) => new Color(color);
export const shade = (color: Color, by: number) => color.clone().multiplyScalar(by);
export const smooth = (t: number) => { const c = Math.min(Math.max(t, 0), 1); return c * c * (3 - 2 * c); };
export const BAMBOO = hex('#a68a50');
export const ROPE = hex('#a98f63');
const STRAW = hex('#f5d9a0');

export const blank = (): Parts => ({ timber: new Shape(), plain: new Shape(), roof: new Shape(), fringe: new Shape() });
export const finish = (parts: Parts): Record<keyof Parts, BufferGeometry> => ({ timber: parts.timber.build(), plain: parts.plain.build(), roof: parts.roof.build(), fringe: parts.fringe.build() });

export class Craft {
  readonly materials: Record<keyof Parts, MeshStandardMaterial>;

  constructor(textures: Textures, readonly light: boolean) {
    this.materials = {
      timber: painted(textures, 0.2),
      plain: new MeshStandardMaterial({ vertexColors: true, roughness: 0.72, side: DoubleSide }),
      roof: textures.surface('thatch', 0.9, { vertexColors: true, side: DoubleSide, color: new Color(1.75, 1.5, 1.2) }),
      fringe: new MeshStandardMaterial({ vertexColors: true, map: leafPicture(light ? 256 : 512), alphaTest: 0.45, side: DoubleSide, roughness: 0.95 }),
    };
    this.materials.timber.side = DoubleSide;
  }

  /** Several of the same thing, one draw call per surface. */
  crowd(parts: Parts, places: Matrix4[]): InstancedMesh[] {
    return (Object.entries(finish(parts)) as [keyof Parts, BufferGeometry][]).filter(([, shape]) => shape.index!.count).map(([part, shape]) => {
      const mesh = new InstancedMesh(shape, this.materials[part], places.length);
      places.forEach((place, i) => mesh.setMatrixAt(i, place));
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.renderOrder = part === 'fringe' ? 2 : 0;
      return mesh;
    });
  }

  /** One finished thing as meshes in a group. */
  stand(parts: Parts): Group {
    const group = new Group();
    for (const [part, shape] of Object.entries(finish(parts)) as [keyof Parts, BufferGeometry][]) {
      if (!shape.index!.count) continue;
      const mesh = new Mesh(shape, this.materials[part]);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.renderOrder = part === 'fringe' ? 2 : 0;
      group.add(mesh);
    }
    return group;
  }
}

/** Lets something thin out where it hides the player, on phones too, where walls and roofs otherwise stay whole. `share` is smaller for a wider opening. */
export function veil(thing: Group, share: number): Group {
  for (const mesh of thing.children as Mesh<BufferGeometry, MeshStandardMaterial>[]) {
    // A copy leaves behind how its surface is painted.
    const { onBeforeCompile, customProgramCacheKey } = mesh.material;
    mesh.material = Object.assign(mesh.material.clone(), { onBeforeCompile, customProgramCacheKey });
    mesh.material.defines = { ...mesh.material.defines, VEIL: share.toFixed(2) };
  }
  return thing;
}

/** Makes one thing of several that stand near each other and never move: one draw call per surface for all of them. */
export function joined(things: Group[]): Group {
  const surfaces = new Map<MeshStandardMaterial, Mesh[]>();
  for (const thing of things) {
    thing.updateMatrixWorld(true);
    for (const mesh of thing.children as Mesh<BufferGeometry, MeshStandardMaterial>[]) surfaces.set(mesh.material, [...(surfaces.get(mesh.material) ?? []), mesh]);
  }
  const whole = new Group();
  for (const [material, meshes] of surfaces) {
    const mesh = new Mesh(mergeGeometries(meshes.map(({ geometry, matrixWorld }) => geometry.applyMatrix4(matrixWorld))), material);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.renderOrder = meshes[0].renderOrder;
    whole.add(mesh);
  }
  return whole;
}

/** A bamboo pole with its joints. */
export function bamboo({ plain }: Parts, from: Vector3, to: Vector3, thick = 0.04, tone = 1): void {
  const joints = Math.max(2, Math.round(from.distanceTo(to) / 0.28));
  plain.tube(Array.from({ length: joints * 2 + 1 }, (_, i) => from.clone().lerp(to, i / (joints * 2))), (t) => thick * (Math.round(t * joints * 2) % 2 ? 1 : 1.13), (t) => shade(BAMBOO, tone * (Math.round(t * joints * 2) % 2 ? 1 : 0.74)), 8);
}

/** A net slung between two points. */
export function hammock({ plain }: Parts, from: Vector3, to: Vector3, sag: number, half: number, color: Color): void {
  const across = new Vector3(0, 1, 0).cross(to.clone().sub(from)).normalize();
  const rows = Array.from({ length: 15 }, (_, i) => {
    const t = i / 14; const wide = half * Math.sin(Math.PI * t) ** 0.6;
    const at = from.clone().lerp(to, t);
    at.y -= sag * Math.sin(Math.PI * t) ** 0.8;
    return [-1, -0.66, -0.33, 0, 0.33, 0.66, 1].map((u) => at.clone().addScaledVector(across, u * wide).add(V(0, u * u * wide * 0.5, 0)));
  });
  plain.sheet(rows, (i, j) => [j, i], (i, j) => shade(color, (i + j) % 2 ? 1.1 : 0.62));
}

/**
 * A pitched roof in courses of nipa, like the designer's picture: each course a sheet of thatch with ragged ends over the next one.
 * It runs along x; `wide` is its length, `deep` from eave to eave.
 */
export function gable({ roof, fringe, ...rest }: Parts, middle: Vector3, wide: number, deep: number, rise: number, r: Random, courses = 6): void {
  const [x0, x1] = [middle.x - wide / 2, middle.x + wide / 2];
  for (const s of [-1, 1]) for (let k = 0; k < courses; k++) {
    const at = (u: number, x: number, lift: number) => V(x, middle.y + rise * (1 - u) + lift, middle.z + s * u * (deep / 2));
    const [high, low] = [k / courses, Math.min(1, (k + 1.25) / courses)];
    const lift = 0.05 + (courses - k) * 0.004;
    roof.sheet([x0, (x0 + x1) / 2, x1].map((x) => [at(high, x, lift + 0.035), at(low, x, lift + 0.02)]), (i, j) => [[x0, (x0 + x1) / 2, x1][i], k * 0.37 + j * 0.45], (_, j) => shade(hex('#ffffff'), r(0.86, 1.06) * (j ? 0.88 : 1)));
    // Bundles of leaf laid like scales over it, each a little crooked and of its own age, hanging free at the lower end.
    const count = Math.ceil(wide / 0.34);
    for (let i = 0; i < count; i++) {
      const half = r(0.24, 0.34);
      const x = Math.min(Math.max(x0 + ((i + 0.5 + r(-0.3, 0.3)) / count) * wide, x0 + half - 0.06), x1 - half + 0.06);
      const [top, foot] = [Math.max(0, high - r(0.02, 0.08)), low + r(-0.01, 0.05)];
      const over = lift + r(0.045, 0.075);
      const tone = r(0.95, 1.75);
      const [a, b] = [at(foot, x - half, over - (k === courses - 1 ? 0.07 : 0)), at(foot, x + half, over + r(-0.02, 0.02) - (k === courses - 1 ? 0.07 : 0))];
      fringe.quad([a, b, at(top, x + half, over), at(top, x - half, over)], [[0, 0], [1, 0], [1, 1], [0, 1]], STRAW.clone().multiply(new Color(tone, tone * r(0.94, 1), tone * r(0.84, 1))));
    }
  }
  const ridge = V(0, middle.y + rise + 0.1, middle.z);
  bamboo({ roof, fringe, ...rest }, ridge.clone().setX(x0 - 0.06), ridge.clone().setX(x1 + 0.06), 0.045, 0.95);
}

/** An earthen pot with small round flowers. */
export function flowerPot({ plain }: Parts, at: Vector3, size: number, petal: Color, r: Random): void {
  plain.tube([at, at.clone().add(V(0, 0.15 * size, 0))], (t) => (0.06 + 0.026 * t) * size, (t) => shade(hex('#b5603a'), 0.85 + 0.2 * t), 10);
  for (let k = 0; k < 9; k++) plain.blade({ at: at.clone().add(V(0, 0.14 * size, 0)), yaw: k * 0.72 + r(0, 0.4), pitch: r(0.7, 1.3), length: r(0.14, 0.22) * size, width: 0.045 * size, droop: 0.9, segments: 2, color: hex('#3f6f27'), tip: hex('#6f9a3a') });
  for (let k = 0; k < 7; k++) plain.fruit(at.clone().add(V(Math.cos(k * 0.9) * 0.085 * (k ? 1 : 0), 0.3 + r(-0.03, 0.04), Math.sin(k * 0.9) * 0.085 * (k ? 1 : 0)).multiplyScalar(size)), V(0.036, 0.02, 0.036).multiplyScalar(size), () => petal, undefined, 7, 4);
}

/** A cloth parasol of `panels` in two colours on a wooden pole that leans a little. */
export function parasol({ plain }: Parts, foot: Vector3, high: number, wide: number, [one, two]: [Color, Color], lean = V(0.12, 0, 0.05), panels = 8): void {
  const top = foot.clone().add(V(0, high, 0)).add(lean);
  plain.tube([foot, top], () => 0.022, () => hex('#7d5a38'), 8);
  for (let p = 0; p < panels; p++) {
    const rows = [0, 0.3, 0.6, 0.85, 1, 1.02].map((u, i) => Array.from({ length: 5 }, (_, j) => {
      const a = ((p + j / 4) / panels) * Math.PI * 2;
      // Between two ribs the cloth hangs in a little.
      const slack = 1 - 0.05 * Math.sin((j / 4) * Math.PI) * u;
      return top.clone().add(V(Math.cos(a) * wide * Math.min(u, 1) * slack, -0.34 * wide * u * u - (i === 5 ? 0.1 : 0), Math.sin(a) * wide * Math.min(u, 1) * slack));
    }));
    plain.sheet(rows, (i, j) => [j, i], (i) => shade(p % 2 ? one : two, i === 5 ? 0.85 : 1));
  }
}

/** Woven bamboo, wider at the rim. */
export function basket(shape: Shape, at: Vector3, wide: number, tall: number): void {
  shape.tube(Array.from({ length: 9 }, (_, i) => at.clone().add(V(0, (i / 8) * tall, 0))), (t) => wide * (0.72 + 0.28 * t) + (Math.round(t * 8) % 2 ? 0.006 : 0), (t) => shade(hex('#b58d4f'), Math.round(t * 8) % 2 ? 1.08 : 0.8), 18);
  shape.tube(Array.from({ length: 19 }, (_, i) => at.clone().add(V(Math.cos((i / 18) * 6.2832) * wide, tall, Math.sin((i / 18) * 6.2832) * wide))), () => 0.014, () => hex('#8f6a38'), 6);
}


export const greenStripes = (u: number, v: number) => hex('#2f5a23').lerp(hex('#86b356'), Math.max(0, Math.sin(u * Math.PI * 18 + 1.2 * Math.sin(v * 13)) - 0.25) * 0.9);
export const pumpkin = (u: number, v: number) => hex('#d9731c').lerp(hex('#8f3f10'), 0.5 * Math.abs(Math.sin(u * Math.PI * 9)) ** 6 + (v < 0.06 ? 0.7 : 0));
export const ribs = (u: number, v: number) => (0.93 + 0.07 * Math.abs(Math.sin(u * Math.PI * 9)) ** 0.6) * (1 - 0.16 * Math.exp(-((v * 7) ** 2)));

/** Khóm: a scaly golden body and a tuft of stiff leaves. */
export function pineapple(shape: Shape, at: Vector3, size: number, lean: number, yaw: number, leaves: number): void {
  const up = V(Math.sin(yaw) * Math.sin(lean), Math.cos(lean), Math.cos(yaw) * Math.sin(lean));
  const path = [0, 0.12, 0.32, 0.55, 0.78, 0.94, 1].map((t) => at.clone().addScaledVector(up, (t - 0.5) * size * 1.5));
  const wide = [0.5, 0.83, 1, 1, 0.86, 0.6, 0.28];
  shape.tube(path, (t) => size * 0.47 * wide[Math.round(t * 6)], (t) => hex(Math.round(t * 6) % 2 ? '#d49a2c' : '#b3741c'), 10);
  const top = at.clone().addScaledVector(up, size * 0.72);
  for (let i = 0; i < leaves; i++) shape.blade({ at: top, yaw: yaw + i * 2.4, pitch: 1.45 - lean * 0.6 - i * 0.07, length: size * (0.75 - i * 0.03), width: size * 0.17, droop: 0.6, segments: 2, color: hex('#47702f'), tip: hex('#8aa854'), fold: 0.3 });
}

export const cabbage = (shape: Shape, at: Vector3, size: number, r: Random) => {
  shape.fruit(at, V(size, size * 0.86, size), (u, v) => hex('#a9c96b').lerp(hex('#5f8f34'), 0.5 + 0.5 * Math.sin(u * 19 + v * 9)), (u, v) => 1 + 0.05 * Math.sin(u * 25.1 + v * 6), 12, 8);
  for (let i = 0; i < 6; i++) shape.blade({ at: at.clone().add(V(0, -size * 0.6, 0)), yaw: i * 1.05 + r(0, 0.3), pitch: 0.75, length: size * 1.5, width: size * 1.25, droop: -0.6, segments: 3, color: hex('#5d8b37'), tip: hex('#8fb955') });
};

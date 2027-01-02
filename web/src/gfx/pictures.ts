import type { BufferGeometry } from 'three';
import { Color, Vector3 } from 'three';
import type { CropId } from '../rules/farm-state';
import atlas from './plant-atlas.json';
import { random, Shape } from './shapes';

/**
 * Plants made from the designer's own pictures: a few upright cards through one another, lit as one round mass.
 * Nothing else shows thin leaves this well for so few triangles.
 */
type Place = [u0: number, v0: number, u1: number, v1: number, aspect: number];
const CROPS = atlas.crops as unknown as Record<CropId, Place>;
export type TreeId = keyof typeof atlas.trees;
const TREES = atlas.trees as unknown as Record<TreeId, Place>;

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** Cards standing on `at`, `high` metres tall. `lean` tips each one outwards a little. */
function stand(shape: Shape, normals: Vector3[], [u0, v0, u1, v1, aspect]: Place, at: Vector3, high: number, cards: number, turn: number, shade: number, lean = 0.06): void {
  const wide = high * aspect;
  for (let i = 0; i < cards; i++) {
    const a = turn + (i * Math.PI) / cards;
    const side = V(Math.cos(a), 0, -Math.sin(a)).multiplyScalar(wide / 2);
    const out = V(Math.sin(a), 0, Math.cos(a));
    const top = V(0, high, 0).addScaledVector(out, high * lean * (i % 2 ? 1 : -1));
    const flip = i % 2 === 1;
    // Two halves one above the other, so the wind can bend a card instead of only tilting it.
    for (const [low, up] of [[0, 0.5], [0.5, 1]]) {
      const [a0, a1] = [at.clone().addScaledVector(top, low), at.clone().addScaledVector(top, up)];
      const [l, r] = flip ? [u1, u0] : [u0, u1];
      const [vl, vu] = [v0 + (v1 - v0) * low, v0 + (v1 - v0) * up];
      const dark = new Color().setScalar(shade * (low ? 1 : 0.86));
      shape.quad([a0.clone().sub(side), a0.clone().add(side), a1.clone().add(side), a1.clone().sub(side)], [[l, vl], [r, vl], [r, vu], [l, vu]], dark);
      for (const s of [-1, 1, 1, -1]) normals.push(side.clone().multiplyScalar(s * 0.9).add(V(0, high * 0.9, 0)).addScaledVector(out, high * 0.25).normalize());
    }
  }
}

/** How each crop fills its square: rows, height in metres, and cards to a clump. */
const BED: Record<CropId, { rows: number; high: number; cards: number }> = {
  muong: { rows: 3, high: 0.42, cards: 2 }, lua: { rows: 4, high: 0.78, cards: 2 }, cai: { rows: 3, high: 0.36, cards: 3 }, sa: { rows: 2, high: 0.82, cards: 3 }, khoai: { rows: 2, high: 0.34, cards: 3 },
  dua: { rows: 2, high: 0.36, cards: 3 }, dua_leo: { rows: 2, high: 1.15, cards: 3 }, ot: { rows: 2, high: 0.68, cards: 3 }, ca_chua: { rows: 2, high: 0.95, cards: 3 }, dau_bap: { rows: 2, high: 0.98, cards: 3 },
  bap: { rows: 3, high: 1.55, cards: 2 }, khom: { rows: 2, high: 0.66, cards: 3 }, bi: { rows: 1, high: 0.5, cards: 3 }, ca: { rows: 2, high: 0.76, cards: 3 },
};

export function cropPicture(crop: CropId): BufferGeometry {
  const { rows, high, cards } = BED[crop];
  const r = random(crop.length * 31 + rows * 7 + Math.round(high * 100));
  const shape = new Shape();
  const normals: Vector3[] = [];
  const step = 1.5 / rows;
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < rows; j++) {
      const at = V((i - (rows - 1) / 2) * step + r(-0.06, 0.06), -0.015, (j - (rows - 1) / 2) * step + r(-0.06, 0.06));
      stand(shape, normals, CROPS[crop], at, high * r(0.88, 1.1), cards, r(0, 3.1), r(0.88, 1.06));
    }
  }
  return shape.build(normals);
}

/** One clump of rice for the big fields. */
export function riceClump(high: number, cards: number): BufferGeometry {
  const shape = new Shape();
  const normals: Vector3[] = [];
  stand(shape, normals, CROPS.lua, V(0, -0.02, 0), high, cards, 0.4, 1);
  return shape.build(normals);
}

/** A tree across the water, `high` metres tall. */
export function treePicture(tree: TreeId, high: number, cards = 2): BufferGeometry {
  const shape = new Shape();
  const normals: Vector3[] = [];
  stand(shape, normals, TREES[tree], V(0, -0.08, 0), high, cards, 0.3, 1, 0);
  return shape.build(normals);
}

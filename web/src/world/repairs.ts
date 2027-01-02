import { Color, DoubleSide, Group, InstancedMesh, IcosahedronGeometry, Matrix4, Mesh, MeshStandardMaterial, type Object3D, type Scene, Vector3 } from 'three';
import type { RepairId } from '../rules/hamlet';
import { leafPicture } from './house';
import { groundHeight, HOUSE, PALMS, placed, type Point, PORCH, STEPS } from './layout';
import { random, Shape } from '../gfx/shapes';

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
/** Where the gate stands: in the gap of the hedge, on the way from the steps to the lane. */
const GATE = { x: 0, z: 16.3 };

/** What mending the house for ba má changes: a tiled path, a gate, a roof of red tiles, lights over the yard. */
export class Repairs {
  private done = new Set<RepairId>();
  private bulbs: MeshStandardMaterial | null = null;

  constructor(private scene: Scene, private model: (file: string, into: Object3D) => void) {}

  show(repairs: readonly RepairId[]): void {
    for (const id of repairs) {
      if (this.done.has(id)) continue;
      this.done.add(id);
      ({ san: () => this.path(), cong: () => this.gate(), ngoi: () => this.roof(), den: () => this.lights() })[id]();
    }
  }

  light(dark: number): void { if (this.bulbs) this.bulbs.emissiveIntensity = 0.15 + 3 * dark; }

  private add(shape: Shape, material: MeshStandardMaterial, cast = true): void {
    const mesh = new Mesh(shape.build(), material);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    this.scene.add(mesh);
  }

  /** Square red tiles, three across, from the foot of the steps to the lane. */
  private path(): void {
    const r = random(23);
    const shape = new Shape();
    const from = { x: (STEPS[1].x0 + STEPS[1].x1) / 2, z: STEPS[1].z1 + 0.22 };
    const way = (t: number): Point => ({ x: from.x + (GATE.x - from.x) * (3 * t * t - 2 * t ** 3), z: from.z + (17.05 - from.z) * t });
    // Tiles lie a finger apart, measured along the bend.
    const steps = Array.from({ length: 201 }, (_, i) => way(i / 200));
    const spots: [Point, Point][] = [];
    let gone = 0.39;
    for (let i = 1; i < steps.length; i++) {
      gone += Math.hypot(steps[i].x - steps[i - 1].x, steps[i].z - steps[i - 1].z);
      if (gone >= 0.39) { gone -= 0.39; spots.push([steps[i - 1], steps[i]]); }
    }
    for (const [p, q] of spots) {
      const turn = Math.atan2(q.x - p.x, q.z - p.z);
      for (const side of [-1, 0, 1]) {
        const c = { x: p.x + Math.cos(turn) * side * 0.4, z: p.z - Math.sin(turn) * side * 0.4 };
        const tone = r(0.78, 1.05);
        shape.block(V(0.385, 0.05, 0.375), new Matrix4().makeRotationY(turn + r(-0.02, 0.02)).setPosition(c.x, groundHeight(c) + 0.012 + r(0, 0.006), c.z), new Color('#a4563a').multiplyScalar(tone));
      }
    }
    this.add(shape, new MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }), false);
  }

  private gate(): void {
    const stand = new Group();
    stand.position.set(GATE.x, groundHeight(GATE) - 0.04, GATE.z);
    this.scene.add(stand);
    // The side with the bougainvillea looks out on the lane.
    stand.rotation.y = Math.PI;
    // Mirrored, so the water jar stands on the open side and not in the hedge.
    stand.scale.x = -1;
    this.model('cong-la', stand);
    // Dry nipa leaf in ragged courses, the same as on the house.
    const r = random(41);
    const leaf = new Shape();
    for (const side of [-1, 1]) {
      const at = (x: number, t: number, lift: number) => V(x, 2.02 + 1.0 * t + lift * 0.68, side * (1.0 * (1 - t) + lift * 0.73));
      for (let row = 0; row < 6; row++) {
        for (let k = 0; k < 9; k++) {
          const x = -1.34 + (k + 0.5 + r(-0.25, 0.25)) * 0.3;
          const [low, half, lift, tone] = [row / 6 - 0.05 + r(-0.03, 0.03), r(0.2, 0.28), 0.1 + r(0, 0.035), r(0.72, 1.18)];
          leaf.quad([at(x - half, low, lift), at(x + half, low, lift), at(x + half, Math.min(1, low + 0.36), lift - 0.05), at(x - half, Math.min(1, low + 0.36), lift - 0.05)],
            [[0, 0], [1, 0], [1, 1], [0, 1]], new Color(tone, tone * r(0.94, 1), tone * r(0.84, 0.98)));
        }
      }
    }
    const thatch = new Mesh(leaf.build(), new MeshStandardMaterial({ vertexColors: true, map: leafPicture(256), alphaTest: 0.45, side: DoubleSide, roughness: 0.95 }));
    thatch.castShadow = thatch.receiveShadow = true;
    stand.add(thatch);
    placed.push({ x: GATE.x + 1.12, z: GATE.z, r: 0.28 }, { x: GATE.x - 1.05, z: GATE.z, r: 0.28 }, { x: GATE.x - 1.5, z: GATE.z, r: 0.3 });
  }

  /** Rows of curved clay tiles laid over the old thatch, which stays underneath as a cool ceiling. */
  private roof(): void {
    const r = random(31);
    const tiles = new Shape();
    const { x0, x1, z0, z1 } = HOUSE;
    const ridge = (z0 + z1) / 2 + 0.45;
    const ends = [V(x0 + 1.55, 5.05, ridge), V(x1 - 1.55, 5.05, ridge)];
    const corner = [V(x0 - 0.95, 2.46, z0 - 0.9), V(x1 + 0.95, 2.46, z0 - 0.9), V(x1 + 0.95, 2.24, PORCH.z1 + 0.78), V(x0 - 0.95, 2.24, PORCH.z1 + 0.78)];
    const clay = () => new Color('#b4512f').lerp(new Color('#c9774a'), r(0, 0.5)).multiplyScalar(r(0.72, 1.02));
    const lift = 0.36;
    const slope = (a: Vector3, b: Vector3, topB: Vector3, topA: Vector3) => {
      const out = new Vector3().crossVectors(b.clone().sub(a).normalize(), topA.clone().sub(a)).normalize();
      const rows = 15;
      const width = a.distanceTo(b);
      // Tiles keep their width; the hips cut across the rows.
      for (let row = 0; row < rows; row++) {
        const [t0, t1] = [row / rows, Math.min(1, (row + 1.12) / rows)];
        const edge = (t: number) => [a.clone().lerp(topA, t), b.clone().lerp(topB, t)];
        const [[l0, r0], [l1, r1]] = [edge(t0), edge(t1)];
        const count = Math.max(1, Math.round((width * (1 - t0) + topA.distanceTo(topB) * t0) / 0.3));
        for (let i = 0; i < count; i++) {
          const tone = clay();
          const at = (s: number, top: boolean, high: number) => (top ? l1.clone().lerp(r1, s) : l0.clone().lerp(r0, s)).addScaledVector(out, lift + high + (top ? 0 : 0.045));
          // Each tile is a shallow S: a hollow, then a round back that covers the joint.
          const wave = [[0, 0], [0.4, -0.02], [0.62, 0.05], [0.84, 0.065], [1, 0.012]];
          for (let k = 0; k < 4; k++) {
            const [[s0, h0], [s1, h1]] = [wave[k], wave[k + 1]].map(([s, high]) => [(i + s) / count, high]);
            tiles.quad([at(s0, false, h0), at(s1, false, h1), at(s1, true, h1), at(s0, true, h0)], [[0, 0], [1, 0], [1, 1], [0, 1]], tone.clone().multiplyScalar(k === 1 ? 0.8 : 1));
          }
        }
      }
      // A board closes the gap between the tiles and the thatch at the eave.
      const [low, high] = [lift - 0.1, lift + 0.05];
      tiles.quad([a.clone().addScaledVector(out, low), b.clone().addScaledVector(out, low), b.clone().addScaledVector(out, high), a.clone().addScaledVector(out, high)], [[0, 0], [1, 0], [1, 1], [0, 1]], new Color('#5d3a26'));
    };
    slope(corner[3], corner[2], ends[1], ends[0]);
    slope(corner[1], corner[0], ends[0], ends[1]);
    slope(corner[2], corner[1], ends[1], ends[1]);
    slope(corner[0], corner[3], ends[0], ends[0]);
    const cap = (from: Vector3, to: Vector3) => {
      const n = Math.round(from.distanceTo(to) / 0.34);
      for (let i = 0; i < n; i++) {
        const [p, q] = [from.clone().lerp(to, i / n), from.clone().lerp(to, Math.min(1, (i + 1.15) / n))];
        const tone = clay();
        tiles.tube([p, q], (t) => 0.13 - 0.025 * t, () => tone, 9, 1);
      }
    };
    const up = V(0, lift + 0.06, 0);
    for (const [low, high] of [[corner[3], ends[0]], [corner[0], ends[0]], [corner[2], ends[1]], [corner[1], ends[1]], [ends[0], ends[1]]]) cap(low.clone().add(up), high.clone().add(up));
    this.add(tiles, new MeshStandardMaterial({ vertexColors: true, roughness: 0.78, side: DoubleSide }));
  }

  /** Bulbs on black cable from the eave to the gate and the palms. */
  private lights(): void {
    const wire = new Shape();
    const near = (x: number, z: number) => PALMS.reduce((best, p) => (Math.hypot(p.x - x, p.z - z) < Math.hypot(best.x - x, best.z - z) ? p : best));
    const palm = (x: number, z: number) => { const p = near(x, z); return V(p.x, 3.3, p.z); };
    const eave = (x: number) => V(x, 2.6, PORCH.z1 + 0.72);
    const gate = (side: number) => V(GATE.x + side * 1.3, 2.75, GATE.z);
    const places: Vector3[] = [];
    for (const [a, b] of [[eave(HOUSE.x0 - 0.5), gate(-1)], [eave(HOUSE.x1 + 0.5), palm(7.6, 15.9)], [gate(1), palm(7.6, 15.9)], [gate(-1), palm(-7.8, 15.8)], [eave(HOUSE.x0 - 0.5), palm(-8.6, 12.6)]]) {
      const length = a.distanceTo(b);
      const line = (t: number) => a.clone().lerp(b, t).add(V(0, -0.11 * length * 4 * t * (1 - t) * 0.5, 0));
      wire.tube(Array.from({ length: 13 }, (_, i) => line(i / 12)), () => 0.009, () => new Color('#1d1a17'), 4);
      for (let d = 0.5; d < length - 0.3; d += 0.75) places.push(line(d / length).add(V(0, -0.07, 0)));
    }
    this.add(wire, new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), false);
    this.bulbs = new MeshStandardMaterial({ color: '#fff0c8', emissive: '#ffb84f', emissiveIntensity: 0.15, roughness: 0.3 });
    const bulbs = new InstancedMesh(new IcosahedronGeometry(0.055, 1), this.bulbs, places.length);
    places.forEach((p, i) => bulbs.setMatrixAt(i, new Matrix4().makeTranslation(p.x, p.y, p.z)));
    this.scene.add(bulbs);
  }
}

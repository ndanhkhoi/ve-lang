import { BufferGeometry, Color, ConeGeometry, DoubleSide, DynamicDrawUsage, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Quaternion, type Scene, Vector3 } from 'three';
import { clock } from './clock';
import { canStand, floorHeight, LAND, type Point, WATER_LEVEL } from './layout';
import { Shape } from './shapes';

const CELL = 0.5;
const [COLUMNS, ROWS] = [Math.ceil((LAND.x1 - LAND.x0) / CELL) + 1, Math.ceil((LAND.z1 - LAND.z0) / CELL) + 1];
const SPACING = 0.85;
const COUNT = 8;

/** Where a person can walk, measured once: the height of every half-metre square, or NaN. */
let heights: Float32Array | null = null;
const spot = (k: number): Point => ({ x: LAND.x0 + (k % COLUMNS) * CELL, z: LAND.z0 + Math.floor(k / COLUMNS) * CELL });
function measure(): Float32Array {
  if (heights) return heights;
  heights = new Float32Array(COLUMNS * ROWS);
  for (let k = 0; k < heights.length; k++) heights[k] = canStand(spot(k)) ? floorHeight(spot(k)) : NaN;
  return heights;
}
function nearest(p: Point, reach: number): number {
  const high = measure();
  let best = -1;
  let gap = reach;
  const [c, r] = [Math.round((p.x - LAND.x0) / CELL), Math.round((p.z - LAND.z0) / CELL)];
  const around = Math.ceil(reach / CELL);
  for (let dr = -around; dr <= around; dr++) {
    for (let dc = -around; dc <= around; dc++) {
      if (c + dc < 0 || c + dc >= COLUMNS || r + dr < 0 || r + dr >= ROWS) continue;
      const k = (r + dr) * COLUMNS + c + dc;
      const q = spot(k);
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d < gap && !Number.isNaN(high[k])) { gap = d; best = k; }
    }
  }
  return best;
}

/** The shortest dry way between two places, over the bridges; through a ditch only when there is no other. */
export function findWay(from: Point, to: Point): Point[] {
  const high = measure();
  const [start, goal] = [nearest(from, 1.5), nearest(to, 2.5)];
  if (start < 0 || goal < 0) return [];
  const cost = new Float32Array(high.length).fill(Infinity);
  const back = new Int32Array(high.length).fill(-1);
  // Buckets of equal cost; every step costs a whole number, so no sorting is needed.
  const open: number[][] = [[start]];
  cost[start] = 0;
  for (let c = 0; c < open.length; c++) {
    for (const k of open[c] ?? []) {
      if (cost[k] !== c) continue;
      if (k === goal) { open.length = 0; break; }
      const column = k % COLUMNS;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const n = k + dr * COLUMNS + dc;
          if ((!dr && !dc) || column + dc < 0 || column + dc >= COLUMNS || n < 0 || n >= high.length || !(Math.abs(high[n] - high[k]) < 0.45)) continue;
          // No cutting the corner of a house.
          if (dr && dc && (Number.isNaN(high[k + dr * COLUMNS]) || Number.isNaN(high[k + dc]))) continue;
          const price = c + (dr && dc ? 7 : 5) + (high[n] < WATER_LEVEL ? 40 : 0);
          if (price >= cost[n]) continue;
          cost[n] = price;
          back[n] = k;
          (open[price] ??= []).push(n);
        }
      }
    }
  }
  const way: Point[] = [];
  for (let k = goal; k >= 0; k = back[k]) way.unshift(spot(k));
  if (way.length && back[goal] < 0 && goal !== start) return [];
  way[0] = from;
  way[way.length - 1] = to;
  // Rounded corners: the arrows should flow like a path, not step like a grid.
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 1; i < way.length - 1; i++) {
      const p = { x: (way[i - 1].x + way[i].x * 2 + way[i + 1].x) / 4, z: (way[i - 1].z + way[i].z * 2 + way[i + 1].z) / 4 };
      // Not so round that the path leaves the bridge.
      if (canStand(p) && floorHeight(p) > Math.min(WATER_LEVEL, floorHeight(way[i]) - 0.01)) way[i] = p;
    }
  }
  return way;
}

/** Arrows on the ground that lead to what has to be done next, and one that hangs over it. */
export class Guide {
  private arrows: InstancedMesh;
  private pointer: Mesh<BufferGeometry, MeshBasicMaterial>;
  private way: Point[] = [];
  private stale = 0;

  constructor(scene: Scene) {
    const shape = new Shape();
    // A dark edge under each bright arrow keeps it readable on pale earth and on grass.
    for (const [edge, high, color] of [[0.05, 0, '#4a2c0c'], [0, 0.006, '#ffd75e']] as const) {
      for (const side of [-1, 1]) {
        const corners = [new Vector3(0, high, 0.2 + edge * 1.2), new Vector3(side * (0.27 + edge), high, -0.07 + edge), new Vector3(side * (0.27 + edge), high, -0.21 - edge), new Vector3(0, high, 0.05 - edge)];
        shape.quad(corners, [[0, 0], [1, 0], [1, 1], [0, 1]], new Color(color));
      }
    }
    const look = { transparent: true, side: DoubleSide, depthWrite: false, fog: false, toneMapped: false };
    this.arrows = new InstancedMesh(shape.build(), new MeshBasicMaterial({ ...look, vertexColors: true, opacity: 0.92 }), COUNT);
    this.arrows.instanceMatrix.setUsage(DynamicDrawUsage);
    this.arrows.frustumCulled = false;
    this.pointer = new Mesh(new ConeGeometry(0.13, 0.26, 4).rotateX(Math.PI), new MeshBasicMaterial({ ...look, color: '#ffd75e', opacity: 0.95 }));
    scene.add(this.arrows, this.pointer);
  }

  /** `to` is null when there is nothing to point at, or the player turned the arrows off. */
  update(delta: number, from: Point, to: (Point & { high: number }) | null): void {
    const far = to ? Math.hypot(to.x - from.x, to.z - from.z) : 0;
    this.arrows.visible = this.pointer.visible = to !== null;
    if (!to) { this.stale = 0; return; }
    this.pointer.position.set(to.x, floorHeight(to) + to.high + 0.07 * Math.sin(clock.value * 3.2), to.z);
    this.pointer.rotation.y = clock.value * 1.4;
    this.arrows.visible = far > 1.9;
    if (!this.arrows.visible) return;
    if ((this.stale -= delta) < 0) { this.stale = 0.45; this.way = findWay(from, to); }
    const turn = new Quaternion();
    const up = new Vector3(0, 1, 0);
    let walked = 0;
    let want = 0.9 + ((clock.value * 0.9) % SPACING);
    let n = 0;
    // Distances are measured from the player's feet, wherever the last search began.
    let last = from;
    let first = 1;
    while (first < this.way.length - 1 && Math.hypot(this.way[first].x - from.x, this.way[first].z - from.z) > Math.hypot(this.way[first + 1].x - from.x, this.way[first + 1].z - from.z)) first++;
    for (let i = first; i < this.way.length && n < COUNT; i++) {
      const next = this.way[i];
      const length = Math.hypot(next.x - last.x, next.z - last.z);
      while (length > 0 && want <= walked + length && n < COUNT) {
        const t = (want - walked) / length;
        const p = { x: last.x + (next.x - last.x) * t, z: last.z + (next.z - last.z) * t };
        const edge = Math.min(1, (want - 0.7) * 1.6, (COUNT * SPACING + 0.9 - want) * 0.8);
        turn.setFromAxisAngle(up, Math.atan2(next.x - last.x, next.z - last.z));
        this.arrows.setMatrixAt(n++, new Matrix4().compose(new Vector3(p.x, Math.max(floorHeight(p), -0.4) + 0.07, p.z), turn, new Vector3(1, 1, 1).multiplyScalar(Math.max(0.001, edge))));
        want += SPACING;
      }
      walked += length;
      last = next;
    }
    this.arrows.count = n;
    this.arrows.instanceMatrix.needsUpdate = true;
  }
}

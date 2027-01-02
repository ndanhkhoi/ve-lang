import { DynamicDrawUsage, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, Quaternion, type Scene, Sprite, SpriteMaterial, type Texture, Vector3 } from 'three';
import { clock } from '../core/clock';
import { canStand, floorHeight, WORLD, type Point, WATER_LEVEL } from '../world/layout';

const CELL = 0.5;
const [COLUMNS, ROWS] = [Math.ceil((WORLD.x1 - WORLD.x0) / CELL) + 1, Math.ceil((WORLD.z1 - WORLD.z0) / CELL) + 1];
const SPACING = 1.25;
const COUNT = 4;

/** Where a person can walk, measured once: the height of every half-metre square, or NaN. */
let heights: Float32Array | null = null;
const spot = (k: number): Point => ({ x: WORLD.x0 + (k % COLUMNS) * CELL, z: WORLD.z0 + Math.floor(k / COLUMNS) * CELL });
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
  const [c, r] = [Math.round((p.x - WORLD.x0) / CELL), Math.round((p.z - WORLD.z0) / CELL)];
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

/** The shortest dry way between two places, over the bridges; through a ditch only when there is no other. `rounded` cuts the corners. */
export function findWay(from: Point, to: Point, rounded = true): Point[] {
  const high = measure();
  const [start, goal] = [nearest(from, 1.5), nearest(to, 2.5)];
  if (start < 0 || goal < 0) return [];
  const [goalC, goalR] = [goal % COLUMNS, Math.floor(goal / COLUMNS)];
  /** At least this much is still to pay from a square: keeps the search pointed at the goal. */
  const rest = (k: number) => {
    const [dc, dr] = [Math.abs((k % COLUMNS) - goalC), Math.abs(Math.floor(k / COLUMNS) - goalR)];
    return 5 * Math.max(dc, dr) + 2 * Math.min(dc, dr);
  };
  const cost = new Float32Array(high.length).fill(Infinity);
  const back = new Int32Array(high.length).fill(-1);
  // Buckets of equal cost; every step costs a whole number, so no sorting is needed.
  const open: number[][] = [];
  open[rest(start)] = [start];
  cost[start] = 0;
  for (let f = 0; f < open.length; f++) {
    for (const k of open[f] ?? []) {
      const c = cost[k];
      if (c + rest(k) !== f) continue;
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
          (open[price + rest(n)] ??= []).push(n);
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
  for (let pass = 0; pass < (rounded ? 3 : 0); pass++) {
    for (let i = 1; i < way.length - 1; i++) {
      const p = { x: (way[i - 1].x + way[i].x * 2 + way[i + 1].x) / 4, z: (way[i - 1].z + way[i].z * 2 + way[i + 1].z) / 4 };
      // Not so round that the path leaves the bridge.
      if (canStand(p) && floorHeight(p) > Math.min(WATER_LEVEL, floorHeight(way[i]) - 0.01)) way[i] = p;
    }
  }
  return way;
}

/** Arrowheads folded from young coconut leaf, after the designer's picture: a few on the ground that lead on, and one that hangs over the goal. */
export class Guide {
  private arrows: InstancedMesh<PlaneGeometry, MeshBasicMaterial>;
  private pointer: Sprite;
  private way: Point[] = [];
  private stale = 0;
  /** How bright the arrows are; they calm down after dark. */
  set dim(amount: number) { for (const { color } of [this.arrows.material, this.pointer.material]) color.setScalar(amount); }

  constructor(scene: Scene, picture: Texture) {
    const look = { map: picture, transparent: true, depthWrite: false, fog: false, toneMapped: false };
    this.arrows = new InstancedMesh(new PlaneGeometry(0.44, 0.44).rotateX(-Math.PI / 2).rotateY(Math.PI), new MeshBasicMaterial(look), COUNT);
    this.arrows.instanceMatrix.setUsage(DynamicDrawUsage);
    this.arrows.frustumCulled = false;
    this.pointer = new Sprite(new SpriteMaterial({ ...look, rotation: Math.PI }));
    this.pointer.scale.setScalar(0.27);
    scene.add(this.arrows, this.pointer);
  }

  /** `to` is null when there is nothing to point at, or the player turned the arrows off. */
  update(delta: number, from: Point, to: (Point & { high: number }) | null): void {
    // At the goal itself nobody needs to be told, and the sign would hang in front of the player.
    this.pointer.visible = to !== null && Math.hypot(to.x - from.x, to.z - from.z) > 1.3;
    this.arrows.visible = to !== null;
    if (!to) { this.stale = 0; return; }
    const time = clock.value;
    this.pointer.position.set(to.x, floorHeight(to) + to.high + 0.06 * Math.sin(time * 2.4), to.z);
    this.arrows.visible = Math.hypot(to.x - from.x, to.z - from.z) > 1.9;
    if (!this.arrows.visible) return;
    if ((this.stale -= delta) < 0) { this.stale = 0.45; this.way = findWay(from, to); }
    const { way } = this;
    // Distances are measured from the player's feet, wherever the last search began.
    let first = 1;
    while (first < way.length - 1 && Math.hypot(way[first].x - from.x, way[first].z - from.z) > Math.hypot(way[first + 1].x - from.x, way[first + 1].z - from.z)) first++;
    const line = [from, ...way.slice(first)];
    const gone = [0];
    for (let i = 1; i < line.length; i++) gone.push(gone[i - 1] + Math.hypot(line[i].x - line[i - 1].x, line[i].z - line[i - 1].z));
    const end = gone[gone.length - 1];
    let n = 0;
    for (let i = 0; i < COUNT; i++) {
      const d = 0.9 + i * SPACING + ((time * 0.7) % SPACING);
      if (d > end - 0.3) break;
      let k = 1;
      while (k < line.length - 1 && gone[k] < d) k++;
      const t = (d - gone[k - 1]) / (gone[k] - gone[k - 1] || 1);
      const [a, b] = [line[k - 1], line[k]];
      PLACE.set(a.x + (b.x - a.x) * t, 0, a.z + (b.z - a.z) * t);
      PLACE.y = Math.max(floorHeight(PLACE), -0.4) + 0.08;
      // They grow in by the player's feet and shrink away at the far end, and never blink.
      const size = Math.max(0.001, Math.min(1, (d - 0.9) * 2.2, (0.9 + COUNT * SPACING - d) * 1.1, (end - 0.3 - d) * 2.5));
      this.arrows.setMatrixAt(n++, MATRIX.compose(PLACE, TURN.setFromAxisAngle(UP, Math.atan2(b.x - a.x, b.z - a.z)), SIZE.setScalar(size)));
    }
    this.arrows.count = n;
    this.arrows.instanceMatrix.needsUpdate = true;
  }
}
const UP = new Vector3(0, 1, 0);
const MATRIX = new Matrix4();
const PLACE = new Vector3();
const TURN = new Quaternion();
const SIZE = new Vector3();

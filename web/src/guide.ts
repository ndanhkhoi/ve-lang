import { BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Euler, Float32BufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, type Scene, Vector3 } from 'three';
import { clock } from './clock';
import { canStand, floorHeight, WORLD, type Point, WATER_LEVEL } from './layout';

const CELL = 0.5;
const [COLUMNS, ROWS] = [Math.ceil((WORLD.x1 - WORLD.x0) / CELL) + 1, Math.ceil((WORLD.z1 - WORLD.z0) / CELL) + 1];
/** Petals on their way to the goal, and petals circling over it. */
const STREAM = 30;
const CROWN = 10;
/** How far ahead of the player the stream reaches, in metres. */
const REACH = 6.4;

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

/** The shortest dry way between two places, over the bridges; through a ditch only when there is no other. */
export function findWay(from: Point, to: Point): Point[] {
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
  // Rounded corners: the petals should flow like a path, not step like a grid.
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 1; i < way.length - 1; i++) {
      const p = { x: (way[i - 1].x + way[i].x * 2 + way[i + 1].x) / 4, z: (way[i - 1].z + way[i].z * 2 + way[i + 1].z) / 4 };
      // Not so round that the path leaves the bridge.
      if (canStand(p) && floorHeight(p) > Math.min(WATER_LEVEL, floorHeight(way[i]) - 0.01)) way[i] = p;
    }
  }
  return way;
}

/** One petal of bông điên điển: a little cupped leaf shape, pointing along z. */
function petal(): BufferGeometry {
  const rim = [[0, -0.5], [0.24, -0.2], [0.3, 0.12], [0.16, 0.42], [0, 0.5], [-0.16, 0.42], [-0.3, 0.12], [-0.24, -0.2]];
  const points = [0, -0.07, 0, ...rim.flatMap(([x, z]) => [x, 0.9 * (x * x + z * z * 0.4), z])];
  const shade = [1, 0.62, 0.05, ...rim.flatMap(([, z]) => (z < -0.3 ? [0.9, 0.38, 0.02] : [1, 0.78, 0.07]))];
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(shade, 3));
  geometry.setIndex(rim.flatMap((_, i) => [0, 1 + i, 1 + ((i + 1) % rim.length)]));
  return geometry;
}

/** Yellow petals that drift low over the ground towards what has to be done next, and circle over it. */
export class Guide {
  private petals: InstancedMesh<BufferGeometry, MeshBasicMaterial>;
  private way: Point[] = [];
  private stale = 0;
  private bright = new Color();
  /** How bright the petals are; they calm down after dark. */
  set dim(amount: number) { this.petals.material.color.copy(this.bright.setScalar(amount)); }

  constructor(scene: Scene) {
    this.petals = new InstancedMesh(petal(), new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, fog: false, toneMapped: false }), STREAM + CROWN);
    this.petals.instanceMatrix.setUsage(DynamicDrawUsage);
    this.petals.frustumCulled = false;
    scene.add(this.petals);
  }

  /** `to` is null when there is nothing to point at, or the player turned the guide off. */
  update(delta: number, from: Point, to: (Point & { high: number }) | null): void {
    this.petals.visible = to !== null;
    if (!to) { this.stale = 0; return; }
    const time = clock.value;
    let n = 0;
    const put = (x: number, y: number, z: number, heading: number, tumble: number, size: number) => {
      if (size > 0.01) this.petals.setMatrixAt(n++, MATRIX.compose(PLACE.set(x, y, z), TURN.setFromEuler(EULER.set(Math.sin(tumble) * 0.7, heading, Math.cos(tumble * 0.8) * 0.8, 'YXZ')), SIZE.setScalar(size)));
    };
    const top = floorHeight(to) + to.high;
    for (let i = 0; i < CROWN; i++) {
      const turn = (i / CROWN) * Math.PI * 2 + time * 1.15;
      put(to.x + Math.cos(turn) * 0.32, top + 0.06 * Math.sin(time * 2.2 + i * 1.9), to.z + Math.sin(turn) * 0.32, -turn, time * 1.6 + i, 0.17);
    }
    if (Math.hypot(to.x - from.x, to.z - from.z) > 1.9) {
      if ((this.stale -= delta) < 0) { this.stale = 0.45; this.way = findWay(from, to); }
      this.stream(from, put, time);
    }
    this.petals.count = n;
    this.petals.instanceMatrix.needsUpdate = true;
  }

  private stream(from: Point, put: (x: number, y: number, z: number, heading: number, tumble: number, size: number) => void, time: number): void {
    const { way } = this;
    // Distances are measured from the player's feet, wherever the last search began.
    let first = 1;
    while (first < way.length - 1 && Math.hypot(way[first].x - from.x, way[first].z - from.z) > Math.hypot(way[first + 1].x - from.x, way[first + 1].z - from.z)) first++;
    const line = [from, ...way.slice(first)];
    const gone = [0];
    for (let i = 1; i < line.length; i++) gone.push(gone[i - 1] + Math.hypot(line[i].x - line[i - 1].x, line[i].z - line[i - 1].z));
    const reach = Math.min(REACH, gone[gone.length - 1]);
    for (let i = 0; i < STREAM; i++) {
      // Every petal has its own lane, pace and height, so they travel as a loose flock.
      const own = (i * 0.618) % 1;
      const d = 0.7 + ((i / STREAM) * (REACH - 0.7) + time * (1.15 + 0.25 * own)) % (REACH - 0.7);
      if (d > reach) continue;
      let k = 1;
      while (k < line.length - 1 && gone[k] < d) k++;
      const t = (d - gone[k - 1]) / (gone[k] - gone[k - 1] || 1);
      const [a, b] = [line[k - 1], line[k]];
      const heading = Math.atan2(b.x - a.x, b.z - a.z);
      const aside = (own - 0.5) * 0.66 + 0.07 * Math.sin(time * 1.7 + i * 2.1);
      const p = { x: a.x + (b.x - a.x) * t + Math.cos(heading) * aside, z: a.z + (b.z - a.z) * t - Math.sin(heading) * aside };
      const ends = Math.min(1, (d - 0.7) * 1.8, (reach - d) * 1.4);
      put(p.x, Math.max(floorHeight(p), -0.4) + 0.1 + 0.09 * (1 + Math.sin(time * 2.3 + i * 1.3)), p.z, heading, time * 2 + i * 1.7, (0.2 + 0.08 * ((i * 0.37) % 1)) * ends);
    }
  }
}
const MATRIX = new Matrix4();
const PLACE = new Vector3();
const TURN = new Quaternion();
const EULER = new Euler();
const SIZE = new Vector3();

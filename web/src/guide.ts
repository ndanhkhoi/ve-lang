import { CanvasTexture, DynamicDrawUsage, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry, Quaternion, type Scene, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from 'three';
import { clock } from './clock';
import { canStand, floorHeight, WORLD, type Point, WATER_LEVEL } from './layout';

const CELL = 0.5;
const [COLUMNS, ROWS] = [Math.ceil((WORLD.x1 - WORLD.x0) / CELL) + 1, Math.ceil((WORLD.z1 - WORLD.z0) / CELL) + 1];
const SPACING = 0.85;
const COUNT = 8;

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

/** A line drawn as soft cream light on a clear square of 128. */
function glow(line: (c: CanvasRenderingContext2D) => void, width: number): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d')!;
  c.lineCap = c.lineJoin = 'round';
  for (const [wide, color] of [[width + 16, '#7a4a1014'], [width + 11, '#7a4a1026'], [width + 6, '#7a4a1050'], [width + 2, '#ffc94d'], [width - 5, '#fff0b8']] as const) {
    c.beginPath();
    line(c);
    c.lineWidth = wide;
    c.strokeStyle = color;
    c.stroke();
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Arrows on the ground that lead to what has to be done next, and one that hangs over it. */
export class Guide {
  private arrows: InstancedMesh;
  private pointer: Sprite;
  private way: Point[] = [];
  private stale = 0;
  /** How bright the arrows are; they calm down after dark. */
  set dim(amount: number) { (this.arrows.material as MeshBasicMaterial).opacity = this.pointer.material.opacity = amount; }

  constructor(scene: Scene) {
    const look = { transparent: true, depthWrite: false, fog: false, toneMapped: false };
    // A slim stroke of light with round ends. The faint warm shade around it keeps it readable on pale earth.
    const stroke = glow((c) => { c.moveTo(34, 76); c.lineTo(64, 50); c.lineTo(94, 76); }, 12);
    this.arrows = new InstancedMesh(new PlaneGeometry(0.72, 0.72).rotateX(-Math.PI / 2).rotateY(Math.PI), new MeshBasicMaterial({ ...look, map: stroke }), COUNT);
    this.arrows.instanceMatrix.setUsage(DynamicDrawUsage);
    this.arrows.frustumCulled = false;
    this.pointer = new Sprite(new SpriteMaterial({ ...look, map: glow((c) => { c.moveTo(40, 52); c.lineTo(64, 76); c.lineTo(88, 52); }, 11) }));
    this.pointer.scale.setScalar(0.42);
    scene.add(this.arrows, this.pointer);
  }

  /** `to` is null when there is nothing to point at, or the player turned the arrows off. */
  update(delta: number, from: Point, to: (Point & { high: number }) | null): void {
    const far = to ? Math.hypot(to.x - from.x, to.z - from.z) : 0;
    this.arrows.visible = this.pointer.visible = to !== null;
    if (!to) { this.stale = 0; return; }
    this.pointer.position.set(to.x, floorHeight(to) + to.high + 0.05 * Math.sin(clock.value * 2.4), to.z);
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

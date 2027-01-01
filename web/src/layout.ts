/** Where everything is. x runs east, z runs south (towards the camera at the start), units are metres. */

export type Point = { x: number; z: number };
type Box = { x0: number; x1: number; z0: number; z1: number };

export const WATER_LEVEL = -0.42;
export const HALF_WIDTH = 9.6;
/** How far from the bank a person can still wade: the garden ditches, not the river. */
const DEEP = 0.85;
export const VILLAGE: Box = { x0: -HALF_WIDTH, x1: HALF_WIDTH, z0: 3, z1: 60 };
const BED_DEPTH = 4.4;
const CANAL = 1.6;
const box = (x0: number, x1: number, z0: number, z1: number): Box => ({ x0, x1, z0, z1 });

export const BEDS: Box[] = [0, 1, 2].map((i) => {
  const front = VILLAGE.z0 - CANAL - i * (BED_DEPTH + CANAL);
  return box(-HALF_WIDTH, HALF_WIDTH, front - BED_DEPTH, front);
});
const FAR_BANKS: Box[] = [box(-200, -17, -200, 200), box(17, 200, -200, 200), box(-200, 200, -200, -23)];

export const PLOTS: Point[] = BEDS.flatMap((bed) =>
  [0.95, -0.85].flatMap((dz) =>
    Array.from({ length: 6 }, (_, column) => ({ x: -3.9 + column * 1.8, z: (bed.z0 + bed.z1) / 2 + dz }))));

export const BRIDGE = { x: -6.5, width: 1.5 };
export const BRIDGE_SPANS = BEDS.map((bed) => ({ z0: bed.z1 - 0.45, z1: bed.z1 + CANAL + 0.45 }));
export const HOUSE = box(1.6, 8, 4.8, 8.4);
export const PORCH = box(1.6, 8, 8.4, 10);
export const DOCK = box(-12.4, -8.8, 8.2, 9.8);
export const START: Point = { x: -0.6, z: 11.6 };

export const SPOTS = {
  home: { x: 4.8, z: 9 },
  ma: { x: 2.2, z: 10.9 },
  ba: { x: 7.6, z: 11 },
  ti: { x: -2.6, z: 7 },
  'bac-ba': { x: -9.2, z: 9 },
} satisfies Record<string, Point>;
export type SpotId = keyof typeof SPOTS;

/** Trees and jars nobody can walk through. */
export const PALMS: Point[] = [
  { x: -8.6, z: 12.6 }, { x: -8.7, z: 5 }, { x: 8.9, z: 3.9 }, { x: 8.7, z: -1 }, { x: -8.8, z: -2.2 },
  { x: 8.8, z: -7.5 }, { x: -8.8, z: -7.9 }, { x: 8.8, z: -13.6 }, { x: -8.6, z: -14.2 },
];
export const JARS: Point[] = [{ x: 0.9, z: 7.9 }, { x: 0.8, z: 6.8 }];
const ROUND: (Point & { r: number })[] = [
  ...PALMS.map((p) => ({ ...p, r: 0.35 })),
  ...JARS.map((p) => ({ ...p, r: 0.5 })),
  ...(['ma', 'ba', 'ti', 'bac-ba'] as const).map((id) => ({ ...SPOTS[id], r: 0.4 })),
];

/** Where something may be lying around in the morning. Coconuts need a palm, flowers need the bank. */
export const FORAGE_PLACES: Point[] = [
  { x: -7.5, z: 12.9 }, { x: 6.2, z: 3.6 }, { x: -7.7, z: -2.2 }, { x: 7.6, z: -1.7 }, { x: 7.7, z: -8.2 }, { x: -7.7, z: -8.5 }, { x: 7.6, z: -13.9 }, { x: 2.9, z: 13.2 },
];

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);
export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

function inside(b: Box, p: Point, margin = 0): boolean {
  return p.x >= b.x0 + margin && p.x <= b.x1 - margin && p.z >= b.z0 + margin && p.z <= b.z1 - margin;
}

/** Distance to the edge of a box: negative inside it. */
function edge(b: Box, p: Point): number {
  const dx = Math.max(b.x0 - p.x, p.x - b.x1);
  const dz = Math.max(b.z0 - p.z, p.z - b.z1);
  return Math.min(Math.max(dx, dz), 0) + Math.hypot(Math.max(dx, 0), Math.max(dz, 0));
}

/** Distance to the nearest shore: negative on land. */
export function shore(p: Point): number {
  const wobble = 0.12 * Math.sin(p.x * 1.7 + p.z * 0.6) + 0.1 * Math.sin(p.z * 2.1 - p.x * 0.8);
  const near = Math.min(...[VILLAGE, ...BEDS].map((b) => edge(b, p)));
  const far = Math.min(...FAR_BANKS.map((b) => edge(b, p))) + 6 * wobble;
  return Math.min(near + wobble * 0.6, far);
}

export function groundHeight(p: Point): number {
  const bumps = 0.025 * Math.sin(p.x * 2.3) * Math.cos(p.z * 1.9);
  return bumps - 1.15 * smoothstep(-0.35, 0.8, shore(p));
}

const onBridge = (p: Point, margin = 0) =>
  Math.abs(p.x - BRIDGE.x) <= BRIDGE.width / 2 - margin && BRIDGE_SPANS.some((s) => p.z >= s.z0 && p.z <= s.z1);

/** Height of whatever a person stands on here. */
export function floorHeight(p: Point): number {
  if (inside(PORCH, p)) return 0.22;
  if (onBridge(p) || inside(DOCK, p)) return 0.1;
  return groundHeight(p);
}

export function canStand(p: Point): boolean {
  if (ROUND.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < c.r)) return false;
  if (edge(HOUSE, p) < 0.3) return false;
  if (onBridge(p, 0.15) || inside(DOCK, p, 0.2)) return true;
  if (p.z > 14 || Math.abs(p.x) > HALF_WIDTH + 0.5 || p.z < BEDS[2].z0 - 0.5) return false;
  return shore(p) < DEEP;
}

/** How deep the water is for somebody standing here; 0 on dry ground. */
export const wading = (p: Point, level = WATER_LEVEL) => Math.max(0, level - floorHeight(p));

/** Moves as far as the ground allows, sliding along whatever is in the way. */
export function walk(from: Point, dx: number, dz: number): Point {
  const tries = [{ x: from.x + dx, z: from.z + dz }, { x: from.x + dx, z: from.z }, { x: from.x, z: from.z + dz }];
  const height = floorHeight(from);
  // Nobody climbs straight out of the canal onto a bridge.
  return tries.find((p) => canStand(p) && Math.abs(floorHeight(p) - height) < 0.4) ?? from;
}

/** True where the walls of the house would fill the camera's view. */
export const inHouse = (p: Point) => inside(HOUSE, p, -0.35);
/** Under the thatch a camera has to stay low. */
export const underRoof = (p: Point) => inside({ ...PORCH, z0: HOUSE.z0 }, p, -0.9);

/** Where everything is. x runs east, z runs south (towards the camera at the start), units are metres. */

import type { DecorId } from '../rules/hamlet';

export type Point = { x: number; z: number };
type Box = { x0: number; x1: number; z0: number; z1: number };

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/** The river's middle level; banks and bridges are measured from it. */
export const WATER_LEVEL = -0.42;
/** Where the surface is right now: it rises and falls with the tide. */
export const water = { level: WATER_LEVEL };
export const HALF_WIDTH = 9.6;
/** How far from the bank a person can still wade: the garden ditches, not the river. */
const DEEP = 0.85;
export const VILLAGE: Box = { x0: -HALF_WIDTH, x1: HALF_WIDTH, z0: 3, z1: 16 };
const BED_DEPTH = 4.4;
const CANAL = 1.6;
const box = (x0: number, x1: number, z0: number, z1: number): Box => ({ x0, x1, z0, z1 });

export const BEDS: Box[] = [0, 1, 2].map((i) => {
  const front = VILLAGE.z0 - CANAL - i * (BED_DEPTH + CANAL);
  return box(-HALF_WIDTH, HALF_WIDTH, front - BED_DEPTH, front);
});
/** The hamlet's land along the lane, south of our yard; both river arms end at it. */
const HAMLET: Box = box(-200, 200, 15, 200);
/** Lộ đan: the concrete lane every house in the hamlet opens onto. */
export const LANE: Box = box(-78, 78, 17, 18.5);
/** How far the world goes that can be walked. */
export const WORLD: Box = box(-72, 74, BEDS[2].z0 - 0.5, 26.5);
/** The rice fields east of the hamlet: squares of water and rice between low walls of earth people walk on. */
export const FIELDS: Box = box(32, 74, -8, 26.5);
const FIELD = { w: 10.4, d: 8.4 };
/** The big river in the west, with the morning market along its bank. */
const RIVER_EAST = -34;
/** The canal from behind the garden to the big river: the way out for a boat. Dug well into the water at both ends, so that no bar is left at its mouths. */
export const CANAL_WEST: Box = box(RIVER_EAST - 7, -11, -21.9, -15.5);
/** Rừng tràm: a flooded forest north of the big river, all water between its trunks. */
export const FOREST: Box = box(-90, -38, -74, -27);
/** The mouth through which boats slip into it. */
export const FOREST_MOUTH: Box = box(-62, -52, -30, -20);
const OPEN_WATER: Box[] = [CANAL_WEST, FOREST, FOREST_MOUTH];
const FAR_BANKS: Box[] = [box(RIVER_EAST, -17, -200, 200), box(17, 200, -200, 200), box(-200, 200, -200, -23)];
/** Little islands in the forest, where lotus and bees are. */
export const ISLETS: (Point & { r: number })[] = [{ x: -48, z: -38, r: 3.4 }, { x: -72, z: -44, r: 4.2 }, { x: -58, z: -58, r: 4.6 }, { x: -82, z: -62, r: 3.2 }];

/** Rows of plots, evenly spaced: along the beds, two more at the east end of each, and bà Bảy's field across the lane. See rules/land.ts for the order. */
const APART = 1.8;
const ROWS = BEDS.flatMap((bed) => [APART / 2, -APART / 2].map((dz) => (bed.z0 + bed.z1) / 2 + dz));
const row = (x: number, z: number): Point[] => Array.from({ length: 6 }, (_, column) => ({ x: x + column * APART, z }));
export const PLOTS: Point[] = [...ROWS.flatMap((z) => row(-3.9, z)), ...ROWS.map((z) => ({ x: -3.9 + 6 * APART, z })), ...[22.3, 24.1].flatMap((z) => row(-4.5, z))];

export const BRIDGE = { x: -6.5, width: 1.5 };
export const BRIDGE_SPANS = BEDS.map((bed) => ({ z0: bed.z1 - 0.45, z1: bed.z1 + CANAL + 0.45 }));
export const HOUSE = box(1.6, 8, 4.8, 8.4);
export const PORCH = box(1.6, 8, 8.4, 10);
export const PORCH_FLOOR = 0.31;
/** Garlic and maize hung up to dry under the front eave. */
export const DRYING: (Point & { kind: 'garlic' | 'corn' })[] = [[HOUSE.x0 + 0.72, 'garlic'], [HOUSE.x0 + 1.04, 'garlic'], [HOUSE.x1 - 0.5, 'corn'], [HOUSE.x1 - 0.86, 'corn'], [HOUSE.x1 - 1.22, 'corn']].map(([x, kind]) => ({ x: x as number, z: PORCH.z1 - 0.16, kind: kind as 'garlic' | 'corn' }));
export const DRYING_HIGH = 1.72;
/** Brick steps up to the porch, the upper one first. */
export const STEPS = [{ ...box(4, 5.6, 10, 10.34), y: 0.2 }, { ...box(3.85, 5.75, 10.34, 10.68), y: 0.1 }];
/** Chái bếp: the lean-to kitchen on the west side. */
export const KITCHEN = box(-0.5, 1.55, 4.8, 6.9);
/** The porch post the far end of the hammock is tied to. */
export const HAMMOCK: Point = { x: 5.95, z: 9.84 };
export const TEA: Point = { x: 6.55, z: 8.95 };
/** Cầu khỉ: a single log over the eastern arm, with a handrail. Together with the lane it closes a loop. */
export const LOG_BRIDGE = { z: 7.2, x0: 8.9, x1: 18.2, width: 0.66 };
/** Neighbours' houses by the lane. `turn` is a half turn for a porch that faces north. */
export const NEIGHBOURS = {
  tin: { x: -22, z: 25.6, w: 7, d: 9.3 },
  thatch: { x: 23.6, z: 24.2, w: 6.4, d: 5.2 },
  river: { x: -19.4, z: 0.3, w: 9, d: 7 },
};
/** Everything with walls: nobody walks through, and the camera stays outside. */
export const WALLS: Box[] = [HOUSE, KITCHEN, ...Object.values(NEIGHBOURS).map(({ x, z, w, d }) => box(x - w / 2, x + w / 2, z - d / 2, z + d / 2))];
/** The plank bed and the tea table on the porch. */
const FURNITURE: Box[] = [box(HOUSE.x0 + 0.35, HOUSE.x0 + 2, 8.6, 9.2), box(TEA.x - 0.85, TEA.x + 0.85, TEA.z - 0.3, TEA.z + 0.3)];
/** Where a person can go, as far as the water allows. */
const ROOM: Box[] = [box(-HALF_WIDTH - 0.5, HALF_WIDTH + 0.5, BEDS[2].z0 - 0.5, 15.5), box(WORLD.x0, WORLD.x1, 14.5, WORLD.z1), box(16.5, 32.5, 3, 15.5), FIELDS];
/** Bamboo fences where the hamlet ends and other people's land begins. */
export const FENCES: [Point, Point][] = [
  [{ x: WORLD.x0 - 0.4, z: 14.6 }, { x: WORLD.x0 - 0.4, z: 27 }], [{ x: WORLD.x0 - 0.4, z: 27 }, { x: -25.8, z: 27 }], [{ x: -18.2, z: 27 }, { x: 31, z: 27 }], [{ x: 31.6, z: 2.6 }, { x: 17.6, z: 2.6 }],
];
/** Why nobody goes further here: too deep, or the end of the hamlet. */
export const whyNot = (p: Point): 'deep' | 'edge' | null => (canStand(p) ? null : !ROOM.some((b) => inside(b, p)) && shore(p) < 0 ? 'edge' : shore(p) >= DEEP ? 'deep' : null);
/** Bàn thông thiên: the small altar to heaven in front of each house. */
export const ALTARS: Point[] = [{ x: -4.6, z: 13.2 }, { x: -16.6, z: 20.6 }, { x: 19.2, z: 20.4 }, { x: -18.6, z: 5.2 }];
/** The morning market on the lane, across from where the goods boats lie in the big river. */
export const STALLS: Point[] = [{ x: -43.9, z: 21.4 }, { x: -48.9, z: 21.7 }, { x: -57.4, z: 21.4 }];
/** Stalls under striped tarpaulin, and the fish seller's basins on the ground. */
export const TARPS: (Point & { turn: number })[] = [{ x: -53.2, z: 21.5, turn: 0.05 }, { x: -62.2, z: 21.6, turn: -0.08 }];
export const BASINS: Point = { x: -38, z: 20.7 };
/** Delivery bicycles on their stands. */
export const BICYCLES: (Point & { turn: number })[] = [{ x: -40.9, z: 20.9, turn: 1.2 }, { x: -20, z: 20.6, turn: 2.4 }];
/** Who sells at the market: where they stand and which way they look. */
export const SELLERS: (Point & { file: string; turn: number; y?: number })[] = [
  { file: 'v-chi', x: STALLS[0].x + 0.1, z: STALLS[0].z + 0.1, turn: Math.PI, y: 0.02 }, { file: 'v-anh', x: -45.6, z: 16.5, turn: 0.2 },
];
export const MARKET_BOATS: (Point & { turn: number; file: 'ghe-cho' | 'ghe-khom' | 'xuong-hu-tieu' })[] = [
  { x: -48.6, z: 13.1, turn: 1.63, file: 'ghe-khom' }, { x: -54.8, z: 13.6, turn: 1.2, file: 'xuong-hu-tieu' }, { x: -46, z: 7.2, turn: -1.4, file: 'ghe-cho' }, { x: -58.5, z: 9.4, turn: 1.97, file: 'ghe-khom' },
];
/** Straw for the hens to lay in, and the two crocks by the kitchen. */
export const NEST: Point = { x: -7.3, z: 10.9 };
export const CROCK_PLACES: Point[] = [{ x: -0.3, z: 7.15 }, { x: 0.32, z: 7.15 }, { x: -1.56, z: 7.3 }, { x: -1.56, z: 6.66 }];
export const COOKING: Point = { x: 0.02, z: 7.75 };
/** Dì Tư's coffee hut, the boat ông Năm is building, and bà Bảy's cake table. */
export const CAFE: Point = { x: -31.6, z: 23 };
export const SLIP: Point = { x: -30.9, z: 15.75 };
export const CAKES: Point = { x: -51.1, z: 19.5 };
export const HAYSTACK: Point = { x: -14.6, z: 22.6 };
/** The neighbour's buffalo, tied in the grass beside the rice field. */
export const BUFFALO = { x: 29.4, z: 13.2, turn: 2.5 };
export const COOP: Point = { x: 16.4, z: 22.4 };
export const POLES: Point[] = [-67.5, -54, -35.4, -27, -13.5, 3.2, 13.5, 27, 40.5, 54, 67.5].map((x) => ({ x, z: x < -36 && x > -60 ? 15.7 : 19.3 }));
/** The hibiscus hedge that lines the lane, with a gap at every gate. Its stems hold people back; only the outer twigs give way. */
export const HEDGE: Point[] = Array.from({ length: 72 }, (_, i) => ({ x: -29 + i * 0.82, z: 20.05 })).concat(Array.from({ length: 22 }, (_, i) => ({ x: -9.2 + i * 0.86, z: 15.95 })))
  .filter((p) => [0, -22, 23.6, -4.6].every((gate) => Math.abs(p.x - gate) > 1.7));
/** The clothes line by the landing and the luffa trellis by the bridge. */
export const CLOTHES: Point = { x: -8.5, z: 13.2 };
export const TRELLIS: Point = { x: -3.3, z: 4.7 };
/** Trunks of the fruit garden between the houses. */
export const ORCHARD: Point[] = [{ x: -8.5, z: 22.5 }, { x: -15.6, z: 24.4 }, { x: 15.2, z: 24.2 }, { x: 7.4, z: 24.9 }, { x: 10.2, z: 22.4 }, { x: 20, z: 12 }, { x: 25.5, z: 10.5 }, { x: 22, z: 6 }, { x: 27, z: 5 }];
export const DOCK = box(-14.2, -8.8, 8.2, 9.8);
/** Bác Ba's goods boat lies at the market, on the big river, the nearest one to our house. */
export const GOODS_BOAT = { x: -40.5, z: 12.9, turn: 1.62 };
export const START: Point = { x: -0.6, z: 11.6 };

export const SPOTS = {
  home: { x: 4.8, z: 9 },
  ma: { x: 2.95, z: 9.34 },
  ba: { x: 6.95, z: 9.8 },
  ti: { x: -2.6, z: 7 },
  // On the bank, where his customers stand; he himself is aboard.
  'bac-ba': { x: -40.4, z: 15.3 },
} satisfies Record<string, Point>;
export type SpotId = keyof typeof SPOTS;

/** Where bought things stand in the yard, and how much room they take. */
export const DECOR_SPOTS: Record<DecorId, Point & { r: number; turn: number }> = {
  'd-sen': { x: 1.3, z: 11.1, r: 0.5, turn: 0 }, 'd-long-den': { x: 8.5, z: 11.4, r: 0.25, turn: -0.4 }, 'd-bong-giay': { x: -7.2, z: 14.2, r: 0.6, turn: 0.4 },
  'd-ban-da': { x: 4.6, z: 14, r: 1.15, turn: 0.2 }, mai: { x: 7.9, z: 13.3, r: 0.5, turn: 0 }, 'd-non-bo': { x: 0.9, z: 14.9, r: 0.75, turn: -0.3 },
};
/** What the player has put up so far; `World` keeps it up to date. */
export const placed: (Point & { r: number })[] = [];

/** Trees and jars nobody can walk through. */
export const PALMS: Point[] = [
  { x: -8.6, z: 12.6 }, { x: -8.7, z: 5 }, { x: 8.9, z: 3.9 }, { x: 8.7, z: -1 }, { x: -8.8, z: -2.2 },
  { x: 7.6, z: 15.9 }, { x: -7.8, z: 15.8 }, { x: 18.6, z: 10.4 }, { x: 19.2, z: 15.2 }, { x: -18.6, z: 20.3 }, { x: 8.8, z: -7.5 }, { x: -8.8, z: -7.9 }, { x: 8.8, z: -13.6 }, { x: -8.6, z: -14.2 },
];
export const JARS: Point[] = [{ x: 1.02, z: 7.35 }, { x: 1.02, z: 8.06 }, { x: 1.02, z: 8.77 }, { x: 1.02, z: 9.48 }, { x: -0.95, z: 7.15 }, { x: -0.95, z: 6.45 },
  { x: -17.5, z: 22.6 }, { x: -17.5, z: 23.5 }, { x: 27.5, z: 22.9 }, { x: 27.5, z: 23.8 }, { x: -20.4, z: 4.9 }, { x: -21.3, z: 5 }];
const ROUND: (Point & { r: number })[] = [
  ...PALMS.map((p) => ({ ...p, r: 0.35 })),
  ...JARS.map((p) => ({ ...p, r: 0.46 })), ...CROCK_PLACES.map((p) => ({ ...p, r: 0.37 })), { ...NEST, r: 0.34 }, ...POLES.map((p) => ({ ...p, r: 0.28 })), ...ORCHARD.map((p) => ({ ...p, r: 0.42 })),
  ...[-1.25, 1.25].map((d) => ({ x: CLOTHES.x, z: CLOTHES.z + d, r: 0.25 })), { ...CLOTHES, r: 0.45 }, ...[[-1, -0.6], [1, -0.6], [-1, 0.6], [1, 0.6]].map(([dx, dz]) => ({ x: TRELLIS.x + dx, z: TRELLIS.z + dz, r: 0.22 })),
  ...ALTARS.map((p) => ({ ...p, r: 0.45 })), ...HEDGE.map((p) => ({ ...p, r: 1.1 })), ...STALLS.map((p) => ({ ...p, r: 1.6 })), ...TARPS.map((p) => ({ x: p.x, z: p.z, r: 1.3 })), { ...BASINS, r: 0.8 }, ...BICYCLES.flatMap((p) => [-0.5, 0.4].map((d) => ({ x: p.x + d * Math.cos(p.turn), z: p.z - d * Math.sin(p.turn), r: 0.42 }))), { ...HAYSTACK, r: 1.75 }, { ...COOP, r: 1.1 }, ...[-2.3, 0, 2.3].flatMap((dx) => [-1.45, 1.45].map((dz) => ({ x: CAFE.x + dx, z: CAFE.z + dz, r: 0.2 }))), ...[0.75, 1.25, 1.75].map((dx) => ({ x: CAFE.x + dx, z: CAFE.z + 0.35, r: 0.5 })), { x: CAFE.x + 1.2, z: CAFE.z - 2, r: 0.5 }, ...[-1.3, -0.45, 0.45, 1.3].map((dx) => ({ x: SLIP.x + dx, z: SLIP.z, r: 0.62 })), ...[-0.5, 0, 0.5, 1.1].map((dx) => ({ x: CAKES.x + dx, z: CAKES.z, r: 0.45 })), ...[-0.6, 0.1, 0.8].map((d) => ({ x: BUFFALO.x + d * Math.cos(BUFFALO.turn), z: BUFFALO.z - d * Math.sin(BUFFALO.turn), r: 0.55 })),
];

/** Good places to sit with a rod, and which way the water lies. */
export const ANGLING: (Point & { face: number })[] = [
  { x: -10.8, z: 9.5, face: 0 }, { x: 9.2, z: 10.4, face: Math.PI / 2 }, { x: 2, z: -15.3, face: Math.PI }, { x: 13.2, z: 15.4, face: Math.PI },
];
/** Where a set hook or a net can stand overnight; each is in the water, an arm's length from the bank. */
export const TRAPS: Point[] = [{ x: 3.2, z: 2.2 }, { x: 5.6, z: -3.8 }, { x: -1.6, z: -9.8 }, { x: -13.4, z: 14.6 }];

/** What stands on the ground heavily enough to darken it. */
export const CONTACTS: (Point & { r: number })[] = [
  ...PALMS.map((p) => ({ ...p, r: 0.6 })), ...JARS.map((p) => ({ ...p, r: 0.56 })), ...CROCK_PLACES.map((p) => ({ ...p, r: 0.36 })), { ...NEST, r: 0.5 }, ...POLES.map((p) => ({ ...p, r: 0.4 })), ...ORCHARD.map((p) => ({ ...p, r: 0.75 })),
  ...ALTARS.map((p) => ({ ...p, r: 0.4 })), { ...CAFE, r: 2.9 }, { ...CAKES, r: 1.2 }, { ...SLIP, r: 1.5 }, ...STALLS.map((p) => ({ ...p, r: 2 })), ...TARPS.map((p) => ({ x: p.x, z: p.z, r: 1.6 })), { ...BASINS, r: 1.1 }, ...BICYCLES.map((p) => ({ x: p.x, z: p.z, r: 0.7 })), { ...HAYSTACK, r: 2.3 }, { ...COOP, r: 1.5 }, { ...TEA, r: 0.62 }, { x: TEA.x + 0.68, z: TEA.z + 0.04, r: 0.3 }, { x: TEA.x - 0.66, z: TEA.z + 0.1, r: 0.3 },
  ...[2.1, 2.75, 3.45].map((x) => ({ x, z: 8.99, r: 0.62 })), { x: HOUSE.x0 + 0.75, z: PORCH.z1 + 0.42, r: 0.3 }, { x: HOUSE.x0 + 1.35, z: PORCH.z1 + 0.4, r: 0.24 }, { x: HOUSE.x1 - 0.25, z: PORCH.z1 + 0.42, r: 0.3 }, { x: HOUSE.x1 - 0.85, z: PORCH.z1 + 0.36, r: 0.24 },
  ...[1.65, 3.75, 5.85, 7.95].map((x) => ({ x, z: PORCH.z1 - 0.16, r: 0.26 })),
];

/** Where something may be lying around in the morning. Coconuts need a palm, flowers need the bank. */
export const FORAGE_PLACES: Point[] = [
  { x: -7.5, z: 12.9 }, { x: 6.2, z: 3.6 }, { x: -7.7, z: -2.2 }, { x: 7.6, z: -1.7 }, { x: 7.7, z: -8.2 }, { x: -7.7, z: -8.5 }, { x: 7.6, z: -13.9 }, { x: 2.9, z: 13.2 },
  // On the walls between the rice fields, and beside the haystack.
  { x: 36.5, z: 8.8 }, { x: 42.4, z: 12.5 }, { x: 47.5, z: 8.8 }, { x: -12.5, z: 22.3 },
];

export const smoothstep = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function inside(b: Box, p: Point, margin = 0): boolean {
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
  // Banks dug by hand have slumped here and grown out there.
  const slump = 0.1 * Math.sin(p.x * 3.3 + 1.2 * Math.sin(p.x * 0.9)) + 0.07 * Math.sin(p.x * 6.1 + p.z * 2.7);
  const near = Math.min(...[VILLAGE, HAMLET].map((b) => edge(b, p)), Math.min(...BEDS.map((b) => edge(b, p))) + slump);
  // Cut out of the far banks: canals and the flooded forest.
  const cut = Math.max(...OPEN_WATER.map((b) => -edge(b, p)));
  const islet = Math.min(...ISLETS.map((i) => Math.hypot(i.x - p.x, i.z - p.z) - i.r));
  const far = Math.min(Math.max(Math.min(...FAR_BANKS.map((b) => edge(b, p))), cut), islet) + 6 * wobble;
  return Math.min(near + wobble * 0.6, far);
}

/** On the planks beside bác Ba's boat. */

/** In the rice fields: how far inside a flooded square, in metres; negative on the walls between them and outside. */
export function paddy(p: Point): number {
  if (p.x < FIELDS.x0 || p.z > LANE.z0 - 1.2 && p.z < LANE.z1 + 1.2) return -1;
  const wobble = 0.16 * Math.sin(p.x * 0.9 + p.z * 0.4) + 0.12 * Math.sin(p.z * 1.3);
  const u = ((((p.x - FIELDS.x0) % FIELD.w) + FIELD.w) % FIELD.w);
  const v = ((((p.z - FIELDS.z0) % FIELD.d) + FIELD.d) % FIELD.d);
  const inner = Math.min(u, FIELD.w - u, v, FIELD.d - v) - 0.62 + wobble * 0.5;
  return Math.min(inner, p.x - FIELDS.x0 - 0.5, Math.abs(p.z - (LANE.z0 + LANE.z1) / 2) - 2);
}
/** Lilies float in the field beside the wall, within reach of somebody standing on it. */
export function lilyBeside(p: Point): Point {
  const around = Array.from({ length: 32 }, (_, k) => ({ x: p.x + Math.cos(k * 0.196) * 1.1, z: p.z + Math.sin(k * 0.196) * 1.1 }));
  return around.reduce((best, q) => (paddy(q) > paddy(best) ? q : best));
}
/** Each square stands at its own point of the season: 0 just planted, 1 green, 2 ripe. */
export function season(p: Point): 0 | 1 | 2 {
  const [i, j] = [Math.floor((p.x - FIELDS.x0) / FIELD.w), Math.floor((p.z - FIELDS.z0) / FIELD.d)];
  return ([2, 2, 1, 2, 0, 2, 1, 2, 2, 1, 2, 0] as const)[(((i * 5 + j * 7) % 12) + 12) % 12];
}
/** The water in the squares lies higher than the river. */
export const PADDY_LEVEL = -0.1;

export function groundHeight(p: Point): number {
  const bumps = 0.025 * Math.sin(p.x * 2.3) * Math.cos(p.z * 1.9);
  if (p.x > FIELDS.x0) return bumps * 0.5 + 0.06 - 0.3 * smoothstep(-0.25, 0.2, paddy(p));
  return bumps - 0.96 * smoothstep(-0.5, 1, shore(p));
}

const onBridge = (p: Point, margin = 0) =>
  Math.abs(p.x - BRIDGE.x) <= BRIDGE.width / 2 - margin && BRIDGE_SPANS.some((s) => p.z >= s.z0 && p.z <= s.z1);

const onLog = (p: Point, margin = 0) => Math.abs(p.z - LOG_BRIDGE.z) <= LOG_BRIDGE.width / 2 - margin && p.x >= LOG_BRIDGE.x0 && p.x <= LOG_BRIDGE.x1;
/** The log rises a little towards the middle of the river. */
export const logHeight = (x: number) => 0.06 + 0.42 * Math.sin(Math.PI * clamp((x - LOG_BRIDGE.x0) / (LOG_BRIDGE.x1 - LOG_BRIDGE.x0), 0, 1));

/** On the log every step lands on its middle; anywhere else the point stays as it is. */
export const centred = (p: Point, amount: number): Point => (onLog(p) ? { x: p.x, z: p.z + (LOG_BRIDGE.z - p.z) * amount } : p);
export const balancing = (p: Point) => onLog(p) && p.x > LOG_BRIDGE.x0 + 0.5 && p.x < LOG_BRIDGE.x1 - 0.5;

export const onLane = (p: Point) => inside(LANE, p);
/** The top of the concrete lane; it climbs a little onto the walls of the rice fields. */
export const laneTop = (x: number) => 0.055 + 0.06 * smoothstep(29, 33, x);

/** Height of whatever a person stands on here. */
export function floorHeight(p: Point): number {
  if (inside(PORCH, p, -0.12)) return PORCH_FLOOR;
  const step = STEPS.find((s) => inside(s, p));
  if (step) return step.y;
  if (onLog(p)) return logHeight(p.x);
  if (onBridge(p) || inside(DOCK, p)) return 0.1;
  if (inside(LANE, p)) return laneTop(p.x);
  return groundHeight(p);
}

/** Where Tí plays, and where he goes when it rains or gets dark: the porch, beside the steps. */
const TI_PLACES = { out: { x: -2.6, z: 7 }, in: { x: 5.95, z: 9.72 } };
/** Sends Tí out or in; true if he has to move for it. */
export function callTi(inside_: boolean): boolean {
  const to = TI_PLACES[inside_ ? 'in' : 'out'];
  if (SPOTS.ti.x === to.x) return false;
  Object.assign(SPOTS.ti, to);
  return true;
}

export function canStand(p: Point): boolean {
  if ((['ma', 'ba', 'ti'] as const).some((id) => Math.hypot(SPOTS[id].x - p.x, SPOTS[id].z - p.z) < 0.4)) return false;
  if (ROUND.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < c.r) || placed.some((c) => Math.hypot(c.x - p.x, c.z - p.z) < c.r)) return false;
  if (WALLS.some((b) => edge(b, p) < 0.3) || FURNITURE.some((b) => edge(b, p) < 0.22)) return false;
  if (onLog(p, 0.05)) return true;
  if (onBridge(p, 0.15) || inside(DOCK, p, 0.2)) return true;
  if (!ROOM.some((b) => inside(b, p))) return false;
  return shore(p) < DEEP;
}

/** How deep the water is for somebody standing here; 0 on dry ground. */
export const wading = (p: Point) => Math.max(0, (p.x > FIELDS.x0 ? PADDY_LEVEL : water.level) - floorHeight(p));

/** Moves as far as the ground allows, sliding along whatever is in the way. */
export function walk(from: Point, dx: number, dz: number): Point {
  // Straight on if possible; otherwise along whatever is in the way, slower the more it turns the step aside.
  const tries = [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.35, -1.35].map((a) => {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    return { x: from.x + (dx * c - dz * s) * c, z: from.z + (dx * s + dz * c) * c };
  });
  const height = floorHeight(from);
  // Nobody climbs straight out of the canal onto a bridge.
  return tries.find((p) => canStand(p) && Math.abs(floorHeight(p) - height) < 0.4) ?? from;
}

/** True where the walls of the house would fill the camera's view. */
export const inHouse = (p: Point) => WALLS.some((b) => inside(b, p, -0.35));
/** Roofs reach out past their walls, above head height. */
const EAVES: Box[] = [box(HOUSE.x0 - 1, HOUSE.x1 + 1, HOUSE.z0 - 1, PORCH.z1 + 1.5), ...WALLS.slice(1).map((b) => box(b.x0 - 1, b.x1 + 1, b.z0 - 1, b.z1 + 1)), ...STALLS.map((p) => box(p.x - 2, p.x + 2, p.z - 1.7, p.z + 1.7))];
/** True where a wall or a roof would stand between a camera at `p`, `y` high, and somebody at `from`. */
export const hidden = (p: Point, y: number, from: Point) => y < 4.6 && (inHouse(p) || (y > 2 && EAVES.some((b) => inside(b, p) && !inside(b, from))));
/** Under the thatch a camera has to stay low. */
export const underRoof = (p: Point) => inside({ ...PORCH, z0: HOUSE.z0 }, p, -0.9);

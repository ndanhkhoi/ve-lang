import { random } from '../gfx/shapes';
import { canStand, DOCK, FOREST, GOODS_BOAT, inside, ISLETS, LOG_BRIDGE, MARKET_BOATS, NEIGHBOURS, type Point, shore, WALLS } from './layout';

/** Where boats go: the arms round the garden, the canal, the big river and the flooded forest. */

/** The player's own boat, tied to the garden bank upstream of bác Ba's, whose long hull closes the arm. `turn` is the way its bow points. */
export const BERTH = { x: -12, z: 7, turn: -Math.PI / 2 };

/** Chợ nổi: goods boats riding at anchor in the middle of the big river. */
export const FLOAT_BOATS: (Point & { turn: number; file: string })[] = [
  { x: -62, z: -8, turn: 0.5, file: 'ghe-bac-ba' }, { x: -69.5, z: -12, turn: 1.9, file: 'ghe-khom' }, { x: -55.5, z: -13.5, turn: -0.5, file: 'ghe-cho' },
  { x: -71, z: -3.5, turn: 2.7, file: 'ghe-cho' }, { x: -64.5, z: -16.5, turn: 0.1, file: 'melon-boat' }, { x: -57, z: -2.5, turn: 1.1, file: 'xuong-hu-tieu' },
];
/** The boat with the best goods; its owner does the talking. */
export const FLOAT_SELLER: Point = FLOAT_BOATS[0];

/** Trunks of the flooded forest, never so close together that a boat could not slip through. */
export const TRUNKS: Point[] = (() => {
  const r = random(211);
  const found: Point[] = [];
  for (let tries = 0; tries < 4000 && found.length < 230; tries++) {
    const p = { x: r(FOREST.x0 - 1, FOREST.x1 + 1), z: r(FOREST.z0 - 1, FOREST.z1 + 1) };
    const mouth = p.x > -63 && p.x < -51 && p.z > -37;
    if (mouth || ISLETS.some((i) => Math.hypot(i.x - p.x, i.z - p.z) < i.r + 1.4) || found.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 3.1)) continue;
    found.push(p);
  }
  return found;
})();

/** Lotus beds round the islets and bees in the trees beside them; see `wildOn` for what is there today. */
export const WILD_PLACES: Point[] = ISLETS.flatMap((i, k) => [0.6 + k, 3.4 + k].map((a) => ({ x: i.x + Math.cos(a) * (i.r + 1), z: i.z + Math.sin(a) * (i.r + 1) })));

/** The neighbours' small boats, tied close to the banks so that others can pass. */
export const TIED: (Point & { turn: number })[] = [{ x: 12.6, z: -3.5, turn: 2.92 }, { x: -15.9, z: -9, turn: 0.07 }];

const MOORED = [...MARKET_BOATS, GOODS_BOAT];
/** Room enough for a small boat here. `trading` is whether the floating market's boats are in. */
export function canFloat(p: Point, trading = true): boolean {
  if (p.x < -92 || p.x > 15.5 || shore(p) < 0.75) return false;
  if (Math.abs(p.z - LOG_BRIDGE.z) < 1.3 && p.x > LOG_BRIDGE.x0 - 1) return false;
  if (WALLS.some((w) => inside(w, p, -0.7))) return false;
  return !TRUNKS.some((t) => Math.hypot(t.x - p.x, t.z - p.z) < 0.85) && !MOORED.some((b) => nearHull(b, p)) && !TIED.some((b) => nearHull(b, p, 3.4, 1.3)) && !(trading && FLOAT_BOATS.some((b) => nearHull(b, p)));
}
/** What breaks the current all day long. */
export const STANDING = [
  ...TRUNKS.map((p) => ({ ...p, wide: 0.13 })),
  ...MOORED.map(({ x, z, turn }) => ({ x, z, turn, wide: 0.8, long: 3.7 })),
  ...TIED.map((b) => ({ ...b, wide: 0.5, long: 1.9 })),
  ...[-2.85, 0, 2.85].flatMap((a) => [3.1, 1.2].map((d) => ({ x: NEIGHBOURS.river.x + d, z: NEIGHBOURS.river.z + a, wide: 0.18 }))),
];
/** Within a boat's length and beam of something at anchor. */
function nearHull(b: Point & { turn: number }, p: Point, long = 4.6, wide = 2.1): boolean {
  const [dx, dz] = [p.x - b.x, p.z - b.z];
  const along = dx * Math.sin(b.turn) + dz * Math.cos(b.turn);
  const across = dx * Math.cos(b.turn) - dz * Math.sin(b.turn);
  return Math.abs(along) < long && Math.abs(across) < wide;
}

/** Dry ground within one long step of the boat, nearest first; null out on open water. */
export function landingFrom(p: Point): Point | null {
  for (const far of [1.1, 1.5, 1.9, 2.3]) {
    for (let k = 0; k < 16; k++) {
      const q = { x: p.x + Math.cos(k * 0.3927) * far, z: p.z + Math.sin(k * 0.3927) * far };
      if (canStand(q) && (shore(q) < -0.15 || inside(DOCK, q))) return q;
    }
  }
  return null;
}

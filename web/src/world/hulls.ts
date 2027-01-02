import { LOG_BRIDGE, MARKET_BOATS, GOODS_BOAT, type Point, shore } from './layout';
import { FLOAT_BOATS, TIED, TRUNKS } from './waterways';

/** A boat as something to run into: where it lies, which way it points, and half its length and width in metres. */
export type Hull = Point & { turn: number; long: number; wide: number };
/** Why a boat gets no further. */
export type Snag = 'bank' | 'boat' | 'trunk' | 'log' | 'edge';

const BIG = { long: 4, wide: 1.3 };
const SMALL = { long: 2.1, wide: 0.6 };
const sized = <T extends Point & { turn: number; file?: string }>(boat: T): Hull => ({ x: boat.x, z: boat.z, turn: boat.turn, ...(boat.file === 'xuong-hu-tieu' || boat.file === 'melon-boat' ? SMALL : BIG) });
const ALL_DAY: Hull[] = [...[...MARKET_BOATS, GOODS_BOAT].map(sized), ...TIED.map((boat) => ({ ...boat, ...SMALL }))];
const TRADING: Hull[] = [...ALL_DAY, ...FLOAT_BOATS.map(sized)];
/** Everything at anchor; `trading` is whether the floating market is in. */
export const anchored = (trading: boolean): Hull[] => (trading ? TRADING : ALL_DAY);

/** How far out on the big river a small boat may go. */
export const OPEN_RIVER = -89;

/** Metres from a point to the side of a boat; negative inside it. */
function fromHull(p: Point, { x, z, turn, long, wide }: Hull): number {
  const [dx, dz] = [p.x - x, p.z - z];
  const along = Math.abs(dx * Math.sin(turn) + dz * Math.cos(turn)) - long;
  // A bow is narrower than the middle.
  const across = Math.abs(dx * Math.cos(turn) - dz * Math.sin(turn)) - wide * (1 - 0.5 * Math.min(1, Math.max(0, (along + long * 0.5) / (long * 0.5))));
  return along > 0 && across > 0 ? Math.hypot(along, across) : Math.max(along, across);
}

/** How much open water there is round a point, in metres, and what ends it. */
export function roomAt(p: Point, boats: readonly Hull[]): { room: number; snag: Snag } {
  let best: { room: number; snag: Snag } = { room: shore(p) - 0.1, snag: 'bank' };
  const closer = (room: number, snag: Snag) => { if (room < best.room) best = { room, snag }; };
  closer(p.x - OPEN_RIVER, 'edge');
  if (p.x > LOG_BRIDGE.x0 - 1) closer(Math.abs(p.z - LOG_BRIDGE.z) - 0.4, 'log');
  for (const boat of boats) closer(fromHull(p, boat), 'boat');
  for (const trunk of TRUNKS) closer(Math.hypot(trunk.x - p.x, trunk.z - p.z) - 0.42, 'trunk');
  return best;
}

/** Points along our own hull, measured from its middle, and how much room each of them needs. */
const PROBES = [[0, 0.55], [1.25, 0.42], [-1.25, 0.42], [1.85, 0.16], [-1.85, 0.16]] as const;

/**
 * Where a small boat is pressed into something: how far it has to move and turn to be clear, and what it touches.
 * Null while all of it lies in open water.
 */
export function touching(boat: Point & { turn: number }, boats: readonly Hull[]): { dx: number; dz: number; turn: number; snag: Snag } | null {
  const [sin, cos] = [Math.sin(boat.turn), Math.cos(boat.turn)];
  let found: { dx: number; dz: number; turn: number; snag: Snag } | null = null;
  let worst = 0;
  for (const [along, need] of PROBES) {
    const p = { x: boat.x + sin * along, z: boat.z + cos * along };
    const { room, snag } = roomAt(p, boats);
    const short = need - room;
    if (short <= worst) continue;
    worst = short;
    // Uphill is where the room grows.
    const [gx, gz] = [roomAt({ x: p.x + 0.1, z: p.z }, boats).room - room, roomAt({ x: p.x, z: p.z + 0.1 }, boats).room - room];
    const steep = Math.hypot(gx, gz) || 1;
    const [dx, dz] = [(gx / steep) * short, (gz / steep) * short];
    found = { dx, dz, turn: ((dx * cos - dz * sin) * Math.sign(along)) / 2.2, snag };
  }
  return found;
}

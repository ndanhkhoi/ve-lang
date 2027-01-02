import { expect, it } from 'vitest';
import { PLOT_COUNT } from '../src/rules/land';
import { FORAGE_SPOTS } from '../src/rules/wild';
import { canStand, FORAGE_PLACES, groundHeight, LOG_BRIDGE, NEIGHBOURS, PLOTS, SPOTS, START, wading, walk, WATER_LEVEL } from '../src/world/layout';

/** Every half-metre cell that can be walked to from the start. */
function reachable(): { x: number; z: number }[] {
  const step = 0.25;
  const seen = new Map<string, { x: number; z: number }>();
  const queue = [START];
  while (queue.length) {
    const at = queue.pop()!;
    const key = `${Math.round(at.x / step)},${Math.round(at.z / step)}`;
    if (seen.has(key) || !canStand(at)) continue;
    seen.set(key, at);
    queue.push({ x: at.x + step, z: at.z }, { x: at.x - step, z: at.z }, { x: at.x, z: at.z + step }, { x: at.x, z: at.z - step });
  }
  return [...seen.values()];
}

it('has dry ground under every plot', () => {
  expect(PLOTS).toHaveLength(PLOT_COUNT);
  for (const plot of PLOTS) expect(groundHeight(plot)).toBeGreaterThan(WATER_LEVEL + 0.3);
});

it('lets the player reach every plot, person, find and the door', () => {
  const ground = reachable();
  const gap = (p: { x: number; z: number }) => Math.min(...ground.map((g) => Math.hypot(g.x - p.x, g.z - p.z)));
  for (const plot of PLOTS) expect(gap(plot)).toBeLessThan(0.3);
  expect(FORAGE_PLACES).toHaveLength(FORAGE_SPOTS);
  for (const place of FORAGE_PLACES) expect(gap(place)).toBeLessThan(0.3);
  for (const spot of Object.values(SPOTS)) expect(gap(spot)).toBeLessThan(0.8);
});

it('lets the player wade the garden ditches but not the river', () => {
  expect(canStand({ x: 0, z: 2.2 })).toBe(true);
  expect(wading({ x: 0, z: 2.2 })).toBeGreaterThan(0.3);
  expect(canStand({ x: 12, z: 2.2 })).toBe(false);
  expect(canStand({ x: 0, z: -18 })).toBe(false);
});

it('does not let a wader climb straight onto a bridge', () => {
  const at = { x: -5.5, z: 2.2 };
  expect(canStand(at)).toBe(true);
  let after = at;
  for (let i = 0; i < 60; i++) after = walk(after, -0.05, 0);
  // Slides along the side of it, still in the water.
  expect(wading(after)).toBeGreaterThan(0);
});

it('joins the whole hamlet into one loop over the log bridge and the lane', () => {
  let at: { x: number; z: number } = { x: 8.6, z: LOG_BRIDGE.z };
  for (let i = 0; i < 400 && at.x < 19.5; i++) at = walk(at, 0.05, 0);
  expect(at.x).toBeGreaterThan(19.4);
  expect(wading(at)).toBe(0);
  const ground = reachable();
  const near = (x: number, z: number) => ground.some((g) => Math.hypot(g.x - x, g.z - z) < 0.5);
  for (const { x, z, d } of [NEIGHBOURS.tin, NEIGHBOURS.thatch]) expect(near(x, z - d / 2 - 1)).toBe(true);
  expect(near(-25, 17.7)).toBe(true);
  expect(near(25, 8)).toBe(true);
});

it('keeps everybody outside every house', () => {
  for (const { x, z } of Object.values(NEIGHBOURS)) expect(canStand({ x, z })).toBe(false);
});

it('leaves no hole between the things in the yard that somebody could step into and not out of', () => {
  const fine = 0.1;
  const key = (i: number, j: number) => `${i},${j}`;
  const open = (i: number, j: number) => canStand({ x: i * fine, z: j * fine });
  const inYard = (i: number, j: number) => i >= -95 && i <= 90 && j >= 40 && j <= 168;
  const reached = new Set([key(0, 135)]);
  const edge: [number, number][] = [[0, 135]];
  for (let next = edge.pop(); next; next = edge.pop()) {
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [i, j] = [next[0] + di, next[1] + dj];
      if (!inYard(i, j) || reached.has(key(i, j)) || !open(i, j)) continue;
      reached.add(key(i, j));
      edge.push([i, j]);
    }
  }
  const shut: string[] = [];
  for (let i = -95; i <= 90; i++) for (let j = 40; j <= 168; j++) if (open(i, j) && !reached.has(key(i, j))) shut.push(`${(i * fine).toFixed(1)} ${(j * fine).toFixed(1)}`);
  expect(shut).toEqual([]);
});

import { expect, it } from 'vitest';
import { FORAGE_SPOTS, PLOT_COUNT } from '../src/farm-state';
import { canStand, FORAGE_PLACES, groundHeight, PLOTS, SPOTS, START, wading, walk, WATER_LEVEL } from '../src/layout';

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
  expect(walk(at, -0.4, 0)).toEqual(at);
});

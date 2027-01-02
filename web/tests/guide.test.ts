import { expect, it } from 'vitest';
import { findWay } from '../src/play/guide';
import { canStand, PLOTS, SPOTS, START, wading } from '../src/world/layout';

it('leads over the bridges, never through the water', () => {
  const way = findWay(START, PLOTS[20]);
  expect(way.length).toBeGreaterThan(10);
  expect(way.every((p) => wading(p) === 0)).toBe(true);
});

it('finds a way from everywhere that matters to every goal', () => {
  const corners = [START, { x: -26, z: 17.7 }, { x: 26, z: 9 }, PLOTS[35]];
  for (const from of corners) for (const to of [SPOTS.ma, SPOTS.ba, SPOTS.ti, SPOTS['bac-ba'], SPOTS.home, PLOTS[0], PLOTS[35]]) {
    const way = findWay(from, to);
    expect(way[0]).toEqual(from);
    expect(way.slice(1, -2).filter((p) => !canStand(p)).length).toBeLessThan(3);
  }
});

it('searches the whole hamlet quickly enough to do it while playing', () => {
  findWay(START, PLOTS[0]);
  const start = performance.now();
  for (let i = 0; i < 20; i++) findWay({ x: -26, z: 24 }, PLOTS[35]);
  expect((performance.now() - start) / 20).toBeLessThan(12);
});

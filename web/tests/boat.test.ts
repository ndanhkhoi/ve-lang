import { parseFarm } from '../src/rules/save';
import { describe, expect, it } from 'vitest';
import { FarmState } from '../src/rules/farm-state';
import { BOAT_PRICE, floatOpen, floatPrice, NOODLES, WILD_SPOTS, wildOn } from '../src/rules/river';
import { FOREST, shore } from '../src/world/layout';
import { BERTH, canFloat, FLOAT_BOATS, landingFrom, TRUNKS, WILD_PLACES } from '../src/world/waterways';

/** Everywhere a boat can get to from the landing, in steps of a metre. */
const reached = (() => {
  const seen = new Set<string>();
  const open = [{ x: Math.round(BERTH.x), z: Math.round(BERTH.z) }];
  while (open.length) {
    const p = open.pop()!;
    const key = `${p.x},${p.z}`;
    if (seen.has(key) || !canFloat(p)) continue;
    seen.add(key);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) open.push({ x: p.x + dx, z: p.z + dz });
  }
  return seen;
})();
const near = (p: { x: number; z: number }, far: number) => [...reached].some((key) => { const [x, z] = key.split(',').map(Number); return Math.hypot(x - p.x, z - p.z) < far; });

describe('the boat', () => {
  it('can be rowed from the landing to the floating market and to everything in the forest', () => {
    for (const boat of FLOAT_BOATS) expect(near(boat, 6), `${boat.x},${boat.z}`).toBe(true);
    for (const place of WILD_PLACES) expect(near(place, 2.4), `${place.x},${place.z}`).toBe(true);
  });
  it('can be left at the landing', () => { expect(landingFrom(BERTH)).not.toBeNull(); });
  it('is mended once, for money, and stays mended', () => {
    const farm = Object.assign(new FarmState('Út'), { money: BOAT_PRICE });
    expect([farm.mendBoat(), farm.money, farm.mendBoat()]).toEqual([true, 0, false]);
    expect(parseFarm(JSON.stringify(farm))!.boat).toBe(true);
  });
});

it('the forest stands in water, and gives something new every day', () => {
  expect(TRUNKS.length).toBeGreaterThan(150);
  expect(TRUNKS.filter((p) => p.x > FOREST.x0 && p.x < FOREST.x1 && shore(p) > 0.3).length).toBeGreaterThan(TRUNKS.length * 0.8);
  for (let day = 1; day < 30; day++) expect(wildOn(day).filter(Boolean)).toHaveLength(WILD_SPOTS / 2);
  const farm = Object.assign(new FarmState('Út'), { day: 6 });
  const spot = wildOn(6).findIndex(Boolean);
  expect([farm.pickWild(spot), farm.pickWild(spot)]).toEqual([wildOn(6)[spot], null]);
});

it('the floating market pays best for wild things and is over by mid-morning', () => {
  expect([5, 6, 9, 10].map(floatOpen)).toEqual([false, true, true, false]);
  expect(floatPrice('mat_ong', 3)).toBe(63);
  const farm = Object.assign(new FarmState('Út'), { money: 20, energy: 10 });
  expect([farm.eatNoodles(), farm.energy, farm.money]).toEqual([true, 10 + NOODLES.energy, 20 - NOODLES.price]);
});

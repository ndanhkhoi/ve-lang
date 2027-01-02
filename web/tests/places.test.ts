import { describe, expect, it } from 'vitest';
import { findWay } from '../src/play/guide';
import { onMap, PLACES } from '../src/play/places';
import { FarmState } from '../src/rules/farm-state';
import { canStand, START, wading } from '../src/world/layout';

describe('the map of the hamlet', () => {
  it('leads dry-shod to every place, from the yard and back', () => {
    for (const { id, to } of PLACES) {
      expect(canStand(to) && wading(to) < 0.05, `${id} is on dry ground`).toBe(true);
      for (const way of [findWay(START, to), findWay(to, START)]) {
        expect(way.length, id).toBeGreaterThan(1);
        for (const p of way) expect(wading(p), `${id} at ${p.x},${p.z}`).toBeLessThan(0.05);
      }
    }
  });
  it('says what can be done everywhere, and shows the player where they stand', () => {
    const state = new FarmState('Út');
    for (const { what, now, to, at, id } of PLACES) {
      expect(what(state).every((line) => line.length > 5)).toBe(true);
      expect(typeof now(state)).toBe('boolean');
      if (['tram', 'cho-noi'].includes(id)) continue;
      const [x, y] = onMap(to);
      expect(Math.hypot(x - at[0], y - at[1]), id).toBeLessThan(6);
    }
  });
});

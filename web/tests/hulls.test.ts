import { describe, expect, it } from 'vitest';
import { anchored, roomAt, touching } from '../src/world/hulls';
import { PASSING, ROUTE } from '../src/world/passing';
import { BERTH } from '../src/world/waterways';

describe('boats', () => {
  it('the melon boat stays on the water with its whole length, and clear of everybody at anchor', () => {
    for (let i = 0; i <= 400; i++) {
      const [at, way] = [ROUTE.getPointAt(i / 400), ROUTE.getTangentAt(i / 400)];
      if (at.x < -85) continue;
      for (const along of [-PASSING.long, 0, PASSING.long]) for (const aside of [-PASSING.aside, 0, PASSING.aside]) {
        const p = { x: at.x + way.x * along + way.z * aside, z: at.z + way.z * along - way.x * aside };
        expect(roomAt(p, anchored(true)).room, `${p.x.toFixed(1)},${p.z.toFixed(1)}`).toBeGreaterThan(along ? 0.2 : 0.75);
      }
    }
  });
  it('lies free at the landing', () => { expect(touching(BERTH, anchored(true))).toBeNull(); });
  it('is pushed off a bank and off another boat', () => {
    const [other] = anchored(true);
    for (const start of [{ x: -10.2, z: 4, turn: Math.PI / 2 }, { x: other.x + 0.4, z: other.z + 0.9, turn: other.turn + 1 }]) {
      const boat = { ...start };
      expect(touching(boat, anchored(true))).not.toBeNull();
      for (let i = 0; i < 400; i++) { const hit = touching(boat, anchored(true)); if (!hit) break; boat.x += hit.dx * 0.3; boat.z += hit.dz * 0.3; boat.turn += hit.turn * 0.3; }
      expect(touching(boat, anchored(true))?.dx ?? 0).toBeLessThan(0.06);
    }
  });
});

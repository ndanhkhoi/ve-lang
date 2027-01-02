import { describe, expect, it } from 'vitest';
import { FarmState } from '../src/rules/farm-state';
import { beside, LEASE, PLOT_COUNT, WIDENING } from '../src/rules/land';
import { parseFarm } from '../src/rules/save';

const farmWith = (money: number) => Object.assign(new FarmState('Út'), { money });

describe('more land', () => {
  it('widens one bed at a time', () => {
    const farm = farmWith(WIDENING[0]);
    expect(farm.shut(36)).toEqual({ kind: 'poor', bed: 0 });
    expect(farm.openLand(37)).toEqual({ kind: 'poor', bed: 0 });
    expect([farm.shut(36), farm.shut(37), farm.money]).toEqual([null, null, 0]);
    expect(farm.shut(38)).toEqual({ kind: 'poor', bed: 1 });
  });
  it('keeps the end of the third bed shut until the bed itself is cleared', () => {
    expect(farmWith(0).shut(40)).toEqual({ kind: 'wild' });
  });
  it('lets a field for a week, cheaper to a friend, and keeps what grows there when it ends', () => {
    const farm = farmWith(LEASE.rent);
    expect(farm.openLand(LEASE.from)).toEqual({ kind: 'lease' });
    Object.assign(farm.plots[LEASE.from], { tilled: true, crop: 'lua', growth: 1, watered: true });
    for (let i = 0; i < LEASE.days; i++) { expect(farm.shut(LEASE.from)).toBeNull(); farm.sleep(); }
    expect(farm.shut(LEASE.from)).toEqual({ kind: 'lease' });
    const { growth } = farm.plots[LEASE.from];
    farm.plots[LEASE.from].watered = true;
    farm.sleep();
    expect(farm.plots[LEASE.from]).toMatchObject({ crop: 'lua', growth });
    farm.bonds['ba-bay'] = 40;
    expect(farm.rent).toBe(LEASE.friendly);
  });
  it('joins the new plots to the rows they lie in', () => {
    expect(beside(5)).toEqual([4, 36]);
    expect(beside(36)).toEqual([5]);
    expect(beside(LEASE.from)).toEqual([LEASE.from + 1]);
  });
  it('survives saving, and gives older farms the new plots undug', () => {
    const farm = farmWith(500);
    farm.openLand(36);
    farm.openLand(LEASE.from);
    const again = parseFarm(JSON.stringify(farm))!;
    expect([again.widened, again.leasedUntil]).toEqual([farm.widened, farm.leasedUntil]);
    const old = JSON.parse(JSON.stringify(new FarmState('Út')));
    old.plots.length = 36;
    delete old.widened;
    expect(parseFarm(JSON.stringify(old))!.plots).toHaveLength(PLOT_COUNT);
  });
});

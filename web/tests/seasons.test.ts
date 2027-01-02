import { FarmState, QUESTS } from '../src/rules/farm-state';
import { inSeason, priceOn, sellPrice } from '../src/rules/goods';
import { bigOrder, rankOf, RANKS, SUPPER } from '../src/rules/hamlet';
import { CLEARING, WILD_FROM } from '../src/rules/land';
import { parseFarm } from '../src/rules/save';
import { isWet, seasonOn, weatherOn } from '../src/rules/weather';
import { describe, expect, it } from 'vitest';

describe('seasons', () => {
  it('turn every two weeks, and the rainy one is the wetter', () => {
    expect([1, 14, 15, 28, 29].map(seasonOn)).toEqual(['nang', 'nang', 'mua', 'mua', 'nang']);
    const wet = { nang: 0, mua: 0 };
    for (let day = 3; day < 400; day++) if (isWet(weatherOn(day))) wet[seasonOn(day)]++;
    expect(wet.mua).toBeGreaterThan(wet.nang * 1.6);
  });
  it('pay better for what is at its best', () => {
    expect(inSeason('dua', 5)).toBe(true);
    expect(priceOn('dua', 5)).toBe(Math.ceil(sellPrice('dua') * 1.2));
    expect(priceOn('dua', 20)).toBe(sellPrice('dua'));
  });
});

describe('the third bed', () => {
  it('lies wild until it is paid for, once', () => {
    const farm = Object.assign(new FarmState('Út'), { money: CLEARING });
    expect(farm.work(WILD_FROM, 'hoe')).toBeNull();
    expect(farm.blockedReason(WILD_FROM, 'hoe')).toBe('wild');
    expect(farm.openLand(WILD_FROM)).toEqual({ kind: 'wild' });
    expect([farm.money, farm.openLand(WILD_FROM)]).toEqual([0, null]);
    expect(farm.work(WILD_FROM + 11, 'hoe')).not.toBeNull();
  });
  it('stays open for farms from before', () => {
    const { cleared: _, ...old } = JSON.parse(JSON.stringify(new FarmState('Út')));
    expect(parseFarm(JSON.stringify(old))!.cleared).toBe(true);
    expect(parseFarm(JSON.stringify(new FarmState('Út')))!.cleared).toBe(false);
  });
});

it('ba má are happier with what they longed for', () => {
  const farm = Object.assign(new FarmState('Út'), { quest: QUESTS.length, day: 9, minute: 18 * 60, earned: 300 });
  const dish = farm.craving;
  if (dish in farm.harvest) farm.harvest[dish as 'lua'] = 5; else farm.goods[dish as 'dien_dien'] = 5;
  const before = farm.hearts.ma;
  expect(farm.dine(dish)).toMatchObject({ loved: true });
  expect(farm.hearts.ma - before).toBe(SUPPER.loved);
});

it('the big boat pays regular suppliers better, and asks them for a fourth thing', () => {
  const worth = (deliveries: number) => { const order = bigOrder(20, 2000, true, deliveries)!; return order.money / order.items.reduce((sum, { want, amount }) => sum + sellPrice(want) * amount, 0); };
  RANKS.forEach(({ from, times }, rank) => { expect(rankOf(from)).toBe(rank); expect(worth(from)).toBeCloseTo(times, 1); });
  expect([bigOrder(20, 2000, true, 0)!.items.length, bigOrder(20, 2000, true, 5)!.items.length]).toEqual([3, 4]);
});

import { describe, expect, it } from 'vitest';
import { FarmState } from '../src/rules/farm-state';
import { sellPrice } from '../src/rules/goods';
import { CLOSER, giftsGiven } from '../src/rules/hamlet';
import { EGGS, RECIPE_IDS, RECIPES } from '../src/rules/homestead';
import { ticketsSoldOn } from '../src/rules/river';
import { parseFarm } from '../src/rules/save';
import { canStand, COOKING, CROCK_PLACES, NEST } from '../src/world/layout';

const farm = (more: Partial<FarmState> = {}) => Object.assign(new FarmState('Út'), { quest: 6, helped: 1 }, more);

describe('the hens', () => {
  it('lay the morning after they were fed, and wait with it', () => {
    const f = farm();
    f.harvest.lua = 2;
    expect([f.feedHens(), f.feedHens(), f.harvest.lua, f.takeEggs()]).toEqual(['lua', null, 1, 0]);
    f.sleep();
    expect([f.eggs, f.takeEggs(), f.goods.trung, f.eggs]).toEqual([EGGS.each, EGGS.each, EGGS.each, 0]);
    f.sleep();
    expect(f.eggs).toBe(0);
  });
  it('never get what somebody is waiting for', () => {
    const f = farm({ quest: 0, helped: 0 });
    f.harvest.lua = 3;
    expect([f.henFood, f.feedHens()]).toEqual([null, null]);
  });
});

it('the buffalo gives dung for an armful of grass, once a day', () => {
  const f = farm({ energy: 3 });
  const before = f.goods.phan;
  expect([f.tendBuffalo(), f.tendBuffalo(), f.energy, f.goods.phan - before]).toEqual([true, false, 1, 2]);
});

describe('the kitchen', () => {
  it('pays for the wait: what comes out is worth well more than what went in', () => {
    for (const id of RECIPE_IDS) {
      const cost = RECIPES[id].needs.reduce((sum, [want, amount]) => sum + sellPrice(want) * amount, 0);
      expect(sellPrice(id) / cost, id).toBeGreaterThan(1.4);
      expect(sellPrice(id) / cost, id).toBeLessThan(2.3);
    }
  });
  it('holds two crocks, each opened only when its nights are over, and keeps them in the save', () => {
    const f = farm();
    Object.assign(f.goods, { ca_linh: 12, trung: 4 });
    expect([f.cook('mam_ca_linh'), f.cook('trung_muoi'), f.cook('mam_ca_linh')]).toEqual([true, true, false]);
    expect([f.goods.ca_linh, f.openCrock(0)]).toEqual([7, null]);
    for (let i = 0; i < 3; i++) f.sleep();
    const again = parseFarm(JSON.stringify(f))!;
    expect([again.openCrock(0), again.openCrock(0), again.openCrock(1), again.goods.mam_ca_linh]).toEqual(['mam_ca_linh', null, 'trung_muoi', 1]);
  });
});

it('more crocks can be bought, two at most, and stay after loading', () => {
  const f = farm({ money: 2000 });
  expect([f.buyCrock(), f.buyCrock(), f.buyCrock(), f.money]).toEqual([true, true, false, 900]);
  expect(parseFarm(JSON.stringify(f))!.crocks).toHaveLength(4);
});

it('a season ends with a reward for what was sold and eaten in it', () => {
  const f = farm({ day: 14, earned: 700, suppers: 4, money: 0 });
  expect(f.sleep().season).toEqual({ earned: 700, suppers: 4, rank: 'Khá giả', reward: 350 });
  expect([f.money, f.seasonFrom.earned, f.sleep().season]).toEqual([350, 700, null]);
});

it('the lottery is drawn in the afternoon of the same day, and nobody sells tickets in the rain', () => {
  const f = farm({ day: 5 });
  f.goods.ve_so = 2;
  expect(f.drawTickets()).toBeNull();
  f.minute = 16.5 * 60;
  expect(f.drawTickets()).toBeGreaterThanOrEqual(0);
  expect([f.goods.ve_so, f.drawTickets()]).toEqual([0, null]);
  const sold = Array.from({ length: 200 }, (_, i) => i + 1).filter(ticketsSoldOn);
  expect(sold.length).toBeGreaterThan(40);
});

it('goods for the big boat are put aside once word of it is out', () => {
  const f = farm({ day: 4, earned: 900 });
  const { want, amount } = f.order!.items[0];
  if (want in f.harvest) f.harvest[want as 'lua'] = amount + 2; else f.goods[want as 'tom'] = amount + 2;
  expect([f.kept(want).order, f.sellable(want)]).toEqual([amount, 2]);
});

it('old friends go on giving after their last story', () => {
  expect(giftsGiven(CLOSER.at(-1)!.at + 59)).toBe(CLOSER.length);
  expect(giftsGiven(CLOSER.at(-1)!.at + 120)).toBe(CLOSER.length + 2);
});

it('there is room to stand at the crocks, and the nest can be reached', () => {
  expect(canStand(COOKING)).toBe(true);
  for (const p of [...CROCK_PLACES, NEST]) expect(canStand(p)).toBe(false);
  expect(canStand({ x: NEST.x + 0.6, z: NEST.z })).toBe(true);
});

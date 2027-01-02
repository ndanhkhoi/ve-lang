import { parseFarm } from '../src/rules/save';
import { describe, expect, it } from 'vitest';
import { FarmState, QUESTS } from '../src/rules/farm-state';
import { CROP_IDS, CROPS, isCrop, priceOn, sellPrice } from '../src/rules/goods';
import { forageOn } from '../src/rules/wild';
import { CLOSER, DECOR, DECOR_IDS, hotGoods, marketOpen, marketPrice, PAGES, REPAIR_IDS, requestOn } from '../src/rules/hamlet';
import { FISH_IDS } from '../src/rules/river';

const settled = () => Object.assign(new FarmState('Út'), { quest: QUESTS.length, earned: 800, day: 20 });

describe('morning market', () => {
  it('is open from six to eleven', () => {
    expect([5.9, 6, 10.9, 11].map(marketOpen)).toEqual([false, true, true, false]);
  });
  it('pays half as much again for three different things, never for a crop that is not sold yet', () => {
    for (let day = 1; day < 120; day++) {
      const hot = hotGoods(day, 0);
      expect(new Set(hot).size).toBe(3);
      for (const id of hot) {
        if (isCrop(id)) expect(CROPS[id].opens).toBe(0);
        expect(marketPrice(id, day, 0)).toBe(Math.ceil(priceOn(id, day) * 1.5));
      }
    }
  });
  it('keeps other prices near the usual ones and buys nothing that has no price', () => {
    for (let day = 1; day < 60; day++) for (const id of CROP_IDS) {
      if (hotGoods(day, 800).includes(id)) continue;
      const share = marketPrice(id, day, 800) / priceOn(id, day);
      expect(share).toBeGreaterThan(0.8);
      expect(share).toBeLessThan(1.3);
    }
    expect(marketPrice('ve_so', 3, 0)).toBe(0);
  });
  it('sells at the price it shows', () => {
    const farm = settled();
    farm.harvest.lua = 3;
    const each = farm.price('lua', 'lane');
    const before = farm.money;
    const kept = farm.request?.want === 'lua' ? farm.request.amount : 0;
    expect(farm.sell('lua', 3, 'lane')).toBe((3 - Math.min(3, kept)) * each);
    expect(farm.money - before).toBe((3 - Math.min(3, kept)) * each);
  });
});

describe('daily requests', () => {
  it('only ask for what can be had, and pay more than a sale', () => {
    for (let day = 1; day < 200; day++) for (const earned of [0, 300, 800]) {
      const { want, amount, money } = requestOn(day, earned, false);
      if (isCrop(want)) expect(CROPS[want].opens).toBeLessThanOrEqual(earned);
      expect((FISH_IDS as readonly string[]).includes(want)).toBe(false);
      expect(amount).toBeGreaterThan(0);
      expect(money).toBeGreaterThan(amount * sellPrice(want));
    }
  });
  it('come once a day after the first six and bring people closer', () => {
    const farm = settled();
    const { from, want, amount, money } = farm.request!;
    if (isCrop(want)) farm.harvest[want] = amount; else farm.goods[want] = amount;
    const before = farm.money;
    expect(farm.deliver(from)?.request.want).toBe(want);
    expect(farm.money).toBe(before + money);
    expect(farm.hearts[from]).toBe(12);
    expect(farm.request).toBeNull();
    expect(farm.quest).toBe(QUESTS.length);
    farm.sleep();
    expect(farm.request).not.toBeNull();
  });
});

describe('friendship', () => {
  it('counts one talk a day and gives a present and a strength at each step', () => {
    const farm = settled();
    const strength = farm.maxEnergy;
    expect(farm.greet('ma')).toBeNull();
    expect(farm.greet('ma')).toBeNull();
    expect(farm.hearts.ma).toBe(2);
    farm.hearts.ma = CLOSER[0].at - 1;
    farm.greeted = [];
    const cakes = farm.goods.banh_it;
    expect(farm.greet('ma')).toEqual(CLOSER[0].gift);
    expect(farm.goods.banh_it).toBe(cakes + 2);
    expect(farm.maxEnergy).toBe(strength + 1);
  });
});

describe('book and yard', () => {
  it('fills a page once and rewards it once', () => {
    const farm = settled();
    for (const fish of FISH_IDS) farm.land(fish);
    const before = farm.money;
    expect(farm.claim('nuoc')).toBe(PAGES.nuoc.reward);
    expect(farm.claim('nuoc')).toBe(0);
    expect(farm.claim('vuon')).toBe(0);
    expect(farm.money).toBe(before + PAGES.nuoc.reward);
  });
  it('sells each thing for the yard once', () => {
    const farm = settled();
    farm.money = DECOR['d-sen'].price;
    expect(farm.buyDecor('d-sen')).toBe(true);
    expect(farm.buyDecor('d-sen')).toBe(false);
    expect(farm.buyDecor('mai')).toBe(false);
    expect(farm.money).toBe(0);
  });
  it('survives saving, and old saves start with an empty hamlet', () => {
    const farm = settled();
    Object.assign(farm, { decor: [...DECOR_IDS], seen: ['lua', 'ca_ro'], pages: ['bo'], helped: 20, greeted: ['ti'] });
    farm.hearts.ba = 41;
    farm.energy = farm.maxEnergy;
    expect(parseFarm(JSON.stringify(farm))).toEqual(farm);
    const old = JSON.parse(JSON.stringify(new FarmState('Út')));
    for (const key of ['hearts', 'greeted', 'helped', 'seen', 'pages', 'decor']) delete old[key];
    old.harvest.ot = 2;
    const loaded = parseFarm(JSON.stringify(old))!;
    expect(loaded.hearts.ma).toBe(0);
    expect(loaded.seen).toEqual(['ot']);
  });
  it('ignores nonsense in the newer part of a save', () => {
    const odd = JSON.parse(JSON.stringify(new FarmState('Út')));
    Object.assign(odd, { hearts: { ma: -4, ba: 'x' }, decor: ['castle', 'mai', 'mai'], seen: 7, helped: 99 });
    const farm = parseFarm(JSON.stringify(odd))!;
    expect([farm.hearts.ma, farm.hearts.ba, farm.helped]).toEqual([0, 0, 0]);
    expect(farm.decor).toEqual(['mai']);
  });
});

describe('supper with ba má', () => {
  const evening = () => Object.assign(settled(), { minute: 18 * 60, helped: 20, energy: 5 });
  it('is eaten once, only in the evening, with something from the basket', () => {
    const farm = evening();
    expect(farm.dine('ca')).toBeNull();
    farm.harvest.ca = 2;
    farm.minute = 12 * 60;
    expect(farm.dine('ca')).toBeNull();
    farm.minute = 18 * 60;
    expect(farm.dine('ca')).not.toBeNull();
    expect([farm.harvest.ca, farm.energy, farm.hearts.ma, farm.hearts.ba]).toEqual([1, 15, 4, 4]);
    expect(farm.dine('ca')).toBeNull();
  });
  it('gives a better start the next morning, and a treat every fifth time', () => {
    const farm = evening();
    farm.harvest.ca = 9;
    for (let i = 1; i <= 5; i++) {
      farm.minute = 18 * 60;
      farm.helped = farm.day;
      expect(farm.dine('ca')!.treat).toBe(i === 5);
      farm.sleep();
      expect(farm.energy).toBe(farm.maxEnergy + 5);
      expect(parseFarm(JSON.stringify(farm))).toEqual(farm);
    }
    expect(farm.goods.ca_phe).toBe(1);
    farm.sleep();
    expect(farm.energy).toBe(farm.maxEnergy);
  });
});

describe('the big boat', () => {
  it('is heard of from Thursday, comes at the weekend and stays the same all the while', () => {
    const farm = settled();
    for (let week = 1; week < 30; week++) {
      const seen = [0, 1, 2, 3, 4, 5, 6].map((d) => { farm.day = week * 7 + d + 1; farm.earned += 7; return JSON.stringify(farm.order); });
      expect(seen.slice(0, 3)).toEqual(['null', 'null', 'null']);
      expect(new Set(seen.slice(3)).size).toBe(1);
      const { items } = farm.order!;
      expect(new Set(items.map((i) => i.want)).size).toBe(3);
    }
  });
  it('pays double, once a week', () => {
    const farm = Object.assign(settled(), { day: 20 });
    const order = farm.order!;
    expect(farm.ship()).toBeNull();
    for (const { want, amount } of order.items) if (isCrop(want)) farm.harvest[want] += amount; else farm.goods[want] += amount;
    const before = farm.money;
    expect(farm.ship()!.order).toEqual(order);
    expect(farm.money - before).toBe(order.items.reduce((sum, { want, amount }) => sum + sellPrice(want) * amount * 2, 0));
    expect(farm.order).toBeNull();
    farm.day = 21;
    expect(farm.order).toBeNull();
    farm.day = 25;
    expect(farm.order).not.toBeNull();
  });
});

it('mends the house in order, each time for a little more strength', () => {
  const farm = Object.assign(settled(), { money: 399 });
  const before = farm.maxEnergy;
  expect(farm.repair()).toBeNull();
  farm.money = 100000;
  expect(REPAIR_IDS.map(() => farm.repair())).toEqual(REPAIR_IDS);
  expect(farm.repair()).toBeNull();
  expect(farm.maxEnergy).toBe(before + REPAIR_IDS.length * 3);
  expect(parseFarm(JSON.stringify(farm))).toEqual(farm);
});

it('has lilies out in the fields in the morning only, crabs after rain, and all of them within three weeks', () => {
  const kinds = new Set<string>();
  for (let day = 1; day < 22; day++) for (const id of forageOn(day).slice(8)) if (id) kinds.add(id);
  expect(kinds).toEqual(new Set(['bong_sung', 'cua', 'nam_rom']));
  const day = Array.from({ length: 60 }, (_, i) => i + 1).find((d) => forageOn(d).slice(8).includes('bong_sung'))!;
  const farm = Object.assign(settled(), { day });
  const spot = forageOn(day).lastIndexOf('bong_sung');
  farm.minute = 13 * 60;
  expect(farm.forage(spot)).toBeNull();
  farm.minute = 7 * 60;
  expect(farm.forage(spot)).toBe('bong_sung');
});

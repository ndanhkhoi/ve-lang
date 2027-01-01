import { describe, expect, it } from 'vitest';
import { CROP_IDS, CROPS, FarmState, isCrop, QUESTS, sellPrice } from '../src/farm-state';
import { CLOSER, DECOR, DECOR_IDS, hotGoods, marketOpen, marketPrice, PAGES, requestOn } from '../src/hamlet';
import { FISH_IDS } from '../src/river';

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
        expect(marketPrice(id, day, 0)).toBe(Math.ceil(sellPrice(id) * 1.5));
      }
    }
  });
  it('keeps other prices near the usual ones and buys nothing that has no price', () => {
    for (let day = 1; day < 60; day++) for (const id of CROP_IDS) {
      if (hotGoods(day, 800).includes(id)) continue;
      const share = marketPrice(id, day, 800) / sellPrice(id);
      expect(share).toBeGreaterThan(0.8);
      expect(share).toBeLessThan(1.3);
    }
    expect(marketPrice('ve_so', 3, 0)).toBe(0);
  });
  it('sells at the price it shows', () => {
    const farm = settled();
    farm.harvest.lua = 3;
    const each = farm.price('lua', true);
    const before = farm.money;
    const kept = farm.request?.want === 'lua' ? farm.request.amount : 0;
    expect(farm.sell('lua', 3, true)).toBe((3 - Math.min(3, kept)) * each);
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
    expect(FarmState.parse(JSON.stringify(farm))).toEqual(farm);
    const old = JSON.parse(JSON.stringify(new FarmState('Út')));
    for (const key of ['hearts', 'greeted', 'helped', 'seen', 'pages', 'decor']) delete old[key];
    old.harvest.ot = 2;
    const loaded = FarmState.parse(JSON.stringify(old))!;
    expect(loaded.hearts.ma).toBe(0);
    expect(loaded.seen).toEqual(['ot']);
  });
  it('ignores nonsense in the newer part of a save', () => {
    const odd = JSON.parse(JSON.stringify(new FarmState('Út')));
    Object.assign(odd, { hearts: { ma: -4, ba: 'x' }, decor: ['castle', 'mai', 'mai'], seen: 7, helped: 99 });
    const farm = FarmState.parse(JSON.stringify(odd))!;
    expect([farm.hearts.ma, farm.hearts.ba, farm.helped]).toEqual([0, 0, 0]);
    expect(farm.decor).toEqual(['mai']);
  });
});

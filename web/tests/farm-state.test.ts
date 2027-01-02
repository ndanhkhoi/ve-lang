import { parseFarm } from '../src/rules/save';
import { describe, expect, it } from 'vitest';
import { cleanName, FarmState, type Held, QUESTS } from '../src/rules/farm-state';
import { CROP_IDS, type CropId, CROPS, GOODS, PEST_IDS, PESTS } from '../src/rules/goods';
import { isWet, MAX_ENERGY, weatherOn } from '../src/rules/weather';
import { FORAGE_SPOTS, forageOn } from '../src/rules/wild';

const farm = () => new FarmState('Mai');
/** A farm with this crop ready to cut on these plots. */
function ripe(crop: CropId, ...plots: number[]): FarmState {
  const state = farm();
  for (const i of plots) Object.assign(state.plots[i], { tilled: true, crop, growth: CROPS[crop].days });
  return state;
}

describe('farming', () => {
  it.each(CROP_IDS)('grows %s from seed to harvest', (crop) => {
    const state = farm();
    state.seeds[crop] = 1;
    state.work(0, crop);
    state.work(0, crop);
    expect(state.seeds[crop]).toBe(0);
    for (let day = 0; day < CROPS[crop].days; day++) {
      state.plots[0].pest = null;
      if (!state.plots[0].watered) expect(state.work(0, crop)).toEqual({});
      expect(state.blockedReason(0, crop)).toBe('watered');
      expect(state.work(0, crop)).toBeNull();
      state.sleep();
    }
    expect(state.work(0, crop)).toEqual({ [crop]: 1 });
    expect(state.harvest[crop]).toBe(1);
    expect(state.nextAction(0, crop)).toBe(CROPS[crop].again ? 'water' : 'plant');
  });

  it('keeps a dry crop waiting', () => {
    const state = farm();
    state.work(0, 'lua');
    state.work(0, 'lua');
    state.sleep();
    expect(state.plots[0].growth).toBe(0);
  });

  it('refuses work without energy or seeds, and changes nothing', () => {
    const state = farm();
    state.energy = 1;
    expect(state.blockedReason(0, 'lua')).toBe('tired');
    expect(state.work(0, 'lua')).toBeNull();
    expect(state.plots[0].tilled).toBe(false);
    state.sleep();
    expect(state.energy).toBe(MAX_ENERGY);
    state.work(0, 'khom');
    expect(state.blockedReason(0, 'khom')).toBe('no-seed');
    expect(state.blockedReason(0, 'phan')).toBe('not-seed');
  });

  it('calls a plot thirsty only while its crop can use water today', () => {
    const state = new FarmState('Út');
    const plot = state.plots[0];
    expect(state.thirsty(0)).toBe(false);
    Object.assign(plot, { tilled: true, crop: 'lua', growth: 0 });
    expect(state.thirsty(0)).toBe(true);
    plot.watered = true;
    expect(state.thirsty(0)).toBe(false);
    Object.assign(plot, { watered: false, growth: 99 });
    expect(state.thirsty(0)).toBe(false);
  });

  it('never asks for watering while it rains, not after sowing and not after picking', () => {
    const state = new FarmState('Út');
    while (!isWet(state.weather)) state.day += 1;
    Object.assign(state.plots[0], { tilled: true, crop: 'ot', growth: 99 });
    Object.assign(state.plots[1], { tilled: true });
    state.seeds.lua = 1;
    state.work(0, 'sickle');
    state.work(1, 'lua');
    expect(state.plots[0].crop).toBe('ot');
    expect([state.thirsty(0), state.thirsty(1)]).toEqual([false, false]);
  });

  it('digs out a growing plant and leaves the plot ready to sow', () => {
    const state = new FarmState('Út');
    const { energy } = state;
    expect(state.uproot(0)).toBeNull();
    Object.assign(state.plots[0], { tilled: true, crop: 'ot', growth: 2, watered: true, fed: 'phan' });
    expect(state.uproot(0)).toBe('ot');
    expect(state.plots[0]).toMatchObject({ tilled: true, crop: null, growth: 0, watered: false, fed: null });
    expect(state.energy).toBe(energy - 1);
    expect(state.nextAction(0, 'lua')).toBe('plant');
  });

  it('picks chillies again two watered days later', () => {
    const state = ripe('ot', 0);
    state.work(0, 'lua');
    for (let i = 0; i < 2; i++) {
      expect(state.isRipe(0)).toBe(false);
      state.plots[0].watered = true;
      state.sleep();
    }
    expect(state.isRipe(0)).toBe(true);
  });

  it('doubles a fertilised harvest, once per planting', () => {
    const state = farm();
    state.work(0, 'lua');
    state.work(0, 'lua');
    expect(state.work(0, 'phan')).toEqual({});
    expect(state.goods.phan).toBe(1);
    expect(state.nextAction(0, 'phan')).toBe('water');
    state.plots[0].growth = CROPS.lua.days;
    expect(state.work(0, 'lua')).toEqual({ lua: 2 });
    expect(state.plots[0].fed).toBeNull();
  });
});

describe('fertilisers', () => {
  const planted = () => {
    const state = farm();
    Object.assign(state.goods, { phan: 5, dam: 5, kali: 5 });
    Object.assign(state.plots[0], { tilled: true, crop: 'khom' });
    return state;
  };

  it('gains a day with đạm and takes only one dose per planting', () => {
    const state = planted();
    state.work(0, 'dam');
    expect(state.plots[0].growth).toBe(1);
    expect(state.nextAction(0, 'phan')).toBe('water');
    state.plots[0].watered = true;
    expect(state.blockedReason(0, 'phan')).toBe('fed');
    expect(state.goods).toMatchObject({ dam: 4, phan: 5 });
  });

  it('keeps pests away with kali', () => {
    const state = planted();
    state.work(0, 'kali');
    for (let day = 0; day < 300; day++) {
      state.plots[0].growth = 0;
      state.sleep();
      expect(state.plots[0].pest).toBeNull();
    }
  });
});

describe('pests', () => {
  /** A field of one crop that never ripens, watched for many nights. */
  function nights(crop: CropId, count: number, prepare = (_state: FarmState) => {}) {
    const state = farm();
    for (const plot of state.plots) Object.assign(plot, { tilled: true, crop });
    prepare(state);
    const came = [];
    for (let i = 0; i < count; i++) {
      for (const plot of state.plots) plot.growth = 0;
      const night = state.sleep();
      came.push({ day: state.day, ...night });
      for (const plot of state.plots) Object.assign(plot, { crop: plot.crop ?? crop, pest: null, pestNights: 0 });
    }
    return came;
  }

  it('come sometimes, never in the first days, and never in crowds', () => {
    const came = nights('lua', 200);
    expect(came.filter((n) => n.day < 4).every((n) => n.pests.length === 0)).toBe(true);
    expect(came.every((n) => n.pests.length <= 3)).toBe(true);
    const total = came.reduce((sum, n) => sum + n.pests.length, 0);
    expect(total).toBeGreaterThan(100);
  });

  it('only eat what they like, and snails only come with rain', () => {
    for (const crop of CROP_IDS) {
      for (const { day, pests } of nights(crop, 60)) {
        for (const pest of pests) {
          expect(PESTS[pest].likes as readonly string[]).toContain(crop);
          if (pest === 'oc') expect(isWet(weatherOn(day))).toBe(true);
        }
      }
    }
  });

  it('stop growth, and eat the plant on the fifth night', () => {
    const state = farm();
    Object.assign(state.plots[0], { tilled: true, crop: 'bap', watered: true, pest: 'chuot' });
    state.sleep();
    expect(state.plots[0]).toMatchObject({ growth: 0, pestNights: 1 });
    for (let night = 2; night < 5; night++) expect(state.sleep().eaten).toEqual([]);
    expect(state.sleep().eaten).toEqual(['bap']);
    expect(state.plots[0]).toMatchObject({ tilled: true, crop: null, pest: null, fed: null });
  });

  it.each(PEST_IDS)('can be dealt with: %s', (pest) => {
    const state = farm();
    const { cure } = PESTS[pest];
    Object.assign(state.goods, { thuoc_ray: 0, thuoc_sau: 0 });
    Object.assign(state.plots[0], { tilled: true, crop: 'lua', pest });
    if (cure) {
      expect(state.blockedReason(0, 'lua')).toBe('pest');
      expect(GOODS[cure].buyPrice).toBeGreaterThan(0);
      state.goods[cure] = 1;
    }
    expect(state.work(0, 'lua')).toEqual({});
    expect(state.plots[0].pest).toBeNull();
    expect(cure ? state.goods[cure] : state.goods.oc).toBe(cure ? 0 : 1);
  });

  it('stay away from lemongrass and the plots beside it', () => {
    const state = farm();
    for (const plot of state.plots) Object.assign(plot, { tilled: true, crop: 'lua' });
    state.plots[1].crop = 'sa';
    for (let i = 0; i < 300; i++) {
      for (const plot of state.plots) Object.assign(plot, { crop: plot.crop ?? 'lua', growth: 0, pest: null, pestNights: 0 });
      state.sleep();
      expect([0, 1, 2].map((p) => state.plots[p].pest)).toEqual([null, null, null]);
    }
  });
});

describe('weather', () => {
  const days = Array.from({ length: 400 }, (_, i) => i + 1);

  it('starts fine and brings every kind, mostly sun', () => {
    expect([weatherOn(1), weatherOn(2)]).toEqual(['nang', 'nang']);
    const count = (id: string) => days.filter((day) => weatherOn(day) === id).length;
    for (const id of ['mua', 'dong', 'gat']) expect(count(id)).toBeGreaterThan(20);
    expect(count('nang')).toBeGreaterThan(count('mua'));
  });

  it('waters the field when it rains and tires people when it is hot', () => {
    const wet = days.find((day) => isWet(weatherOn(day)))!;
    const hot = days.find((day) => weatherOn(day) === 'gat')!;
    const state = farm();
    Object.assign(state.plots[0], { tilled: true, crop: 'khom' });
    state.day = wet - 1;
    state.sleep();
    expect(state.plots.map((p) => p.watered).slice(0, 2)).toEqual([true, false]);
    state.day = hot - 1;
    state.sleep();
    expect(state.energy).toBeLessThan(MAX_ENERGY);
    expect(state.eat('ca_phe')).toBe(false);
  });
});

describe('better tools', () => {
  it('tills for one energy with the steel hoe', () => {
    const state = farm();
    state.tools.hoe = true;
    state.work(0, 'lua');
    expect(state.energy).toBe(MAX_ENERGY - 1);
  });

  it('cuts the plots beside it, but never the far end of the next row', () => {
    const state = ripe('lua', 4, 5, 6);
    state.tools.sickle = true;
    expect(state.work(5, 'lua')).toEqual({ lua: 2 });
    expect(state.isRipe(6)).toBe(true);
  });

  it('waters only plots that need it', () => {
    const state = farm();
    state.tools.can = true;
    Object.assign(state.plots[1], { tilled: true, crop: 'lua' });
    Object.assign(state.plots[2], { tilled: true, crop: 'lua' });
    state.work(1, 'lua');
    expect([0, 1, 2, 3].map((i) => state.plots[i].watered)).toEqual([false, true, true, false]);
  });

  it('can be bought once', () => {
    const state = farm();
    expect(state.buyTool('can')).toBe(false);
    state.money = 400;
    expect(state.buyTool('can')).toBe(true);
    expect(state.buyTool('can')).toBe(false);
    expect(state.money).toBe(250);
  });
});

describe('basket and trade', () => {
  it('keeps back what somebody asked for, pays them once, and moves on', () => {
    const state = farm();
    state.money = 0;
    state.harvest.lua = 4;
    expect(state.sell('lua', 99)).toBe(12);
    expect(state.deliver('ma')).toBeNull();
    expect(state.deliver('ti')).not.toBeNull();
    expect(state.deliver('ti')).toBeNull();
    expect(state.money).toBe(12 + QUESTS[0].money);
    expect(QUESTS[state.quest].from).toBe('ma');
  });

  it('hands over the gift that comes with a request', () => {
    const state = farm();
    state.quest = 1;
    state.goods.dien_dien = 2;
    expect(state.deliver('ma')).not.toBeNull();
    expect(state.goods).toMatchObject({ dien_dien: 0, banh_it: 2 });
  });

  it('sells seeds only once they are open and affordable', () => {
    const state = farm();
    expect(state.buySeed('khom')).toBe(false);
    state.earned = CROPS.khom.opens;
    expect(state.buySeed('khom')).toBe(true);
    state.money = 2;
    expect(state.buySeed('muong')).toBe(false);
  });

  it('can always open the crop the next request needs', () => {
    let paid = 0;
    for (const { want, money } of QUESTS) {
      // Selling the crops already open makes up the rest, so a request may ask for a crop a little further on.
      if (want in CROPS) expect(CROPS[want as CropId].opens).toBeLessThanOrEqual(paid + 250);
      paid += money;
    }
  });

  it('never sells a negative, fractional or missing amount', () => {
    const state = farm();
    state.harvest.dua = 1;
    expect(state.sell('dua', -3)).toBe(0);
    expect(state.sell('dua', 0.5)).toBe(0);
    expect(state.sell('phan', 1)).toBe(0);
    expect(state.harvest.dua).toBe(1);
  });

  it('feeds the player only when it helps', () => {
    const state = farm();
    state.goods.ca_phe = 1;
    expect(state.eat('ca_phe')).toBe(false);
    state.energy = MAX_ENERGY - 10;
    expect(state.eat('ca_phe')).toBe(true);
    expect(state.energy).toBe(MAX_ENERGY);
    expect(state.eat('ca_phe')).toBe(false);
    expect(state.eat('dien_dien')).toBe(false);
  });

  it('gets one bánh ít a day from má', () => {
    const state = farm();
    expect([state.takeFromMa(), state.takeFromMa()]).toEqual([true, false]);
    state.sleep();
    expect(state.takeFromMa()).toBe(true);
  });

  it('notices a player who can never earn again', () => {
    const state = farm();
    state.money = 0;
    expect(state.isStuck()).toBe(false);
    state.seeds.lua = 0;
    expect(state.isStuck()).toBe(true);
    state.harvest.lua = 2;
    expect(state.isStuck()).toBe(true);
    state.harvest.lua = 3;
    expect(state.isStuck()).toBe(false);
  });
});

describe('gathering', () => {
  it('has four finds a day, six after a storm, each taken once, and new ones tomorrow', () => {
    for (let day = 1; day < 60; day++) expect(forageOn(day).slice(0, 8).filter(Boolean)).toHaveLength(weatherOn(day) === 'dong' ? 6 : 4);
    const state = farm();
    const spot = forageOn(1).findIndex(Boolean);
    const found = state.forage(spot)!;
    expect(state.goods[found]).toBe(1);
    expect(state.forage(spot)).toBeNull();
    expect(state.forage(FORAGE_SPOTS)).toBeNull();
    state.sleep();
    expect(state.foraged).toEqual([]);
  });

  it('brings every kind within three days', () => {
    expect(new Set([1, 2, 3].flatMap((day) => forageOn(day).slice(0, 8).filter(Boolean))).size).toBe(3);
  });
});

it('accepts Vietnamese names and tidies them', () => {
  expect(cleanName('  Út   Mười ')).toBe('Út Mười');
  expect(cleanName(' \n\u200b ')).toBe('');
  expect(Array.from(cleanName('a'.repeat(50))).length).toBe(16);
});

describe('saving', () => {
  it('comes back the same', () => {
    const state = farm();
    state.work(3, 'lua');
    state.work(3, 'lua');
    state.work(3, 'phan' as Held);
    state.forage(forageOn(1).findIndex(Boolean));
    expect(parseFarm(JSON.stringify(state))).toEqual(state);
  });

  const broken = (change: object) => JSON.stringify({ ...farm().toJSON(), ...change });
  const plots = (change: object) => broken({ plots: farm().plots.map((p, i) => (i ? p : { ...p, ...change })) });
  it.each([
    ['not JSON', 'x{'],
    ['null', 'null'],
    ['no plots', broken({ plots: [] })],
    ['negative money', broken({ money: -5 })],
    ['no name', broken({ playerName: ' ' })],
    ['missing goods', broken({ goods: {} })],
    ['a request that does not exist', broken({ quest: 99 })],
    ['a crop that does not exist', plots({ tilled: true, crop: 'toString' })],
    ['a crop on untilled ground', plots({ crop: 'lua' })],
    ['a pest that does not exist', plots({ tilled: true, crop: 'lua', pest: 'rong' })],
    ['fertiliser on bare ground', plots({ tilled: true, fed: 'phan' })],
    ['a crop older than it can get', plots({ tilled: true, crop: 'lua', growth: 9 })],
  ])('refuses a broken save: %s', (_label, text) => {
    expect(parseFarm(text)).toBeNull();
  });
});

it('wears the player out in the water, but never below nothing', () => {
  const state = new FarmState('Út');
  const before = state.energy;
  for (let i = 0; i < 80; i++) state.wade(0.1);
  expect(state.energy).toBe(before - 2);
  for (let i = 0; i < 5000; i++) state.wade(0.1);
  expect(state.energy).toBe(0);
  expect(state.weary).toBe(true);
});

it('keeps the hour in the save and wakes up in the morning', () => {
  const state = new FarmState('Út');
  state.pass(125.5);
  expect(parseFarm(JSON.stringify(state))!.hour).toBeCloseTo(8.33, 1);
  state.pass(9999);
  expect(state.hour).toBe(22.5);
  state.sleep();
  expect(state.hour).toBe(6.25);
});

describe('what has to be in the hand', () => {
  it('asks for the hoe, seeds, the can and the sickle in turn, and never twice', () => {
    const state = new FarmState('Út');
    expect(state.toTake(0, 'lua')).toBe('hoe');
    expect(state.toTake(0, 'hoe')).toBeNull();
    state.work(0, 'hoe');
    expect(state.toTake(0, 'hoe')).toBe('lua');
    // The seed chosen last goes on being sown while there is any.
    state.seeds.cai = 1;
    state.seeds.muong = 1;
    expect([state.toTake(0, 'hoe', 'cai'), state.toTake(0, 'hoe', 'khoai')]).toEqual(['cai', 'muong']);
    state.work(0, 'lua');
    expect(state.toTake(0, 'lua')).toBe('can');
    state.work(0, 'can');
    expect(state.plots[0].watered).toBe(true);
    expect(state.toTake(0, 'can')).toBeNull();
    state.plots[0].growth = CROPS.lua.days;
    expect(state.toTake(0, 'can')).toBe('sickle');
  });
  it('digs sweet potatoes with the hoe and picks tomatoes by hand', () => {
    const state = new FarmState('Út');
    Object.assign(state.plots[0], { tilled: true, crop: 'khoai', growth: CROPS.khoai.days });
    Object.assign(state.plots[1], { tilled: true, crop: 'ca_chua', growth: CROPS.ca_chua.days });
    expect(state.toTake(0, 'can')).toBe('hoe');
    expect(state.toTake(1, 'can')).toBeNull();
  });
});

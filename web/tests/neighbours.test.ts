import { describe, expect, it } from 'vitest';
import { findWay } from '../src/play/guide';
import { FarmState } from '../src/rules/farm-state';
import { bond, BONDS, NEIGHBOUR_IDS, NEIGHBOURHOOD, stopOf } from '../src/rules/neighbours';
import { parseFarm } from '../src/rules/save';
import { canStand, START } from '../src/world/layout';

const farm = (more: Partial<FarmState> = {}) => Object.assign(new FarmState('Út'), { quest: 6, helped: 1 }, more);
const friend = (id: keyof FarmState['bonds'], more: Partial<FarmState> = {}) => { const f = farm(more); f.bonds[id] = BONDS[1]; return f; };

describe('everybody in the hamlet', () => {
  it.each(NEIGHBOUR_IDS)('%s stands on solid ground all day, where the player can walk to', (id) => {
    for (const stop of NEIGHBOURHOOD[id].day) {
      expect(canStand(stop), `${stop.x}, ${stop.z}`).toBe(true);
      expect(findWay(START, stop).length, `${stop.x}, ${stop.z}`).toBeGreaterThan(3);
    }
  });
  it('is out by day and in by night', () => {
    for (const id of NEIGHBOUR_IDS) expect([stopOf(id, 3), stopOf(id, 22)], id).toEqual([null, null]);
    expect(stopOf('thay-sau', 17)?.from).toBe(15.5);
  });
});

it('a word a day and a present a day bring people closer', () => {
  const f = farm();
  f.goods.trung = 2;
  expect([f.chat('di-tu'), f.chat('di-tu'), f.bonds['di-tu']]).toEqual([false, false, 2]);
  expect([f.present('di-tu')?.want, f.present('di-tu'), f.goods.trung, f.bonds['di-tu']]).toEqual(['trung', null, 1, 9]);
  f.sleep();
  expect([f.chatted, f.given]).toEqual([[], []]);
  expect(bond(BONDS[2])).toBe(3);
  expect(parseFarm(JSON.stringify(f))!.bonds['di-tu']).toBe(9);
});

it('nothing that was promised to somebody is given away', () => {
  const f = farm({ quest: 0, helped: 0 });
  f.harvest.lua = 3;
  expect(f.presentFor('ba-bay')).toBeNull();
});

describe('good friends help', () => {
  it('with a coffee, fruit, water and eggs by morning', () => {
    const f = farm();
    for (const id of ['di-tu', 'be-men', 'anh-lua', 'chu-hau'] as const) f.bonds[id] = BONDS[1];
    Object.assign(f.plots[0], { tilled: true, crop: 'bi' });
    Object.assign(f.plots[20], { tilled: true, crop: 'bi' });
    f.harvest.muong = 1;
    f.feedHens();
    f.sleep();
    expect([f.goods.ca_phe, f.goods.dua_xiem + f.goods.chuoi, f.plots[0].watered, f.plots[20].watered, f.eggs]).toEqual([1, 1, true, false, 5]);
  });
  it('with a night less in the crock and better pay', () => {
    const f = friend('ba-bay');
    f.goods.trung = 4;
    f.cook('trung_muoi');
    f.sleep(); f.sleep();
    expect(f.openCrock(0)).toBe('trung_muoi');
    const g = friend('co-thao', { quest: 0, helped: 0 });
    g.harvest.lua = 3;
    expect(g.deliver('ti')?.request.money).toBe(72);
  });
});

import { parseFarm } from '../src/rules/save';
import { expect, it } from 'vitest';
import { FarmState, TRAP_SPOTS } from '../src/rules/farm-state';
import { ANGLING, canStand, shore, TRAPS } from '../src/world/layout';
import { appetite, bite, catchOf, FISH_IDS, lottery, springOn, ticketsSoldOn, tideAt, tideName, TICKET_PRICE } from '../src/rules/river';

it('turns the tide twice a day, higher at the full and new moon', () => {
  const range = (day: number) => {
    const levels = Array.from({ length: 97 }, (_, i) => tideAt(day, i / 4));
    return Math.max(...levels) - Math.min(...levels);
  };
  expect(springOn(1)).toBeCloseTo(1);
  expect(springOn(8)).toBeLessThan(0.1);
  expect(range(1)).toBeGreaterThan(range(8) * 2);
  // Never so high that the beds flood, never so low that the ditches run dry.
  for (let day = 1; day < 60; day++) for (let h = 0; h < 24; h++) expect(Math.abs(tideAt(day, h))).toBeLessThan(0.2);
  const names = new Set(Array.from({ length: 24 }, (_, h) => tideName(3, h)));
  expect([...names].sort()).toEqual(['dung', 'lon', 'rong']);
});

it('makes fish hungrier in running water', () => {
  const hours = Array.from({ length: 17 }, (_, i) => 6 + i);
  const slack = hours.filter((h) => tideName(2, h) === 'dung');
  const running = hours.filter((h) => tideName(2, h) !== 'dung');
  const mean = (list: number[]) => list.reduce((sum, h) => sum + appetite(2, h), 0) / list.length;
  expect(mean(running)).toBeGreaterThan(mean(slack));
  for (let i = 0; i < 100; i++) expect(FISH_IDS).toContain(bite(2, 9, i / 100));
});

it('fills nets better at nước rong', () => {
  const haul = (from: number) => Array.from({ length: 40 }, (_, i) => from + i * 15).reduce((sum, day) => sum + catchOf('luoi', day, 1).length, 0);
  expect(haul(1)).toBeGreaterThan(haul(8) * 1.3);
});

it('keeps traps in the water until morning, then gives the gear back', () => {
  const state = new FarmState('Út');
  expect(state.setTrap(0, 'luoi')).toBe(false);
  state.money = 100;
  expect(state.buyGood('luoi')).toBe(true);
  expect(state.setTrap(0, 'luoi')).toBe(true);
  expect(state.liftTrap(0)).toBeNull();
  state.sleep();
  const again = parseFarm(JSON.stringify(state))!;
  expect(again.traps).toEqual(state.traps);
  const caught = again.liftTrap(0)!;
  expect(caught.length).toBeGreaterThan(0);
  expect(again.goods.luoi).toBe(1);
  expect(FISH_IDS.reduce((sum, id) => sum + again.goods[id], 0)).toBe(caught.length);
  expect(again.sell(caught[0], 1)).toBeGreaterThan(0);
});

it('opens saves from before there was fishing', () => {
  const old = JSON.parse(JSON.stringify(new FarmState('Út')));
  for (const id of [...FISH_IDS, 'cau_cam', 'luoi', 've_so']) delete old.goods[id];
  delete old.tools.can_cau;
  delete old.traps;
  delete old.gender;
  delete old.minute;
  const state = parseFarm(JSON.stringify(old))!;
  expect(state.goods.luoi).toBe(0);
  expect(state.tools.can_cau).toBe(false);
  expect(state.gender).toBe('nu');
  old.traps = [{ kind: 'bom', day: 1 }, null, null, null];
  expect(parseFarm(JSON.stringify(old))).toBeNull();
});

it('pays the lottery rarely, and less than it takes in the long run', () => {
  let won = 0;
  let wins = 0;
  for (let day = 1; day <= 6000; day++) { const prize = lottery(day, 1); won += prize; wins += prize ? 1 : 0; }
  expect(wins / 6000).toBeGreaterThan(0.08);
  expect(wins / 6000).toBeLessThan(0.2);
  expect(won / 6000).toBeLessThan(TICKET_PRICE * 1.1);
  const days = Array.from({ length: 300 }, (_, i) => ticketsSoldOn(i + 1)).filter(Boolean).length;
  expect(days).toBeGreaterThan(60);
  expect(days).toBeLessThan(180);
});

it('puts rods and traps where people can reach them', () => {
  expect(TRAPS).toHaveLength(TRAP_SPOTS);
  for (const place of ANGLING) {
    expect(canStand(place)).toBe(true);
    expect(shore({ x: place.x + Math.sin(place.face) * 3.3, z: place.z + Math.cos(place.face) * 3.3 })).toBeGreaterThan(0.5);
  }
  for (const place of TRAPS) {
    expect(shore(place)).toBeGreaterThan(0.2);
    const near = Array.from({ length: 16 }, (_, i) => ({ x: place.x + Math.sin(i * 0.4) * 1.2, z: place.z + Math.cos(i * 0.4) * 1.2 }));
    expect(near.some(canStand)).toBe(true);
  }
});

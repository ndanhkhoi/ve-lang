/** The river: when it rises and falls, and what swims in it. The same for everybody on the same day. */

import { type GoodId, priceOn, type Wanted } from './goods';
import { isWet, luck, weatherOn } from './weather';

/** Days from one spring tide to the next, as the moon fills and empties. */
const HALF_MOON = 15;
/** Hours between two high waters. */
const TURN = 12.4;

/** From 1 at nước rong (spring tide) to 0 at nước kém (neap tide). */
export const springOn = (day: number): number => 0.5 + 0.5 * Math.cos(((day - 1) / HALF_MOON) * Math.PI * 2);

/** How far the water stands above (or below) its middle level, in metres. High water comes 50 minutes later every day. */
export function tideAt(day: number, hour: number): number {
  const high = (5 + (day - 1) * 0.83) % TURN;
  return (0.06 + 0.13 * springOn(day)) * Math.cos(((hour - high) / TURN) * Math.PI * 2);
}
/** Metres an hour: positive while nước lớn comes in, negative while nước ròng goes out. */
export const currentAt = (day: number, hour: number): number => (tideAt(day, hour + 0.1) - tideAt(day, hour - 0.1)) / 0.2;

export type TideId = 'lon' | 'rong' | 'dung';
export const TIDE_NAME: Record<TideId, string> = { lon: 'Nước lớn', rong: 'Nước ròng', dung: 'Nước đứng' };
export function tideName(day: number, hour: number): TideId {
  const speed = currentAt(day, hour);
  return Math.abs(speed) < 0.018 ? 'dung' : speed > 0 ? 'lon' : 'rong';
}

export const FISH_IDS = ['ca_ro', 'ca_loc', 'ca_tre', 'ca_linh', 'tom'] as const;
export type FishId = (typeof FISH_IDS)[number];

/** Fish feed when the water runs, and in rain. From 0.25 (slack water) to 1. */
export function appetite(day: number, hour: number): number {
  const running = Math.min(1, Math.abs(currentAt(day, hour)) / 0.09);
  return Math.min(1, 0.3 + 0.55 * running + (isWet(weatherOn(day)) ? 0.15 : 0));
}

/** Which fish takes the hook: `draw` from 0 to 1. Snakehead and catfish come out at dusk, dawn and in muddy water. */
export function bite(day: number, hour: number, draw: number): FishId {
  const dim = hour < 7.5 || hour > 16.5 || isWet(weatherOn(day));
  const shares: [FishId, number][] = dim ? [['ca_ro', 0.3], ['ca_loc', 0.24], ['ca_tre', 0.3], ['ca_linh', 0.06], ['tom', 0.1]] : [['ca_ro', 0.52], ['ca_loc', 0.1], ['ca_tre', 0.1], ['ca_linh', 0.22], ['tom', 0.06]];
  let left = draw;
  for (const [id, share] of shares) if ((left -= share) < 0) return id;
  return 'ca_ro';
}

export const TRAP_IDS = ['cau_cam', 'luoi'] as const;
export type TrapId = (typeof TRAP_IDS)[number];

/** What is in a trap the morning after it was set. A spring tide fills the nets; a set hook holds one fish at most. */
export function catchOf(kind: TrapId, day: number, spot: number): FishId[] {
  const spring = springOn(day);
  const roll = (k: number) => luck(day, spot, 11 + k);
  if (kind === 'cau_cam') {
    const [a, b] = [roll(0), roll(1)];
    return a < 0.62 + 0.25 * spring ? [b < 0.42 ? 'ca_loc' : b < 0.82 ? 'ca_tre' : 'ca_ro'] : [];
  }
  const many = Math.round(1 + 4 * spring * roll(2) + 2 * roll(3));
  return Array.from({ length: many }, (_, i): FishId => {
    const draw = roll(20 + i);
    return draw < 0.5 ? 'ca_linh' : draw < 0.78 ? 'ca_ro' : draw < 0.92 ? 'tom' : 'ca_loc';
  });
}

/** Cô Sáu walks the lane with her lottery tickets about one day in three, never in the rain. */
export const ticketsSoldOn = (day: number): boolean => day > 2 && !isWet(weatherOn(day)) && luck(day, 41) < 0.5;
export const TICKET_PRICE = 5;
/** Money back from `tickets` tickets bought on `day`; nearly always nothing. */
export function lottery(day: number, tickets: number): number {
  let won = 0;
  for (let i = 0; i < tickets; i++) {
    const draw = luck(day, i, 43);
    won += draw < 0.004 ? 600 : draw < 0.03 ? 60 : draw < 0.13 ? 10 : 0;
  }
  return won;
}

/** What mending the old boat at the landing costs. */
export const BOAT_PRICE = 250;

/** The floating market gathers at daybreak and has scattered by mid-morning. Goods from a boat fetch more there, and best of all what comes out of the wild. */
export const FLOAT_HOURS = { from: 5.5, to: 9.5 } as const;
export const floatOpen = (hour: number): boolean => hour >= FLOAT_HOURS.from && hour < FLOAT_HOURS.to;
const WILD_GOODS: GoodId[] = ['mat_ong', 'guong_sen', 'bong_sung', 'dien_dien', 'cua', 'nam_rom'];
export const floatPrice = (id: Wanted, day: number): number => Math.ceil(priceOn(id, day) * (WILD_GOODS.includes(id as GoodId) ? 1.5 : 1.25));
export const NOODLES = { price: 12, energy: 14 } as const;

/** Rừng tràm: honey in the trees and lotus round the islets, in four of eight places every day. */
export const WILD_SPOTS = 8;
export const wildOn = (day: number): ('mat_ong' | 'guong_sen' | null)[] =>
  Array.from({ length: WILD_SPOTS }, (_, spot) => ((spot + day) % 2 ? null : luck(day, spot, 71) < 0.38 ? 'mat_ong' : 'guong_sen'));

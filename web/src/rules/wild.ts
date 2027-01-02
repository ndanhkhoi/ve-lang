/** What lies about for anybody to pick up. */

import type { GoodId } from './goods';
import { isWet, luck, weatherOn } from './weather';

/** Places round the house, and after them the ones out in the fields. */
const HOME_SPOTS = 8;
export const FORAGE_SPOTS = 12;
const FORAGE: GoodId[] = ['dua_xiem', 'chuoi', 'dien_dien'];

/** What lies around on a given day: the same for everybody, different every day. */
export function forageOn(day: number): (GoodId | null)[] {
  const spots: (GoodId | null)[] = Array(FORAGE_SPOTS).fill(null);
  // A storm shakes more down than an ordinary night.
  const finds = weatherOn(day) === 'dong' ? 6 : 4;
  for (let i = 0; i < finds; i++) {
    const spot = (day * 3 + i * 3) % HOME_SPOTS;
    spots[spot] = i >= 4 ? 'dua_xiem' : FORAGE[(day + i) % FORAGE.length];
  }
  // Out in the fields: water lilies every other morning or so, crabs and straw mushrooms after rain.
  const wet = isWet(weatherOn(day)) || (day > 1 && isWet(weatherOn(day - 1)));
  for (let spot = HOME_SPOTS; spot < FORAGE_SPOTS - 1; spot++) {
    const draw = luck(day, spot, 61);
    spots[spot] = wet && draw < 0.5 ? 'cua' : draw < 0.75 ? 'bong_sung' : null;
  }
  spots[FORAGE_SPOTS - 1] = wet ? 'nam_rom' : null;
  return spots;
}
/** Water lilies close before noon. */
export const LILY_HOUR = 11;
export const stillThere = (id: GoodId | null, hour: number): boolean => id !== null && (id !== 'bong_sung' || hour < LILY_HOUR);

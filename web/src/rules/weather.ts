/** The sky and the calendar: seasons, weather, and the luck of a day. */


export const MAX_ENERGY = 40;
/** Two weeks of sun, two weeks of rain, and round again. */
export type Season = 'nang' | 'mua';
export const SEASON_DAYS = 14;
export const seasonOn = (day: number): Season => (Math.floor((day - 1) / SEASON_DAYS) % 2 ? 'mua' : 'nang');
export const WEATHER = {
  nang: { name: 'Nắng đẹp' },
  mua: { name: 'Mưa' },
  dong: { name: 'Mưa dông' },
  gat: { name: 'Nắng gắt' },
} as const;
export type WeatherId = keyof typeof WEATHER;
const HOT_DAY_ENERGY = 32;

/** A number from 0 to 1 that is always the same for the same day and place. */
export function luck(...seeds: number[]): number {
  let h = 2166136261;
  for (const seed of seeds) h = Math.imul(h ^ (seed + 0x9e3779b9), 16777619) ^ (h >>> 13);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** The first two days are always fine, so a new player learns to water. */
export function weatherOn(day: number): WeatherId {
  if (day <= 2) return 'nang';
  const draw = luck(day, 7);
  return seasonOn(day) === 'nang'
    ? draw < 0.54 ? 'nang' : draw < 0.74 ? 'mua' : draw < 0.8 ? 'dong' : 'gat'
    : draw < 0.34 ? 'nang' : draw < 0.75 ? 'mua' : draw < 0.94 ? 'dong' : 'gat';
}
export const isWet = (weather: WeatherId): boolean => weather === 'mua' || weather === 'dong';
export const maxEnergyOn = (day: number): number => (weatherOn(day) === 'gat' ? HOT_DAY_ENERGY : MAX_ENERGY);

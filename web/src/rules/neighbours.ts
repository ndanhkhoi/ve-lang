import type { Wanted } from './farm-state';

/** The rest of the hamlet: when each of them is where, what they like to be given, and how they help a friend. */

/** One stop in somebody's day: from this hour on they are here, looking this way (radians, 0 is south). */
export type Stop = { from: number; x: number; z: number; turn: number };
export type Neighbour = {
  name: string;
  /** Everything from the garden, the water or the kitchen that makes them happy. */
  likes: readonly Wanted[];
  /** Their day, in order. Before the first stop and after `home` they are indoors. */
  day: readonly Stop[];
  home: number;
};
export const NEIGHBOURHOOD = {
  'di-tu': { name: 'Dì Tư', likes: ['dua_xiem', 'chuoi', 'mut_khom', 'trung'], home: 20, day: [{ from: 5.5, x: -31.4, z: 20.9, turn: Math.PI }] },
  'co-thao': { name: 'Cô Thảo', likes: ['guong_sen', 'khoai', 'dua_leo', 'bap'], home: 18, day: [{ from: 6.5, x: 11.6, z: 18.9, turn: -2.6 }, { from: 11, x: -30.2, z: 19.7, turn: -2.4 }, { from: 13.5, x: 18.2, z: 18.95, turn: 2.9 }] },
  'ong-nam': { name: 'Ông Năm', likes: ['ca_loc', 'kho_ca_loc', 'mam_ca_linh', 'ot'], home: 19, day: [{ from: 6, x: -34.6, z: 15.9, turn: 2.6 }, { from: 14, x: -12.4, z: 16.3, turn: -2.9 }] },
  'ba-bay': { name: 'Bà Bảy', likes: ['lua', 'mat_ong', 'trung', 'bi'], home: 18.5, day: [{ from: 5.5, x: -51.1, z: 19.4, turn: Math.PI }, { from: 11, x: -24.6, z: 18.95, turn: 2.8 }] },
  'be-men': { name: 'Bé Mén', likes: ['bap', 'dua', 'banh_it', 'khom'], home: 18, day: [{ from: 7, x: 10.4, z: 19.1, turn: 1.5 }, { from: 11, x: -3.2, z: 12.6, turn: 0.4 }, { from: 14.5, x: -3.9, z: 16.9, turn: 0.2 }] },
  'chu-hau': { name: 'Chú Út Hậu', likes: ['lua', 'oc', 'ca_ro', 'trung_muoi'], home: 18.5, day: [{ from: 5.8, x: 34.5, z: 19.1, turn: 0.6 }, { from: 12, x: 26.8, z: 16.4, turn: 2.7 }] },
  'anh-lua': { name: 'Anh Hai Lúa', likes: ['banh_tet', 'ca_tre', 'muong', 'cua'], home: 19, day: [{ from: 5.8, x: 41, z: 16.5, turn: 2.6 }, { from: 11.5, x: 30.4, z: 18.9, turn: -2.6 }, { from: 14, x: 46, z: 19, turn: 0.3 }] },
  'thay-sau': { name: 'Thầy Sáu', likes: ['dien_dien', 'bong_sung', 'ca_chua', 'nam_rom'], home: 21.5, day: [{ from: 7.5, x: -33.6, z: 19.8, turn: 2.7 }, { from: 15.5, x: 6.4, z: 19, turn: 2.9 }] },
} as const satisfies Record<string, Neighbour>;
export type NeighbourId = keyof typeof NEIGHBOURHOOD;
export const NEIGHBOUR_IDS = Object.keys(NEIGHBOURHOOD) as NeighbourId[];
export const isNeighbour = (id: string): id is NeighbourId => Object.hasOwn(NEIGHBOURHOOD, id);

/** Points for a word a day and for a present; at each step the friendship grows, and at the second they start to help. */
export const WORD_POINTS = 2;
export const PRESENT_POINTS = 7;
export const BONDS = [14, 40, 90] as const;
export const bond = (points: number): number => BONDS.filter((at) => points >= at).length;
/** From this step on somebody does their favour. */
export const HELPS_FROM = 2;

/** Where somebody is meant to be at this hour; null while they are indoors. */
export function stopOf(id: NeighbourId, hour: number): Stop | null {
  const { day, home }: Neighbour = NEIGHBOURHOOD[id];
  return hour >= home ? null : day.findLast(({ from }) => hour >= from) ?? null;
}

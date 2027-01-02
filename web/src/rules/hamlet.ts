/** Life in the hamlet beyond the garden: the morning market, neighbours' requests, friendship, the book of finds, and a nicer home. */

import type { Person } from './farm-state';
import { CROP_IDS, CROPS, type GoodId, GOODS, isCrop, priceOn, sellPrice, type Wanted } from './goods';
import { RECIPE_IDS } from './homestead';
import { FISH_IDS } from './river';
import { luck } from './weather';

/** What somebody would like to have, and what they give for it. */
export type Request = { from: Friend; want: Wanted; amount: number; money: number; gift?: [GoodId, number] };
export type Friend = Exclude<Person, 'co-sau'>;
export const FRIENDS: Friend[] = ['ma', 'ba', 'ti', 'bac-ba'];

/** The market is over by eleven. */
export const MARKET_HOURS = { from: 6, to: 11 } as const;
export const marketOpen = (hour: number): boolean => hour >= MARKET_HOURS.from && hour < MARKET_HOURS.to;
/** What the boats are short of today: two kinds of crop and one from the water. They pay half as much again for it. */
export function hotGoods(day: number, earned: number): Wanted[] {
  const grown = CROP_IDS.filter((id) => earned >= CROPS[id].opens);
  const first = Math.floor(luck(day, 11) * grown.length);
  const second = (first + 1 + Math.floor(luck(day, 13) * (grown.length - 1))) % grown.length;
  return [grown[first], grown[second], FISH_IDS[Math.floor(luck(day, 17) * FISH_IDS.length)]];
}
/** Everything else goes for a little less or more than at bác Ba's, and differently every day. */
export function marketPrice(id: Wanted, day: number, earned: number): number {
  const base = priceOn(id, day);
  if (!base) return 0;
  const place = [...CROP_IDS, ...Object.keys(GOODS)].indexOf(id);
  return hotGoods(day, earned).includes(id) ? Math.ceil(base * 1.5) : Math.max(1, Math.round(base * (0.9 + 0.3 * luck(day, 19, place))));
}

/** What each of them likes to ask for. */
const TASTES: Record<Friend, Wanted[]> = {
  ti: ['lua', 'khoai', 'dua', 'bap', 'chuoi', 'dua_xiem', 'ca_ro', 'khom'],
  ma: ['muong', 'cai', 'dien_dien', 'dua_leo', 'ca_chua', 'ca_linh', 'bi', 'ca', 'sa'],
  ba: ['khoai', 'ca_loc', 'ca_tre', 'dua_xiem', 'dau_bap', 'bap', 'muong'],
  'bac-ba': ['ot', 'dua', 'khom', 'bi', 'ca_chua', 'tom', 'ca_loc', 'sa', 'ca'],
};
/** One request a day, once the first six are done: only for what the player can already get, and worth more than selling it. */
export function requestOn(day: number, earned: number, fishes: boolean): Request {
  const had = (id: Wanted) => (isCrop(id) ? earned >= CROPS[id].opens : fishes || !(FISH_IDS as readonly string[]).includes(id));
  // Early on not everybody has a wish that could be granted.
  const asking = FRIENDS.filter((id) => TASTES[id].some(had));
  const from = asking[Math.floor(luck(day, 23) * asking.length)];
  const can = TASTES[from].filter(had);
  const want = can[Math.floor(luck(day, 29) * can.length)];
  const wild = !isCrop(want);
  const amount = wild ? 1 + Math.floor(luck(day, 31) * 2) : 2 + Math.floor(luck(day, 31) * 4);
  return { from, want, amount, money: Math.ceil((sellPrice(want) * amount * 1.5) / 5) * 5 };
}

/** Points at which a friendship grows, and the little present that comes with it. Every step also makes the player one stronger. */
export const CLOSER: { at: number; gift: [GoodId, number] }[] = [
  { at: 15, gift: ['banh_it', 2] }, { at: 40, gift: ['phan', 4] }, { at: 80, gift: ['ca_phe', 2] }, { at: 140, gift: ['kali', 5] },
];
export const TALK_POINTS = 2;
export const REQUEST_POINTS = 12;
export const closeness = (points: number): number => CLOSER.filter(({ at }) => points >= at).length;
/** Old friends go on giving: one more present every so many points after the last step. */
const OLD_FRIEND = 60;
const KEEPSAKES: [GoodId, number][] = [['ca_phe', 2], ['phan', 5], ['banh_it', 3], ['kali', 3]];
export const giftsGiven = (points: number): number => closeness(points) + Math.max(0, Math.floor((points - CLOSER.at(-1)!.at) / OLD_FRIEND));
export const giftOf = (step: number): [GoodId, number] => (step <= CLOSER.length ? CLOSER[step - 1].gift : KEEPSAKES[(step - CLOSER.length - 1) % KEEPSAKES.length]);

/** Sổ miệt vườn: everything the garden, the water and the banks can give, page by page, with a reward for a full page. */
type Page = { name: string; reward: number; readonly ids: readonly Wanted[] };
// The lists are read when they are needed: these rules and the farm's load each other.
export const PAGES = {
  vuon: { name: 'Vườn nhà', reward: 300, get ids() { return CROP_IDS; } } as Page,
  nuoc: { name: 'Dưới nước', reward: 150, get ids() { return FISH_IDS; } } as Page,
  bo: { name: 'Quanh bờ', reward: 60, ids: ['dua_xiem', 'chuoi', 'dien_dien', 'oc'] } as Page,
  rung: { name: 'Rừng tràm', reward: 200, ids: ['guong_sen', 'mat_ong'] } as Page,
  nha: { name: 'Nhà làm', reward: 250, get ids() { return ['trung', ...RECIPE_IDS] as Wanted[]; } } as Page,
  dong: { name: 'Ngoài đồng', reward: 120, ids: ['bong_sung', 'cua', 'nam_rom'] } as Page,
};
export type PageId = keyof typeof PAGES;
export const PAGE_IDS = Object.keys(PAGES) as PageId[];

/** Things for the yard, from the market stalls. Each makes coming home a little better: one more strength every morning. */
export const DECOR = {
  'd-sen': { name: 'Chum bông sen', price: 90 },
  'd-long-den': { name: 'Lồng đèn giấy', price: 120 },
  'd-bong-giay': { name: 'Chậu bông giấy', price: 180 },
  'd-ban-da': { name: 'Bộ bàn đá', price: 260 },
  mai: { name: 'Chậu mai vàng', price: 340 },
  'd-non-bo': { name: 'Hòn non bộ', price: 450 },
} as const;
export type DecorId = keyof typeof DECOR;
export const DECOR_IDS = Object.keys(DECOR) as DecorId[];

/** The week: day 1 is a Monday. */
export const weekday = (day: number): number => (day - 1) % 7;
export const WEEKDAY = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;
const weekOf = (day: number): number => Math.floor((day - 1) / 7);

/** Mâm cơm chiều: one dish from the garden or the water, eaten with ba má. */
export const SUPPER = { from: 17, to: 21.5, energy: 10, morning: 5, song: 3, points: 4, loved: 8, treatEvery: 5 } as const;
export const supperTime = (hour: number): boolean => hour >= SUPPER.from && hour < SUPPER.to;

/** What a big order pays, in times the usual price, after so many filled before it; the best suppliers are asked for a fourth thing. */
export const RANKS = [{ from: 0, times: 2 }, { from: 2, times: 2.25 }, { from: 5, times: 2.5 }, { from: 9, times: 3 }] as const;
export const rankOf = (deliveries: number): number => RANKS.findLastIndex(({ from }) => deliveries >= from);

/** Ghe lớn: at the weekend a big boat comes for three goods at once and pays double or more. Word of it goes round from Thursday on. */
export type BigOrder = { week: number; items: { want: Wanted; amount: number }[]; money: number };
export const BIG_POINTS = 18;
export const shipIsIn = (day: number): boolean => weekday(day) >= 5;
export function bigOrder(day: number, earned: number, fishes: boolean, deliveries = 0): BigOrder | null {
  if (weekday(day) < 3) return null;
  const week = weekOf(day);
  const grown = CROP_IDS.filter((id) => earned >= CROPS[id].opens);
  // The dearer half of what can be grown, so the order keeps pace with the garden.
  const dear = grown.slice(Math.max(0, grown.length - 6));
  const first = Math.floor(luck(week, 41) * dear.length);
  const second = (first + 1 + Math.floor(luck(week, 43) * (dear.length - 1))) % dear.length;
  const wild: Wanted[] = fishes ? [...FISH_IDS] : ['dua_xiem', 'chuoi'];
  const items = [
    { want: dear[first] as Wanted, amount: 3 + Math.floor(luck(week, 47) * 3) }, { want: dear[second] as Wanted, amount: 2 + Math.floor(luck(week, 53) * 3) },
    { want: wild[Math.floor(luck(week, 59) * wild.length)], amount: 2 },
  ];
  const rank = rankOf(deliveries);
  const more = dear.filter((id) => !items.some(({ want }) => want === id));
  if (rank >= 2 && more.length) items.push({ want: more[Math.floor(luck(week, 61) * more.length)], amount: 3 });
  return { week, items, money: Math.round(items.reduce((sum, { want, amount }) => sum + sellPrice(want) * amount, 0) * RANKS[rank].times) };
}

/** Sửa nhà cho ba má, one thing after another. Each makes every day a little easier. */
export const REPAIRS = {
  san: { name: 'Lót gạch lối đi', price: 400 },
  cong: { name: 'Dựng cổng lá dừa', price: 900 },
  ngoi: { name: 'Lợp mái ngói đỏ', price: 1800 },
  den: { name: 'Giăng đèn khắp sân', price: 3000 },
} as const;
export type RepairId = keyof typeof REPAIRS;
export const REPAIR_IDS = Object.keys(REPAIRS) as RepairId[];
export const REPAIR_ENERGY = 3;

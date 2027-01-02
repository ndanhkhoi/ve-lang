/** Everything that can be grown, found, bought or held: names, prices and what each is for. */

import { type Season, seasonOn } from './weather';

/** `again`: days until the same plant can be picked once more. `opens`: money earned in all before bác Ba sells it. */
export const CROPS = {
  muong: { name: 'Rau muống', days: 1, seedPrice: 3, sellPrice: 6, again: 0, opens: 0 },
  lua: { name: 'Lúa', days: 2, seedPrice: 5, sellPrice: 12, again: 0, opens: 0 },
  cai: { name: 'Cải xanh', days: 2, seedPrice: 4, sellPrice: 10, again: 0, opens: 0 },
  sa: { name: 'Sả', days: 3, seedPrice: 6, sellPrice: 14, again: 0, opens: 30 },
  khoai: { name: 'Khoai lang', days: 3, seedPrice: 7, sellPrice: 19, again: 0, opens: 60 },
  dua: { name: 'Dưa hấu', days: 3, seedPrice: 8, sellPrice: 22, again: 0, opens: 110 },
  dua_leo: { name: 'Dưa leo', days: 3, seedPrice: 16, sellPrice: 8, again: 1, opens: 180 },
  ot: { name: 'Ớt hiểm', days: 3, seedPrice: 18, sellPrice: 11, again: 2, opens: 250 },
  ca_chua: { name: 'Cà chua', days: 3, seedPrice: 21, sellPrice: 13, again: 2, opens: 360 },
  dau_bap: { name: 'Đậu bắp', days: 3, seedPrice: 19, sellPrice: 10, again: 1, opens: 460 },
  bap: { name: 'Bắp', days: 4, seedPrice: 10, sellPrice: 31, again: 0, opens: 850 },
  khom: { name: 'Khóm', days: 4, seedPrice: 12, sellPrice: 36, again: 0, opens: 600 },
  bi: { name: 'Bí đỏ', days: 5, seedPrice: 15, sellPrice: 52, again: 0, opens: 1250 },
  ca: { name: 'Cà tím', days: 4, seedPrice: 30, sellPrice: 18, again: 2, opens: 1800 },
} as const;
export type CropId = keyof typeof CROPS;
/** Cut with the sickle. Sweet potatoes are dug up with the hoe, and everything else is picked by hand. */
const CUT: readonly CropId[] = ['lua', 'cai', 'muong', 'sa'];
export const isCut = (crop: CropId): boolean => CUT.includes(crop);
export const isDug = (crop: CropId): boolean => crop === 'khoai';
export const CROP_IDS = Object.keys(CROPS) as CropId[];

/** What is at its best in each season. Everything still grows all year; rice and lemongrass never mind. */
const IN_SEASON: Record<Season, readonly CropId[]> = { nang: ['khoai', 'dua', 'ot', 'ca_chua', 'bap', 'khom'], mua: ['muong', 'cai', 'dua_leo', 'dau_bap', 'bi', 'ca'] };
export const inSeason = (id: string, day: number): boolean => (IN_SEASON[seasonOn(day)] as readonly string[]).includes(id);
const SEASON_BONUS = 1.2;

/** Things in the basket besides seeds and crops. `energy`: what eating one gives back. */
export const GOODS = {
  phan: { name: 'Phân chuồng', buyPrice: 6, sellPrice: 0, energy: 0 },
  dam: { name: 'Phân đạm', buyPrice: 9, sellPrice: 0, energy: 0 },
  kali: { name: 'Phân kali', buyPrice: 8, sellPrice: 0, energy: 0 },
  thuoc_sau: { name: 'Thuốc trừ sâu', buyPrice: 7, sellPrice: 0, energy: 0 },
  thuoc_ray: { name: 'Thuốc rầy', buyPrice: 7, sellPrice: 0, energy: 0 },
  bay_chuot: { name: 'Bẫy chuột', buyPrice: 8, sellPrice: 0, energy: 0 },
  oc: { name: 'Ốc bươu vàng', buyPrice: 0, sellPrice: 3, energy: 0 },
  dua_xiem: { name: 'Dừa xiêm', buyPrice: 0, sellPrice: 8, energy: 8 },
  chuoi: { name: 'Chuối', buyPrice: 0, sellPrice: 6, energy: 5 },
  dien_dien: { name: 'Bông điên điển', buyPrice: 0, sellPrice: 7, energy: 0 },
  bong_sung: { name: 'Bông súng', buyPrice: 0, sellPrice: 9, energy: 0 },
  cua: { name: 'Cua đồng', buyPrice: 0, sellPrice: 16, energy: 0 },
  nam_rom: { name: 'Nấm rơm', buyPrice: 0, sellPrice: 14, energy: 0 },
  mat_ong: { name: 'Mật ong rừng tràm', buyPrice: 0, sellPrice: 42, energy: 0 },
  guong_sen: { name: 'Gương sen', buyPrice: 0, sellPrice: 17, energy: 6 },
  trung: { name: 'Trứng gà', buyPrice: 0, sellPrice: 7, energy: 0 },
  trung_muoi: { name: 'Trứng muối', buyPrice: 0, sellPrice: 58, energy: 0 },
  kho_ca_loc: { name: 'Khô cá lóc', buyPrice: 0, sellPrice: 84, energy: 0 },
  mam_ca_linh: { name: 'Mắm cá linh', buyPrice: 0, sellPrice: 45, energy: 0 },
  banh_tet: { name: 'Bánh tét', buyPrice: 0, sellPrice: 92, energy: 18 },
  mut_khom: { name: 'Mứt khóm', buyPrice: 0, sellPrice: 190, energy: 0 },
  banh_it: { name: 'Bánh ít', buyPrice: 9, sellPrice: 0, energy: 10 },
  ca_phe: { name: 'Cà phê sữa đá', buyPrice: 13, sellPrice: 0, energy: 16 },
  ca_ro: { name: 'Cá rô đồng', buyPrice: 0, sellPrice: 7, energy: 0 },
  ca_loc: { name: 'Cá lóc', buyPrice: 0, sellPrice: 18, energy: 0 },
  ca_tre: { name: 'Cá trê', buyPrice: 0, sellPrice: 13, energy: 0 },
  ca_linh: { name: 'Cá linh', buyPrice: 0, sellPrice: 4, energy: 0 },
  tom: { name: 'Tôm càng', buyPrice: 0, sellPrice: 22, energy: 0 },
  cau_cam: { name: 'Câu cắm', buyPrice: 8, sellPrice: 0, energy: 0 },
  luoi: { name: 'Lưới giăng', buyPrice: 45, sellPrice: 0, energy: 0 },
  ve_so: { name: 'Vé số', buyPrice: 0, sellPrice: 0, energy: 0 },
} as const;
export type GoodId = keyof typeof GOODS;
export const GOOD_IDS = Object.keys(GOODS) as GoodId[];

/** Each planting takes one dose: a double harvest, a day gained, or a plant that pests leave alone. */
export const FEEDS = ['phan', 'dam', 'kali'] as const;
export type FeedId = (typeof FEEDS)[number];

/** What eats the crops, what stops it (snails are picked by hand), and what it likes. */
export const PESTS = {
  oc: { name: 'Ốc bươu vàng', cure: null, likes: ['lua', 'muong', 'cai'] },
  ray: { name: 'Rầy nâu', cure: 'thuoc_ray', likes: ['lua', 'bap', 'dau_bap', 'ot'] },
  sau: { name: 'Sâu', cure: 'thuoc_sau', likes: ['cai', 'ca', 'ca_chua', 'dua', 'dua_leo', 'khoai', 'bi'] },
  chuot: { name: 'Chuột đồng', cure: 'bay_chuot', likes: ['bap', 'khoai', 'dua', 'khom', 'bi'] },
} as const satisfies Record<string, { name: string; cure: GoodId | null; likes: readonly CropId[] }>;
export type PestId = keyof typeof PESTS;
export const PEST_IDS = Object.keys(PESTS) as PestId[];
const SUPPLIES = [...FEEDS, 'thuoc_sau', 'thuoc_ray', 'bay_chuot'] as const;
export const SUPPLY_IDS: readonly SupplyId[] = SUPPLIES;
export type SupplyId = (typeof SUPPLIES)[number];

export const TOOLS = {
  hoe: { name: 'Cuốc thép', price: 120, gain: 'Cuốc một ô chỉ tốn 1 sức' },
  can: { name: 'Thùng tưới lớn', price: 150, gain: 'Tưới một lần ướt luôn hai ô kế bên' },
  can_cau: { name: 'Cần câu trúc', price: 35, gain: 'Ra bến hay mé sông ngồi câu cá' },
  sickle: { name: 'Liềm bén', price: 180, gain: 'Gặt một lần luôn hai ô chín kế bên' },
} as const;
export type ToolId = keyof typeof TOOLS;
export const TOOL_IDS = Object.keys(TOOLS) as ToolId[];

/** Everybody has a plain hoe, can and sickle; bác Ba sells better ones, and the rod. */
export const HAND_TOOLS: Record<ToolId, string> = { hoe: 'Cuốc', can: 'Bình tưới', sickle: 'Liềm', can_cau: 'Cần câu' };
export type Wanted = CropId | GoodId;

export const isCrop = (id: string): id is CropId => Object.hasOwn(CROPS, id);
export const isTool = (id: string): id is ToolId => Object.hasOwn(TOOLS, id);
export const itemName = (id: Wanted | ToolId): string => (isCrop(id) ? CROPS[id].name : isTool(id) ? HAND_TOOLS[id] : GOODS[id].name);
export const sellPrice = (id: Wanted): number => (isCrop(id) ? CROPS[id].sellPrice : GOODS[id].sellPrice);
/** What it is worth at this time of the year. */
export const priceOn = (id: Wanted, day: number): number => (inSeason(id, day) ? Math.ceil(sellPrice(id) * SEASON_BONUS) : sellPrice(id));

import type { GoodId, Wanted } from './farm-state';

/** Work around the house: hens that lay, the neighbour's buffalo, and what the kitchen makes out of a harvest. */

/** Eggs the hens leave in the nest the morning after they were fed, and how many it holds. */
export const EGGS = { each: 3, most: 6 } as const;
/** What the hens like: they are fed one of these, the cheapest first. */
export const HEN_FOOD: readonly Wanted[] = ['lua', 'muong', 'cai', 'bap'];

/** An armful of fresh grass for the buffalo costs a little strength; its dung goes on the beds. */
export const BUFFALO_CARE = { energy: 2, dung: 2 } as const;

/** What goes into the crock, how many nights it stands, and what comes out. */
export type Recipe = { needs: readonly (readonly [Wanted, number])[]; nights: number };
export const RECIPES = {
  trung_muoi: { needs: [['trung', 4]], nights: 3 },
  mam_ca_linh: { needs: [['ca_linh', 5]], nights: 3 },
  kho_ca_loc: { needs: [['ca_loc', 2], ['ot', 1]], nights: 1 },
  banh_tet: { needs: [['lua', 4], ['chuoi', 1]], nights: 1 },
  mut_khom: { needs: [['khom', 3]], nights: 2 },
} as const satisfies Partial<Record<GoodId, Recipe>>;
export type RecipeId = keyof typeof RECIPES;
export const RECIPE_IDS = Object.keys(RECIPES) as RecipeId[];

/** Two crocks stand in the kitchen, each for one thing at a time; two more can be bought. */
export const CROCKS = 2;
export const MORE_CROCKS = [350, 750] as const;
export type Crock = { recipe: RecipeId; day: number } | null;
export const nightsLeft = (crock: NonNullable<Crock>, day: number): number => Math.max(0, crock.day + RECIPES[crock.recipe].nights - day);

/** Cuối mùa: what a season's sales and suppers with ba má come to. The best that fits counts. */
export const HARVEST_HOME = [
  { rank: 'Sung túc', earned: 1500, suppers: 7, reward: 700 }, { rank: 'Khá giả', earned: 600, suppers: 3, reward: 350 }, { rank: 'Đủ ăn', earned: 0, suppers: 0, reward: 150 },
] as const;
export const harvestHome = (earned: number, suppers: number) => HARVEST_HOME.find((row) => earned >= row.earned && suppers >= row.suppers)!;

/** The numbers are drawn late in the afternoon, just before supper. */
export const DRAW_HOUR = 16.5;

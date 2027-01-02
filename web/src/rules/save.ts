import { cleanName, FarmState, LATEST, PEST_NIGHTS, type Plot, QUESTS, SAVE_VERSION, type Trap, TRAP_SPOTS, WAKE } from './farm-state';
import { CROP_IDS, type CropId, CROPS, FEEDS, GOOD_IDS, isCrop, PEST_IDS, TOOL_IDS, type Wanted } from './goods';
import { CLOSER, DECOR_IDS, FRIENDS, PAGE_IDS, PAGES, REPAIR_ENERGY, REPAIR_IDS, SUPPER } from './hamlet';
import { CROCKS, EGGS, MORE_CROCKS, RECIPE_IDS } from './homestead';
import { NEIGHBOUR_IDS } from './neighbours';
import { FISH_IDS, TRAP_IDS, WILD_SPOTS } from './river';
import { LEASE, PLOT_COUNT } from './land';
import { MAX_ENERGY } from './weather';
import { FORAGE_SPOTS } from './wild';

/** Returns null when the data is not a usable save. */
export function parseFarm(text: string): FarmState | null {
  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  const count = (value: unknown, max = Number.MAX_SAFE_INTEGER) =>
    Number.isInteger(value) && (value as number) >= 0 && (value as number) <= max;
  const all = (ids: string[], from: any, ok: (value: unknown) => boolean) => ids.every((id) => ok(from?.[id]));
  const name = typeof data?.playerName === 'string' ? cleanName(data.playerName) : '';
  if (!name || data.version !== SAVE_VERSION) return null;
  if (![data.day, data.money, data.earned, data.fedByMa].every((v) => count(v)) || !count(data.energy, MAX_ENERGY + DECOR_IDS.length + FRIENDS.length * CLOSER.length + REPAIR_IDS.length * REPAIR_ENERGY + SUPPER.morning + SUPPER.song) || !count(data.quest, QUESTS.length)) return null;
  // Things that came into the game later are simply not owned yet.
  for (const id of [...FISH_IDS, ...TRAP_IDS, ...RECIPE_IDS, 'trung', 've_so', 'bong_sung', 'cua', 'nam_rom', 'mat_ong', 'guong_sen']) if (data.goods && data.goods[id] === undefined) data.goods[id] = 0;
  if (data.tools && data.tools.can_cau === undefined) data.tools.can_cau = false;
  if (!all(CROP_IDS, data.seeds, count) || !all(CROP_IDS, data.harvest, count) || !all(GOOD_IDS, data.goods, count)) return null;
  if (!all(TOOL_IDS, data.tools, (v) => typeof v === 'boolean')) return null;
  const trapOk = (trap: any) => trap === null || (TRAP_IDS.includes(trap?.kind) && count(trap.day, data.day));
  if (data.traps !== undefined && !(Array.isArray(data.traps) && data.traps.length === TRAP_SPOTS && data.traps.every(trapOk))) return null;
  if (!Array.isArray(data.foraged) || !data.foraged.every((v: unknown) => count(v, FORAGE_SPOTS - 1))) return null;
  const plotOk = (plot: any) =>
    typeof plot?.tilled === 'boolean' && typeof plot.watered === 'boolean' &&
    (plot.fed === null || FEEDS.includes(plot.fed)) && (plot.pest === null || PEST_IDS.includes(plot.pest)) && count(plot.pestNights, PEST_NIGHTS - 1) &&
    (plot.crop === null ? plot.growth === 0 && plot.fed === null && plot.pest === null : typeof plot.crop === 'string' && isCrop(plot.crop) && plot.tilled && count(plot.growth, CROPS[plot.crop as CropId].days));
  // Farms from before there was more land to open have none of it dug.
  if (Array.isArray(data.plots) && data.plots.length === 36) data.plots.push(...new FarmState(name).plots.slice(36));
  if (!Array.isArray(data.plots) || data.plots.length !== PLOT_COUNT || !data.plots.every(plotOk)) return null;

  const state = new FarmState(name);
  for (const key of ['day', 'money', 'earned', 'energy', 'quest', 'fedByMa'] as const) state[key] = data[key];
  for (const id of CROP_IDS) {
    state.seeds[id] = data.seeds[id];
    state.harvest[id] = data.harvest[id];
  }
  for (const id of GOOD_IDS) state.goods[id] = data.goods[id];
  for (const id of TOOL_IDS) state.tools[id] = data.tools[id];
  // Saves from before the clock start in the morning.
  if (count(data.minute, LATEST) && data.minute >= WAKE) state.minute = data.minute;
  state.foraged = [...data.foraged];
  // The hamlet's side of a save is newer than the garden's: what is missing or odd starts afresh.
  for (const id of FRIENDS) if (count(data.hearts?.[id])) state.hearts[id] = data.hearts[id];
  if (count(data.helped, data.day)) state.helped = data.helped;
  const known = <T extends string>(from: unknown, ids: readonly T[]): T[] => (Array.isArray(from) ? ids.filter((id) => from.includes(id)) : []);
  state.greeted = known(data.greeted, FRIENDS);
  state.seen = known<Wanted>(data.seen, [...CROP_IDS, ...GOOD_IDS]);
  for (const id of [...CROP_IDS, ...GOOD_IDS]) if (!Array.isArray(data.seen) && state.owned(id) > 0 && PAGE_IDS.some((page) => PAGES[page].ids.includes(id))) state.seen.push(id);
  state.pages = known(data.pages, PAGE_IDS);
  state.decor = known(data.decor, DECOR_IDS);
  state.repairs = known(data.repairs, REPAIR_IDS);
  for (const key of ['supper', 'suppers'] as const) if (count(data[key], data.day)) state[key] = data[key];
  if (Number.isInteger(data.shipped) && data.shipped >= -1 && data.shipped <= data.day) state.shipped = data.shipped;
  if (count(data.heard?.week) && count(data.heard?.earned)) state.heard = { week: data.heard.week, earned: data.heard.earned };
  // Farms from before there was anything to clear keep all their land.
  state.cleared = data.cleared !== false;
  if (Array.isArray(data.widened)) state.widened = state.widened.map((_, bed) => data.widened[bed] === true);
  if (count(data.leasedUntil, data.day + LEASE.days)) state.leasedUntil = data.leasedUntil;
  if (count(data.deliveries, data.day)) state.deliveries = data.deliveries;
  state.boat = data.boat === true;
  if (Array.isArray(data.gathered)) state.gathered = data.gathered.filter((v: unknown) => count(v, WILD_SPOTS - 1));
  // So is the work around the house.
  for (const key of ['hensFed', 'buffaloFed'] as const) if (count(data[key], data.day)) state[key] = data[key];
  if (count(data.eggs, EGGS.most)) state.eggs = data.eggs;
  if (Array.isArray(data.crocks)) state.crocks = Array.from({ length: Math.min(Math.max(data.crocks.length, CROCKS), CROCKS + MORE_CROCKS.length) }, (_, i) => { const crock = data.crocks[i]; return RECIPE_IDS.includes(crock?.recipe) && count(crock.day, data.day) ? { recipe: crock.recipe, day: crock.day } : null; });
  for (const id of NEIGHBOUR_IDS) if (count(data.bonds?.[id])) state.bonds[id] = data.bonds[id];
  state.chatted = known(data.chatted, NEIGHBOUR_IDS);
  state.given = known(data.given, NEIGHBOUR_IDS);
  // A farm from before seasons were counted starts counting now.
  const from = data.seasonFrom;
  state.seasonFrom = count(from?.earned, state.earned) && count(from?.suppers, state.suppers) ? { earned: from.earned, suppers: from.suppers } : { earned: state.earned, suppers: state.suppers };
  state.energy = Math.min(state.energy, state.maxEnergy + SUPPER.morning + SUPPER.song);
  if (data.gender === 'nam') state.gender = 'nam';
  if (data.traps) state.traps = data.traps.map((trap: Trap) => trap && { kind: trap.kind, day: trap.day });
  state.plots = data.plots.map(({ tilled, crop, growth, watered, fed, pest, pestNights }: Plot) => ({ tilled, crop, growth, watered, fed, pest, pestNights }));
  state.rainIn();
  return state;
}

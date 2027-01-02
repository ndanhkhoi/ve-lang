/** All farming rules, with no graphics, so they can be tested alone and saved as JSON. */

import { beside, CLEARING, LEASE, PLOT_COUNT, type Shut, shutBy, WIDENING } from './land';
import { CROP_IDS, type CropId, CROPS, type FeedId, FEEDS, GOOD_IDS, type GoodId, GOODS, isCrop, isCut, isDug, PEST_IDS, type PestId, PESTS, priceOn, sellPrice, type SupplyId, type ToolId, TOOLS, type Wanted } from './goods';
import { BIG_POINTS, type BigOrder, bigOrder, closeness, DECOR, type DecorId, type Friend, FRIENDS, giftOf, giftsGiven, marketPrice, type PageId, PAGES, type Request, REPAIR_ENERGY, REPAIR_IDS, type RepairId, REPAIRS, REQUEST_POINTS, requestOn, shipIsIn, SUPPER, supperTime, TALK_POINTS } from './hamlet';
import { BUFFALO_CARE, type Crock, CROCKS, DRAW_HOUR, EGGS, harvestHome, HEN_FOOD, MORE_CROCKS, nightsLeft, type RecipeId, RECIPES } from './homestead';
import { bond, HELPS_FROM, NEIGHBOUR_IDS, type NeighbourId, NEIGHBOURHOOD, PRESENT_POINTS, WORD_POINTS } from './neighbours';
import { catchOf, type FishId, lottery, TICKET_PRICE, type TrapId, BOAT_PRICE, floatPrice, NOODLES, wildOn } from './river';
import { isWet, luck, MAX_ENERGY, maxEnergyOn, SEASON_DAYS, type WeatherId, weatherOn } from './weather';
import { forageOn, stillThere } from './wild';

export const MAX_NAME_LENGTH = 16;
export const SAVE_VERSION = 2;

/** Nights a plant survives with a pest on it. */
export const PEST_NIGHTS = 5;
const FIRST_PEST_DAY = 4;
const MOST_NEW_PESTS = 3;
export type Action = 'till' | 'plant' | 'feed' | 'water' | 'harvest' | 'catch' | 'cure';
/** Gear left in the water overnight: what it is, and the day it was set. */
export type Trap = { kind: TrapId; day: number } | null;
export const TRAP_SPOTS = 4;
export type Gender = 'nu' | 'nam';
export type Blocked = 'wild' | 'watered' | 'tired' | 'no-seed' | 'not-seed' | 'no-feed' | 'fed' | 'pest';
/** What the player holds: a tool, seeds for an empty plot, or something to put on a growing one. */
export type Held = CropId | SupplyId | ToolId;
const toolFor = (action: Action, crop: CropId | null): ToolId | null =>
  action === 'till' ? 'hoe' : action === 'water' ? 'can' : action === 'harvest' && isCut(crop!) ? 'sickle' : action === 'harvest' && isDug(crop!) ? 'hoe' : null;
export type Plot = { tilled: boolean; crop: CropId | null; growth: number; watered: boolean; fed: FeedId | null; pest: PestId | null; pestNights: number };
export type Person = 'ti' | 'ma' | 'ba' | 'bac-ba' | 'co-sau';
/** What people ask for first, one after another. Afterwards somebody has a new wish every day: see `request`. */
export const QUESTS: Request[] = [
  { from: 'ti', want: 'lua', amount: 3, money: 60 },
  { from: 'ma', want: 'dien_dien', amount: 2, money: 30, gift: ['banh_it', 2] },
  { from: 'ba', want: 'khoai', amount: 3, money: 70, gift: ['phan', 4] },
  { from: 'ti', want: 'dua', amount: 2, money: 90 },
  { from: 'bac-ba', want: 'ot', amount: 5, money: 130, gift: ['ca_phe', 2] },
  { from: 'ma', want: 'khom', amount: 3, money: 220 },
];

/** Who is buying: bác Ba at home, the stalls on the lane, or the boats of the floating market. */
export type Place = 'home' | 'lane' | 'float';

/** The name a player typed, tidied up. Empty when there is nothing usable in it. */
export function cleanName(raw: string): string {
  const name = raw.normalize('NFC').replace(/[\p{C}\s]+/gu, ' ').trim();
  return Array.from(name).slice(0, MAX_NAME_LENGTH).join('').trim();
}

/** The day starts at a quarter past six and the clock stops at half past ten in the evening. */
export const [WAKE, LATEST] = [6 * 60 + 15, 22 * 60 + 30];
/** Anh Hai Lúa waters the first bed for a friend. */
const WATERED_BY_FRIEND = 12;
/** Metres through water that cost one strength. */
const WADE = 3.5;
/** Nobody sells a neighbour more hope than this in a day. */
export const MOST_TICKETS = 3;
const EMPTY = { crop: null, growth: 0, watered: false, fed: null, pest: null, pestNights: 0 };
const isFeed = (held: Held): held is FeedId => (FEEDS as readonly string[]).includes(held);

const counts = <K extends string>(ids: K[]) => Object.fromEntries(ids.map((id) => [id, 0])) as Record<K, number>;

/** How a season went: sales, suppers with ba má, the rank they make, and its reward. */
export type SeasonEnd = { earned: number; suppers: number; rank: string; reward: number };

export class FarmState {
  day = 1;
  money = 30;
  earned = 0;
  energy = MAX_ENERGY;
  quest = 0;
  /** The last day má handed over something to eat. */
  fedByMa = 0;
  seeds = { ...counts(CROP_IDS), lua: 6 };
  harvest = counts(CROP_IDS);
  goods = { ...counts(GOOD_IDS), phan: 2, thuoc_ray: 1, thuoc_sau: 1 };
  tools = { hoe: false, can: false, can_cau: false, sickle: false };
  /** Forage places already emptied today. */
  foraged: number[] = [];
  gender: Gender = 'nu';
  /** How close the player has grown to each of them. */
  hearts: Record<Friend, number> = { ma: 0, ba: 0, ti: 0, 'bac-ba': 0 };
  /** Who has been talked to today. */
  greeted: Friend[] = [];
  /** The last day a daily request was fulfilled. */
  helped = 0;
  /** Everything found or grown at least once, pages already rewarded, and what stands in the yard. */
  seen: Wanted[] = [];
  pages: PageId[] = [];
  decor: DecorId[] = [];
  /** The last evening eaten with ba má, and how many there were. */
  supper = 0;
  suppers = 0;
  /** The last week whose big order was filled; -1 before the first. */
  shipped = -1;
  repairs: RepairId[] = [];
  traps: Trap[] = Array(TRAP_SPOTS).fill(null);
  /** Minutes since midnight. */
  minute = WAKE;
  plots: Plot[] = Array.from({ length: PLOT_COUNT }, () => ({ tilled: false, crop: null, growth: 0, watered: false, fed: null, pest: null, pestNights: 0 }));

  constructor(public playerName: string) {}

  isRipe(index: number): boolean {
    const { crop, growth } = this.plots[index];
    return crop !== null && growth >= CROPS[crop].days;
  }

  get weather(): WeatherId { return weatherOn(this.day); }
  get maxEnergy(): number { return maxEnergyOn(this.day) + this.decor.length + this.repairs.length * REPAIR_ENERGY + FRIENDS.reduce((sum, id) => sum + closeness(this.hearts[id]), 0); }

  /** What somebody is waiting for now; null when today's wish has been granted. */
  get request(): Request | null {
    if (this.quest < QUESTS.length) return QUESTS[this.quest];
    return this.helped === this.day ? null : requestOn(this.day, this.earned, this.tools.can_cau);
  }

  private note(id: Wanted): void { if (!this.seen.includes(id)) this.seen.push(id); }
  pageFull(page: PageId): boolean { return PAGES[page].ids.every((id) => this.seen.includes(id)); }
  /** Takes the reward for a full page, once. Returns the money. */
  claim(page: PageId): number {
    if (this.pages.includes(page) || !this.pageFull(page)) return 0;
    this.pages.push(page);
    this.money += PAGES[page].reward;
    return PAGES[page].reward;
  }

  /** Grows closer to somebody. Returns the present when that brings the friendship a step further. */
  private warm(to: Friend, points: number): [GoodId, number] | null {
    const before = giftsGiven(this.hearts[to]);
    this.hearts[to] += points;
    const after = giftsGiven(this.hearts[to]);
    if (after === before) return null;
    const gift = giftOf(after);
    this.goods[gift[0]] += gift[1];
    return gift;
  }
  /** The first talk of the day counts. */
  greet(to: Friend): [GoodId, number] | null {
    if (this.greeted.includes(to)) return null;
    this.greeted.push(to);
    return this.warm(to, TALK_POINTS);
  }

  get canDine(): boolean { return this.supper !== this.day && supperTime(this.hour); }
  /** What could go on the tray tonight. */
  get dishes(): Wanted[] { return [...CROP_IDS, ...GOOD_IDS].filter((id) => this.sellable(id) > 0); }
  /** Eats with ba má: strength now, a better start tomorrow, and everybody a little closer. Every fifth time má adds a treat. */
  dine(id: Wanted): { treat: boolean; loved: boolean; closer: { who: Friend; gift: [GoodId, number] }[] } | null {
    if (!this.canDine || this.sellable(id) <= 0) return null;
    const loved = id === this.craving;
    this.take(id, 1);
    this.supper = this.day;
    this.suppers += 1;
    this.energy = Math.min(this.maxEnergy, this.energy + SUPPER.energy);
    const treat = this.suppers % SUPPER.treatEvery === 0;
    if (treat) this.goods.ca_phe += 1;
    const closer = (['ma', 'ba'] as const).flatMap((who) => { const gift = this.warm(who, loved ? SUPPER.loved : SUPPER.points); return gift ? [{ who, gift }] : []; });
    return { treat, loved, closer };
  }

  /** What the big boat wants this weekend, known from Thursday on; null when there is nothing to do about it. */
  get order(): BigOrder | null {
    const order = this.day > 3 ? bigOrder(this.day, this.orderEarned, this.tools.can_cau, this.deliveries) : null;
    return order && order.week !== this.shipped ? order : null;
  }
  /** The order is fixed when word of it arrives, however much is sold afterwards. */
  heard = { week: -1, earned: 0 };
  private get orderEarned(): number {
    const week = Math.floor((this.day - 1) / 7);
    if (this.heard.week !== week) this.heard = { week, earned: this.earned };
    return this.heard.earned;
  }
  canShip(): boolean { return shipIsIn(this.day) && !!this.order?.items.every(({ want, amount }) => this.owned(want) >= amount); }
  ship(): { order: BigOrder; closer: [GoodId, number] | null } | null {
    const { order } = this;
    if (!order || !this.canShip()) return null;
    for (const { want, amount } of order.items) this.take(want, amount);
    this.money += order.money;
    this.earned += order.money;
    this.shipped = order.week;
    this.deliveries += 1;
    return { order, closer: this.warm('bac-ba', BIG_POINTS) };
  }

  /** The old boat at the landing has been mended. */
  boat = false;
  mendBoat(): boolean { return !this.boat && this.pay(BOAT_PRICE) && (this.boat = true); }
  /** Out on the water right now; not kept in the save. */
  afloat = false;
  /** Spots in the forest already emptied today. */
  gathered: number[] = [];
  pickWild(spot: number): GoodId | null {
    const found = wildOn(this.day)[spot];
    if (!found || this.gathered.includes(spot)) return null;
    this.gathered.push(spot);
    this.goods[found] += 1;
    this.note(found);
    return found;
  }
  /** A bowl of hủ tiếu from the boat, eaten on the spot. */
  eatNoodles(): boolean {
    if (this.energy >= this.maxEnergy || !this.pay(NOODLES.price)) return false;
    this.energy = Math.min(this.maxEnergy, this.energy + NOODLES.energy);
    return true;
  }

  cleared = false;
  /** Which beds have been widened, and the last day bà Bảy's field is rented for. */
  widened = WIDENING.map(() => false);
  leasedUntil = 0;
  /** Why a plot can't be worked now; null for open land. */
  shut(index: number): Shut | null { return shutBy(index, this); }
  get rent(): number { return this.helps('ba-bay') ? LEASE.friendly : LEASE.rent; }
  priceOf(shut: Shut): number { return shut.kind === 'wild' ? CLEARING : shut.kind === 'poor' ? WIDENING[shut.bed] : this.rent; }
  /** Pays for opening the land this plot belongs to. Returns what it was, or null when nothing was bought. */
  openLand(index: number): Shut | null {
    const shut = this.shut(index);
    if (!shut || !this.pay(this.priceOf(shut))) return null;
    if (shut.kind === 'wild') this.cleared = true;
    else if (shut.kind === 'poor') this.widened[shut.bed] = true;
    else this.leasedUntil = this.day + LEASE.days - 1;
    return shut;
  }

  /** What ba má would love to eat tonight, out of what the player can get. */
  get craving(): Wanted {
    const can = [...CROP_IDS.filter((id) => this.isOpen(id)), 'dien_dien', ...(this.tools.can_cau ? ['ca_ro', 'ca_loc'] : [])] as Wanted[];
    return can[Math.floor(luck(this.day, 67) * can.length)];
  }

  /** How many big orders have been filled; anh Tư Lắm pays regular suppliers better. */
  deliveries = 0;

  /** The last day the hens and the buffalo were looked after, and the eggs waiting in the nest. */
  hensFed = 0;
  buffaloFed = 0;
  eggs = 0;
  /** What the hens would be given now; null when there is nothing for them. */
  get henFood(): Wanted | null { return HEN_FOOD.find((id) => this.sellable(id) > 0) ?? null; }
  feedHens(): Wanted | null {
    const food = this.henFood;
    if (!food || this.hensFed === this.day) return null;
    this.take(food, 1);
    this.hensFed = this.day;
    return food;
  }
  /** Empties the nest. Returns how many eggs there were. */
  takeEggs(): number {
    const { eggs } = this;
    if (eggs) this.note('trung');
    this.goods.trung += eggs;
    this.eggs = 0;
    return eggs;
  }
  /** Cuts an armful of grass for the neighbour's buffalo, for a basket of dung. */
  tendBuffalo(): boolean {
    if (this.buffaloFed === this.day || this.energy < BUFFALO_CARE.energy) return false;
    this.energy -= BUFFALO_CARE.energy;
    this.buffaloFed = this.day;
    this.goods.phan += BUFFALO_CARE.dung;
    return true;
  }

  /** How close the player has grown to the rest of the hamlet, and whom they have talked to and given something today. */
  bonds = counts(NEIGHBOUR_IDS);
  chatted: NeighbourId[] = [];
  given: NeighbourId[] = [];
  /** True once somebody is close enough to do their favour. */
  helps(id: NeighbourId): boolean { return bond(this.bonds[id]) >= HELPS_FROM; }
  /** Returns true when the friendship takes a step. */
  private grow(id: NeighbourId, points: number): boolean {
    const before = bond(this.bonds[id]);
    this.bonds[id] += points;
    return bond(this.bonds[id]) > before;
  }
  /** The first word of the day counts. */
  chat(id: NeighbourId): boolean {
    if (this.chatted.includes(id)) return false;
    this.chatted.push(id);
    return this.grow(id, WORD_POINTS);
  }
  /** What the player could give them now: something they like that is not put aside, the cheapest first. */
  presentFor(id: NeighbourId): Wanted | null {
    if (this.given.includes(id)) return null;
    const likes: readonly Wanted[] = NEIGHBOURHOOD[id].likes;
    return likes.filter((want) => this.spare(want) > 0).sort((a, b) => sellPrice(a) - sellPrice(b))[0] ?? null;
  }
  present(id: NeighbourId): { want: Wanted; closer: boolean } | null {
    const want = this.presentFor(id);
    if (!want) return null;
    this.take(want, 1);
    this.given.push(id);
    return { want, closer: this.grow(id, PRESENT_POINTS) };
  }
  /** What friends have done by the time the player gets up. */
  private favours(): void {
    if (this.helps('di-tu')) this.goods.ca_phe += 1;
    if (this.helps('be-men')) this.goods[this.day % 2 ? 'dua_xiem' : 'chuoi'] += 1;
    if (this.helps('anh-lua')) for (const plot of this.plots.slice(0, WATERED_BY_FRIEND)) if (plot.crop) plot.watered = true;
  }

  crocks: Crock[] = Array(CROCKS).fill(null);
  /** What the next crock costs; null when the kitchen is full of them. */
  get crockPrice(): number | null { return MORE_CROCKS[this.crocks.length - CROCKS] ?? null; }
  buyCrock(): boolean {
    const { crockPrice } = this;
    if (crockPrice === null || !this.pay(crockPrice)) return false;
    this.crocks.push(null);
    return true;
  }
  canCook(id: RecipeId): boolean { return this.crocks.includes(null) && RECIPES[id].needs.every(([want, amount]) => this.sellable(want) >= amount); }
  /** Fills an empty crock. */
  cook(id: RecipeId): boolean {
    if (!this.canCook(id)) return false;
    for (const [want, amount] of RECIPES[id].needs) this.take(want, amount);
    this.crocks[this.crocks.indexOf(null)] = { recipe: id, day: this.day };
    return true;
  }
  /** Nights until a crock can be opened; bà Bảy knows how to save one. */
  nightsLeft(crock: NonNullable<Crock>): number { return Math.max(0, nightsLeft(crock, this.day) - (this.helps('ba-bay') && RECIPES[crock.recipe].nights > 1 ? 1 : 0)); }
  /** Opens a crock whose time has come. */
  openCrock(index: number): RecipeId | null {
    const crock = this.crocks[index];
    if (!crock || this.nightsLeft(crock)) return null;
    this.crocks[index] = null;
    this.goods[crock.recipe] += 1;
    this.note(crock.recipe);
    return crock.recipe;
  }

  /** The numbers come out in the afternoon. Returns what the tickets won, or null when there is nothing to check yet. */
  drawTickets(): number | null {
    const tickets = this.goods.ve_so;
    if (!tickets || this.hour < DRAW_HOUR) return null;
    const won = lottery(this.day, tickets);
    this.goods.ve_so = 0;
    this.money += won;
    return won;
  }

  /** The next thing to mend at home; they go in order. */
  get nextRepair(): RepairId | null { return REPAIR_IDS.find((id) => !this.repairs.includes(id)) ?? null; }
  repair(): RepairId | null {
    const id = this.nextRepair;
    if (!id || !this.pay(REPAIRS[id].price)) return null;
    this.repairs.push(id);
    return id;
  }

  buyDecor(id: DecorId): boolean {
    if (this.decor.includes(id) || !this.pay(DECOR[id].price)) return false;
    this.decor.push(id);
    return true;
  }

  /** What working on this plot would do now, or null when it only needs time. */
  /** A growing crop that still wants water today and can be given it. */
  thirsty(index: number): boolean {
    const { crop, watered, pest } = this.plots[index];
    return !!crop && !watered && !pest && !this.isRipe(index);
  }

  nextAction(index: number, held: Held): Action | null {
    const plot = this.plots[index];
    if (this.shut(index)) return null;
    if (!plot.tilled) return 'till';
    if (!plot.crop) return 'plant';
    if (this.isRipe(index)) return 'harvest';
    if (plot.pest) return PESTS[plot.pest].cure ? 'cure' : 'catch';
    if (isFeed(held) && !plot.fed) return 'feed';
    return plot.watered ? null : 'water';
  }

  /** What has to be taken up first to do the next job on a plot; null when the right thing is already in the hand. `seed` is sown as long as there is any. */
  toTake(index: number, held: Held, seed: CropId | null = null): Held | null {
    const action = this.nextAction(index, held);
    if (!action) return null;
    if (action === 'plant') return isCrop(held) ? null : seed && this.seeds[seed] > 0 ? seed : CROP_IDS.find((id) => this.seeds[id] > 0) ?? null;
    const tool = toolFor(action, this.plots[index].crop);
    return tool && tool !== held ? tool : null;
  }

  cost(action: Action): number {
    return action === 'till' && !this.tools.hoe ? 2 : 1;
  }

  blockedReason(index: number, held: Held): Blocked | null {
    const action = this.nextAction(index, held);
    const { pest } = this.plots[index];
    if (this.shut(index)) return 'wild';
    if (!action) return isFeed(held) ? 'fed' : 'watered';
    if (action === 'plant' && !isCrop(held)) return 'not-seed';
    if (action === 'plant' && this.seeds[held as CropId] <= 0) return 'no-seed';
    if (action === 'feed' && this.goods[held as FeedId] <= 0) return 'no-feed';
    if (action === 'cure' && this.goods[PESTS[pest!].cure!] <= 0) return 'pest';
    return this.energy < this.cost(action) ? 'tired' : null;
  }

  /** The plot itself, and with a better tool those left and right of it that need the same work. */
  private reach(index: number, wide: boolean, fits: (i: number) => boolean): number[] {
    return [index, ...(wide ? beside(index).filter((i) => !this.shut(i) && fits(i)) : [])];
  }

  /** Does the work. Returns what was gathered, which is empty for anything but a harvest, or null when it can't be done. */
  work(index: number, held: Held): Partial<Record<CropId, number>> | null {
    const action = this.nextAction(index, held);
    if (!action || this.blockedReason(index, held)) return null;
    const plot = this.plots[index];
    const gained: Partial<Record<CropId, number>> = {};
    this.energy -= this.cost(action);
    if (action === 'till') plot.tilled = true;
    if (action === 'plant') {
      this.seeds[held as CropId] -= 1;
      Object.assign(plot, { crop: held, growth: 0, fed: null, pest: null, pestNights: 0 });
    }
    if (action === 'feed') {
      plot.fed = held as FeedId;
      this.goods[plot.fed] -= 1;
      if (plot.fed === 'dam') plot.growth = Math.min(plot.growth + 1, CROPS[plot.crop!].days);
    }
    if (action === 'cure' || action === 'catch') {
      // The right remedy comes out of the basket by itself, whatever is in the hand.
      const { cure } = PESTS[plot.pest!];
      if (cure) this.goods[cure] -= 1;
      else { this.goods.oc += 1; this.note('oc'); }
      Object.assign(plot, { pest: null, pestNights: 0 });
    }
    if (action === 'water') {
      for (const i of this.reach(index, this.tools.can, (i) => this.plots[i].crop !== null && !this.isRipe(i))) this.plots[i].watered = true;
    }
    if (action === 'harvest') {
      for (const i of this.reach(index, this.tools.sickle, (i) => this.isRipe(i))) this.gather(this.plots[i], gained);
    }
    this.rainIn();
    return gained;
  }

  /** Whether the hoe can take out what grows here, to make room for something else. */
  canUproot(index: number): boolean { return !this.shut(index) && this.plots[index].crop !== null; }

  /** Takes a plant out for good; the earth stays dug. Returns what it was. */
  uproot(index: number): CropId | null {
    const plot = this.plots[index];
    if (!this.canUproot(index) || this.energy < 1) return null;
    const { crop } = plot;
    this.energy -= 1;
    Object.assign(plot, EMPTY);
    this.rainIn();
    return crop;
  }

  /** While it rains all dug earth is wet, whatever has just been sown, picked or taken out. */
  rainIn(): void { if (isWet(this.weather)) for (const plot of this.plots) if (plot.tilled) plot.watered = true; }

  private gather(plot: Plot, gained: Partial<Record<CropId, number>>): void {
    const crop = plot.crop!;
    const amount = plot.fed === 'phan' ? 2 : 1;
    this.harvest[crop] += amount;
    this.note(crop);
    gained[crop] = (gained[crop] ?? 0) + amount;
    const { again, days } = CROPS[crop];
    // The dose lasts as long as the plant does.
    if (again) Object.assign(plot, { growth: days - again, watered: false, pest: null, pestNights: 0 });
    else Object.assign(plot, EMPTY);
  }

  /** Ends the day. Returns what the night did, for the morning message. `won` is null without a lottery ticket. */
  sleep(): { eaten: CropId[]; pests: PestId[]; won: number | null; season: SeasonEnd | null } {
    const tickets = this.goods.ve_so;
    const won = tickets ? lottery(this.day, tickets) : null;
    this.goods.ve_so = 0;
    this.money += won ?? 0;
    const eaten: CropId[] = [];
    for (const [index, plot] of this.plots.entries()) {
      // On land whose lease has run out everything waits for the next one.
      if (!plot.crop || this.shut(index)) continue;
      if (!plot.pest) {
        if (plot.watered) plot.growth = Math.min(plot.growth + 1, CROPS[plot.crop].days);
      } else if (++plot.pestNights >= PEST_NIGHTS) {
        eaten.push(plot.crop);
        Object.assign(plot, EMPTY);
      }
    }
    if (this.hensFed === this.day) this.eggs = Math.min(EGGS.most, this.eggs + EGGS.each + (this.helps('chu-hau') ? 2 : 0));
    this.day += 1;
    const season = this.closeSeason();
    this.chatted = [];
    this.given = [];
    this.minute = WAKE;
    this.energy = this.maxEnergy + (this.supper === this.day - 1 ? SUPPER.morning + (this.helps('thay-sau') ? SUPPER.song : 0) : 0);
    this.foraged = [];
    this.gathered = [];
    this.greeted = [];
    const wet = isWet(this.weather);
    for (const plot of this.plots) plot.watered = false;
    this.rainIn();
    this.favours();
    return { eaten, pests: this.newPests(wet), won, season };
  }

  /** What had been earned and how many suppers eaten when this season began. */
  seasonFrom = { earned: 0, suppers: 0 };
  /** On the first morning of a new season: how the last one went, and its reward. */
  private closeSeason(): SeasonEnd | null {
    if ((this.day - 1) % SEASON_DAYS) return null;
    const [earned, suppers] = [this.earned - this.seasonFrom.earned, this.suppers - this.seasonFrom.suppers];
    this.seasonFrom = { earned: this.earned, suppers: this.suppers };
    const { rank, reward } = harvestHome(earned, suppers);
    this.money += reward;
    return { earned, suppers, rank, reward };
  }

  /** Lemongrass keeps pests off itself and the plots right beside it. */
  private guarded(index: number): boolean {
    return this.reach(index, true, () => true).some((i) => this.plots[i].crop === 'sa');
  }

  private newPests(wet: boolean): PestId[] {
    const came: PestId[] = [];
    if (this.day < FIRST_PEST_DAY) return came;
    for (const [index, plot] of this.plots.entries()) {
      if (came.length >= MOST_NEW_PESTS) break;
      const { crop } = plot;
      if (!crop || this.shut(index) || plot.pest || plot.fed === 'kali' || this.isRipe(index) || this.guarded(index)) continue;
      const fond = PEST_IDS.filter((id) => (PESTS[id].likes as readonly CropId[]).includes(crop) && (id !== 'oc' || wet));
      if (!fond.length || luck(this.day, index, 3) > (wet ? 0.14 : 0.08)) continue;
      plot.pest = fond[Math.floor(luck(this.day, index, 5) * fond.length)];
      plot.pestNights = 0;
      came.push(plot.pest);
    }
    return came;
  }

  forage(spot: number): GoodId | null {
    const found = forageOn(this.day)[spot] ?? null;
    if (!found || !stillThere(found, this.hour) || this.foraged.includes(spot)) return null;
    this.foraged.push(spot);
    this.goods[found] += 1;
    this.note(found);
    return found;
  }

  eat(id: GoodId): boolean {
    if (!GOODS[id].energy || this.goods[id] <= 0 || this.energy >= this.maxEnergy) return false;
    this.goods[id] -= 1;
    this.energy = Math.min(this.maxEnergy, this.energy + GOODS[id].energy);
    return true;
  }

  /** Má has a bánh ít ready once a day. */
  takeFromMa(): boolean {
    if (this.fedByMa === this.day) return false;
    this.fedByMa = this.day;
    this.goods.banh_it += 1;
    return true;
  }

  isOpen(crop: CropId): boolean {
    return this.earned >= CROPS[crop].opens || this.seen.includes(crop);
  }

  private pay(price: number): boolean {
    if (this.money < price) return false;
    this.money -= price;
    return true;
  }

  buySeed(seed: CropId): boolean {
    if (!this.isOpen(seed) || !this.pay(CROPS[seed].seedPrice)) return false;
    this.seeds[seed] += 1;
    return true;
  }

  buyGood(id: GoodId): boolean {
    if (!GOODS[id].buyPrice || !this.pay(GOODS[id].buyPrice)) return false;
    this.goods[id] += 1;
    return true;
  }

  buyTool(id: ToolId): boolean {
    if (this.tools[id] || !this.pay(TOOLS[id].price)) return false;
    this.tools[id] = true;
    return true;
  }

  owned(id: Wanted): number {
    return isCrop(id) ? this.harvest[id] : this.goods[id];
  }

  private take(id: Wanted, amount: number): void {
    if (isCrop(id)) this.harvest[id] -= amount;
    else this.goods[id] -= amount;
  }

  /** What is put aside for somebody: a wish of today, and the big boat's order once word of it is out. */
  kept(id: Wanted): { request: number; order: number } {
    const { request, order } = this;
    const wish = Math.min(this.owned(id), request?.want === id ? request.amount : 0);
    return { request: wish, order: Math.min(this.owned(id) - wish, order?.items.find(({ want }) => want === id)?.amount ?? 0) };
  }
  /** How many are left when everything put aside is taken off. */
  private spare(id: Wanted): number {
    const { request, order } = this.kept(id);
    return this.owned(id) - request - order;
  }
  /** How many can be sold or cooked. */
  sellable(id: Wanted): number { return sellPrice(id) ? this.spare(id) : 0; }

  /** What one of these brings: bác Ba always pays the same, the market by the day. */
  price(id: Wanted, place: Place = 'home'): number {
    return place === 'lane' ? marketPrice(id, this.day, this.earned) : place === 'float' ? floatPrice(id, this.day) : priceOn(id, this.day);
  }

  /** Returns the money made. */
  sell(id: Wanted, amount: number, place: Place = 'home'): number {
    const sold = Math.max(0, Math.min(Math.floor(amount), this.sellable(id)));
    this.take(id, sold);
    const made = sold * this.price(id, place);
    this.money += made;
    this.earned += made;
    return made;
  }

  canDeliver(to: Person): boolean {
    const { request } = this;
    return request?.from === to && this.owned(request.want) >= request.amount;
  }

  /** Hands over what `to` asked for. Returns what was done and the present for a closer friendship, or null. */
  deliver(to: Friend): { request: Request; closer: [GoodId, number] | null } | null {
    const { request } = this;
    if (!request || !this.canDeliver(to)) return null;
    this.take(request.want, request.amount);
    const money = this.helps('co-thao') ? Math.round(request.money * 1.2) : request.money;
    this.money += money;
    this.earned += money;
    if (request.gift) this.goods[request.gift[0]] += request.gift[1];
    if (this.quest < QUESTS.length) this.quest += 1;
    // Finishing the last of the first wishes does not bring the next one on the same day.
    this.helped = this.day;
    return { request: { ...request, money }, closer: this.warm(to, REQUEST_POINTS) };
  }

  /** True when a player has no seed, no crop, nothing to sell and too little money for the cheapest seed. */
  isStuck(): boolean {
    if (this.money >= Math.min(...CROP_IDS.filter((id) => this.isOpen(id)).map((id) => CROPS[id].seedPrice))) return false;
    if (this.plots.some((plot) => plot.crop) || CROP_IDS.some((id) => this.seeds[id] > 0)) return false;
    const { request } = this;
    if (request && this.canDeliver(request.from)) return false;
    return ![...CROP_IDS, ...GOOD_IDS].some((id) => this.sellable(id) > 0);
  }

  /** Sets a hook line or a net; it fishes by itself until morning. */
  setTrap(spot: number, kind: TrapId): boolean {
    if (this.traps[spot] || this.goods[kind] <= 0) return false;
    this.goods[kind] -= 1;
    this.traps[spot] = { kind, day: this.day };
    return true;
  }

  /** Takes up gear that stood overnight. Returns what was in it, or null when it has to wait. */
  liftTrap(spot: number): FishId[] | null {
    const trap = this.traps[spot];
    if (!trap || trap.day === this.day) return null;
    const caught = catchOf(trap.kind, trap.day, spot);
    for (const fish of caught) { this.goods[fish] += 1; this.note(fish); }
    this.goods[trap.kind] += 1;
    this.traps[spot] = null;
    return caught;
  }

  /** One cast costs one strength, fish or no fish. */
  cast(): boolean {
    if (!this.tools.can_cau || !this.energy) return false;
    this.energy -= 1;
    return true;
  }
  land(fish: FishId): void { this.goods[fish] += 1; this.note(fish); }

  buyTicket(): boolean {
    if (this.goods.ve_so >= MOST_TICKETS || !this.pay(TICKET_PRICE)) return false;
    this.goods.ve_so += 1;
    return true;
  }

  private effort = 0;
  /** Wading is hard work: every few metres through the water cost one strength. Returns true when one went. */
  wade(metres: number): boolean {
    this.effort += metres;
    if (this.effort < WADE || !this.energy) return false;
    this.effort = 0;
    this.energy -= 1;
    return true;
  }
  /** Too worn out to walk fast. */
  get weary(): boolean { return this.energy <= 2; }

  /** Lets the clock run; it waits late in the evening until the player goes to bed. */
  pass(minutes: number): void { this.minute = Math.min(this.minute + minutes, LATEST); }
  get hour(): number { return this.minute / 60; }

  toJSON() {
    const { playerName, day, money, earned, energy, quest, fedByMa, seeds, harvest, goods, tools, foraged, plots, gender, traps, hearts, greeted, helped, seen, pages, decor, supper, suppers, shipped, repairs, heard, cleared, deliveries, boat, gathered, hensFed, buffaloFed, eggs, crocks, seasonFrom, bonds, chatted, given, widened, leasedUntil } = this;
    return { version: SAVE_VERSION, minute: Math.floor(this.minute), playerName, day, money, earned, energy, quest, fedByMa, seeds, harvest, goods, tools, foraged, plots, gender, traps, hearts, greeted, helped, seen, pages, decor, supper, suppers, shipped, repairs, heard, cleared, deliveries, boat, gathered, hensFed, buffaloFed, eggs, crocks, seasonFrom, bonds, chatted, given, widened, leasedUntil };
  }
}

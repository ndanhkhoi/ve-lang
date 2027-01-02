import { carries } from '../core/art';
import { DECOR, DECOR_IDS, type DecorId, hotGoods, PAGE_IDS, type PageId, PAGES, rankOf, REPAIR_ENERGY, REPAIRS, shipIsIn, WEEKDAY, weekday } from '../rules/hamlet';
import { RECIPE_IDS, type RecipeId, RECIPES } from '../rules/homestead';
import { isNeighbour, NEIGHBOURHOOD, type NeighbourId } from '../rules/neighbours';
import { NOODLES } from '../rules/river';
import { DECOR_NOTE, dishName, GOOD_NOTE, HELP, hint, itemNote, MARKET, REPAIR_NOTE, SELLING, SPEAKER, SUPPER_TEXT, FLOAT, HOME } from './words';
import { type Action, FarmState, type Gender, type Held, type Person, type Place } from '../rules/farm-state';
import { CROP_IDS, type CropId, CROPS, GOOD_IDS, type GoodId, GOODS, inSeason, isCrop, isTool, itemName, type PestId, PESTS, priceOn, sellPrice, SUPPLY_IDS, TOOL_IDS, type ToolId, TOOLS, type Wanted } from '../rules/goods';
import { WEATHER, weatherOn } from '../rules/weather';

const $ = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

type Children = (Node | string | null | false)[];
/** Makes an element; text always goes in as text, never as markup. */
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { key?: string } = {}, ...children: Children): HTMLElementTagNameMap[K] {
  const { key, ...rest } = props;
  const el = Object.assign(document.createElement(tag), rest);
  if (key) el.dataset.key = key;
  el.append(...children.filter((child): child is Node | string => child !== null && child !== false));
  return el;
}
const picture = (file: string) => h('img', { src: `items/${file}.webp`, alt: '', draggable: false });
const seedPicture = (id: Held) => (isCrop(id) ? `giong-${id}` : id);
const price = (amount: number) => h('span', { className: 'price' }, picture('tien'), amount.toLocaleString('vi'));

/** The picture on the big button. */
const ACTION_PICTURE: Record<Action, string> = { till: 'hoe', plant: '', feed: '', water: 'can', harvest: 'sickle', catch: 'oc', cure: '' };
export const actionPicture = (action: Action, held: Held, pest: PestId | null): string =>
  ACTION_PICTURE[action] || (action === 'cure' ? PESTS[pest!].cure! : seedPicture(held));

type Tab = 'seeds' | 'supplies' | 'food' | 'tools' | 'sell';
const TABS: [Tab, string][] = [['seeds', 'Giống'], ['supplies', 'Vật tư'], ['tools', 'Đồ nghề'], ['food', 'Ăn uống'], ['sell', 'Bán đồ']];
const FOODS: GoodId[] = ['banh_it', 'ca_phe'];
/** What is set out overnight to catch fish. */
const SNARES: GoodId[] = ['cau_cam', 'luoi'];
export type ShopActions = { sell(id: CropId | GoodId, amount: number): void; seed(id: CropId): void; good(id: GoodId): void; tool(id: ToolId): void };

export type MarketActions = { sell(id: CropId | GoodId, amount: number): void; decor(id: DecorId): void; ship(): void; repair(): void };

const HOP: Keyframe[] = [{ transform: 'none' }, { transform: 'translateY(-9px) scale(1.16) rotate(-5deg)', offset: 0.38 }, { transform: 'translateY(0) scale(.95)', offset: 0.72 }, { transform: 'none' }];
type Stall = 'sell' | 'order' | 'decor';

/** Paintings that fill the screen beside a board, and which part of their height matters most. */
const BACKDROPS = { 'ghe-hang': '8%', 'cho-rau': '70%', 'ghe-lon': '30%', 'cho-noi': '35%', bep: '60%' };
type Backdrop = keyof typeof BACKDROPS;
/** How a board is laid out: beside a painting, as the basket, as the menu, or plain. */
/** A place on the map of the hamlet; see play/places.ts. */
export type MapPlace = {
  id: string; name: string; picture: string;
  /** On the painted map (art/ui/ban-do.png), in percent from the left and the top. */
  at: [number, number];
  /** What can be done there, as somebody at home would say it. */
  what(state: FarmState): string[];
  /** Whether there is something to do there right now. */
  now(state: FarmState): boolean;
};
type Look = Backdrop | 'bag' | 'menu' | '' | 'map';

/** Something the player can turn on and off in the menu. */
export type Switch = { name: string; on(): boolean; flip(): void };

/** One picture of the story with the words under it. */
export type Scene = { picture: string; words: string };

/** Everything drawn over the scene with ordinary page elements. */
export class Hud {
  private act = $<HTMLButtonElement>('#act');
  private noticeTimer = 0;
  private onClose: (() => void) | null = null;
  private typing = 0;
  private tab: Tab = 'seeds';
  private stall: Stall = 'sell';
  private chosen: { id: CropId | GoodId; seed: boolean } | null = null;
  private barKey = '';
  /** The frame around what is held; it glides from slot to slot. */
  private glow = h('i', { id: 'glow' });
  /** The big button is held down. */
  pressed = false;

  constructor(private on: { act(): void; uproot(): void; map(): void; choose(id: Held): void; menu(): void; bag(): void; eat(id: GoodId): void; claim(page: PageId): void; turn(): void }) {
    this.act.addEventListener('click', () => on.act());
    $('#uproot').addEventListener('click', () => on.uproot());
    this.act.addEventListener('pointerdown', () => { this.pressed = true; });
    for (const end of ['pointerup', 'pointercancel', 'blur']) addEventListener(end, () => { this.pressed = false; });
    $('#pause-open').addEventListener('click', () => on.menu());
    $('#bag-open').addEventListener('click', () => on.bag());
    $('#map-open').addEventListener('click', () => on.map());
    $('#talk').addEventListener('click', () => this.advance());
    for (const id of ['#board-list', '#bar']) $(id).addEventListener('scroll', () => { this.fade(id); this.label(); }, { passive: true });
    for (const close of document.querySelectorAll('.close')) close.addEventListener('click', () => this.close());
  }

  /** The name stands right over the thing it names. */
  private label(): void {
    const slot = $('#bar [aria-checked=true]') as HTMLElement | null;
    const name = $('#held');
    if (slot) name.style.translate = `${Math.max(0, slot.offsetLeft - $('#bar').scrollLeft + slot.offsetWidth / 2 - name.offsetWidth / 2)}px 0`;
  }

  /** Shows that a list goes on past its edge. */
  private fade(id: string): void {
    const list = $(id);
    list.classList.toggle('more', list.scrollTop + list.clientHeight < list.scrollHeight - 6 || list.scrollLeft + list.clientWidth < list.scrollWidth - 6);
  }

  show(): void { $('#hud').hidden = false; }

  /** Reads the paintings of a shop while the player walks up to it, so its board opens at once. Kept nowhere: the browser holds them as long as it likes. */
  expect(...paintings: Backdrop[]): void {
    for (const name of paintings) {
      if (this.expected.has(name)) continue;
      this.expected.add(name);
      void Object.assign(new Image(), { src: `story/${name}.webp` }).decode().catch(() => this.expected.delete(name));
    }
  }
  private expected = new Set<Backdrop>();
  /** True while a talk or a board covers the game. */
  get busy(): boolean { return !$('#talk').hidden || !$('#board').hidden; }

  /** True while a board lies over the game: nothing moves behind it. */
  get boarded(): boolean { return !$('#board').hidden; }

  /** The clock, in steps of ten minutes. */
  time(hour: number): void {
    const h = Math.floor(hour);
    const text = `${h}:${String(Math.floor((hour - h) * 6) * 10).padStart(2, '0')}`;
    if ($('#hour').textContent !== text) $('#hour').textContent = text;
    // After dark there is no sun to show, only tomorrow's weather.
    $('#weather').hidden = hour > 18.6 || hour < 5.4;
  }

  /** Nước lớn, nước ròng or nước đứng. */
  tide(name: string, spring: string): void {
    const text = `${name} · ${spring}`;
    if ($('#tide').textContent !== text) $('#tide').textContent = text;
  }

  refresh(state: FarmState, held: Held): void {
    $('#day').textContent = `Ngày ${state.day} · ${WEEKDAY[weekday(state.day)]}`;
    this.time(state.hour);
    for (const [id, day] of [['#weather', state.day], ['#tomorrow', state.day + 1]] as const) {
      const image = $<HTMLImageElement>(id);
      const weather = weatherOn(day);
      if (!image.src.endsWith(`troi-${weather}.webp`)) image.src = `items/troi-${weather}.webp`;
      image.alt = `${day === state.day ? 'Hôm nay' : 'Mai'}: ${WEATHER[weather].name}`;
    }
    // Both hands are on the paddle.
    $('#hotbar').hidden = state.afloat;
    $('#money').textContent = state.money.toLocaleString('vi');
    $('#energy').textContent = `${state.energy}/${state.maxEnergy}`;
    $('#energy-fill').style.transform = `scaleX(${state.energy / state.maxEnergy})`;
    $('#energy-fill').classList.toggle('low', state.energy <= 6);
    const told = hint(state);
    if (told !== $('#hint-text').textContent) {
      $('#hint-text').textContent = told;
      // News stands out; after a while it steps back.
      const plate = $('#hint');
      plate.style.animation = 'none';
      void plate.offsetWidth;
      plate.style.animation = '';
    }
    this.drawBar(state, held);
  }

  /** The row of seeds and supplies the player owns; digits pick from it. */
  barItems(state: FarmState, held: Held): Held[] {
    const owned = (id: Held) => (isTool(id) ? id !== 'can_cau' || state.tools.can_cau : (isCrop(id) ? state.seeds[id] : state.goods[id]) > 0);
    return [...TOOL_IDS, ...CROP_IDS, ...SUPPLY_IDS].filter((id) => owned(id) || id === held);
  }

  /** The hands are empty, whatever is chosen. */
  stowed = false;

  private drawBar(state: FarmState, held: Held): void {
    const items = this.barItems(state, held);
    const bar = $('#bar');
    const key = items.join();
    if (key !== this.barKey) {
      this.barKey = key;
      bar.replaceChildren(...items.map((id, i) => {
        const slot = h('button', { className: isTool(id) ? 'slot tool' : 'slot', key: id }, picture(seedPicture(id)), !isTool(id) && h('b'), i < 9 && h('kbd', {}, String(i + 1)));
        slot.setAttribute('role', 'radio');
        slot.addEventListener('click', () => this.on.choose(id));
        return slot;
      }));
    }
    const glow = this.glow;
    if (glow.parentElement !== bar) bar.append(glow);
    for (const slot of bar.querySelectorAll<HTMLElement>('.slot')) {
      const id = slot.dataset.key as Held;
      const count = isTool(id) ? null : isCrop(id) ? state.seeds[id] : state.goods[id];
      if (count !== null) slot.querySelector('b')!.textContent = String(count);
      const chosen = id === held && !this.stowed;
      const taken = chosen && slot.getAttribute('aria-checked') === 'false';
      slot.setAttribute('aria-checked', String(chosen));
      // What has just been taken up hops once in its slot.
      if (taken) slot.querySelector('img')!.animate(HOP, { duration: 380, easing: 'ease-out' });
      slot.setAttribute('aria-label', `${isCrop(id) ? 'Giống ' : ''}${itemName(id)}${count === null ? '' : `: ${count}`}`);
      slot.classList.toggle('empty', count === 0);
      if (id !== held) continue;
      slot.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      glow.style.transform = `translateX(${slot.offsetLeft}px)`;
    }
    glow.style.opacity = this.stowed ? '0' : '';
    this.fade('#bar');
    $('#held').textContent = this.stowed ? 'Tay không' : `${isCrop(held) ? 'Giống ' : ''}${isCrop(held) ? itemName(held).toLowerCase() : itemName(held)}`;
    this.label();
  }

  /** The big button: what it would do here, or why not. */
  prompt(label: string | null, image = '', enabled = true): void {
    this.act.hidden = label === null;
    this.act.disabled = !enabled;
    if (label === null) return;
    const [icon, text] = [this.act.querySelector('img')!, this.act.querySelector('span')!];
    if (text.textContent !== label) text.textContent = label;
    icon.hidden = !image;
    icon.classList.toggle('face', image.startsWith('../'));
    if (image && !icon.src.endsWith(`/${image.replace('../', '')}.webp`)) icon.src = `items/${image}.webp`;
  }

  /** The second button, for taking a plant out again. */
  offerUproot(on: boolean): void { $('#uproot').hidden = !on; }

  notice(text: string, image?: string): void {
    const box = $('#notice');
    box.replaceChildren(...(image ? [picture(image)] : []), text);
    box.classList.add('on');
    clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => box.classList.remove('on'), 2000);
  }

  stick(at: { x: number; y: number; dx: number; dy: number } | null): void {
    const stick = $('#stick');
    stick.classList.toggle('on', at !== null);
    if (!at) return;
    // The stick lives inside the scaled interface, touches are measured on the screen.
    const ui = $('#ui');
    const scale = Number(ui.dataset.scale);
    stick.style.left = `${(at.x - ui.offsetLeft) / scale}px`;
    stick.style.top = `${(at.y - ui.offsetTop) / scale}px`;
    (stick.firstElementChild as HTMLElement).style.transform = `translate(${at.dx * 42}px, ${at.dy * 42}px)`;
  }

  private speaker: Person | NeighbourId | null = null;
  /** Called for every few letters that appear. */
  onLetters: ((who: Person | NeighbourId) => void) | null = null;
  /** Who is saying something right now; null once the sentence is out. */
  get speaking(): Person | NeighbourId | null { return !$('#talk').hidden && $('#line i')?.textContent ? this.speaker : null; }

  /** A talk: portrait, name and words that appear as they are spoken. */
  talk(who: Person | NeighbourId, line: string, onClose?: () => void, hearts = ''): void {
    this.speaker = who;
    $('#speaker').replaceChildren(isNeighbour(who) ? NEIGHBOURHOOD[who].name : SPEAKER[who], ...(hearts ? [h('i', {}, ` ${hearts}`)] : []));
    $<HTMLImageElement>('#portrait').src = `portraits/${who}.webp`;
    const shown = $('#line');
    // Screen readers get the whole sentence at once.
    shown.replaceChildren(h('span'), h('i', {}, line));
    const [said, rest] = shown.children;
    clearInterval(this.typing);
    let count = matchMedia('(prefers-reduced-motion: reduce)').matches ? line.length : 0;
    const step = () => {
      count = Math.min(count + 2, line.length);
      if (count < line.length && count % 6 === 0) this.onLetters?.(who);
      said.textContent = line.slice(0, count);
      rest.textContent = line.slice(count);
      if (count === line.length) clearInterval(this.typing);
    };
    step();
    this.typing = window.setInterval(step, 32);
    this.open('#talk', onClose);
    $('#next').focus({ preventScroll: true });
  }

  /** First finishes the sentence, then closes the talk. */
  advance(): void {
    const rest = $('#line i');
    if (rest?.textContent) {
      clearInterval(this.typing);
      $('#line span').textContent += rest.textContent;
      rest.textContent = '';
    } else this.close();
  }

  private open(id: '#talk' | '#board', onClose?: () => void): void {
    $('#talk').hidden = id !== '#talk';
    $('#board').hidden = id !== '#board';
    $('#hud').classList.add('covered');
    this.onClose = onClose ?? null;
  }

  close(): void {
    if (!this.busy) return;
    clearInterval(this.typing);
    $('#talk').hidden = $('#board').hidden = true;
    $('#hud').classList.remove('covered');
    (document.activeElement as HTMLElement | null)?.blur();
    const done = this.onClose;
    this.onClose = null;
    done?.();
  }

  /** The tabs of a board; picking one starts its list from the top. */
  private tabs<T extends string>(all: readonly (readonly [T, string])[], now: T, pick: (id: T) => void): HTMLElement[] {
    return all.map(([id, name]) => {
      const tab = h('button', { className: 'tab', key: `tab-${id}`, onclick: () => { $('#board-list').scrollTop = 0; pick(id); } }, name);
      tab.setAttribute('aria-pressed', String(id === now));
      return tab;
    });
  }

  /** Fills the big board and keeps the place of somebody using the keyboard. */
  private board(title: string, state: FarmState, tabs: HTMLElement[], cards: HTMLElement[], foot: Children, look: Look = ''): void {
    const focused = (document.activeElement as HTMLElement | null)?.dataset.key;
    const list = $('#board-list');
    const scroll = $('#board').hidden ? 0 : list.scrollTop;
    $('#board-title').textContent = title;
    $('#board-money').replaceChildren(price(state.money));
    $('#board-tabs').replaceChildren(...tabs);
    list.replaceChildren(...cards);
    $('#board-foot').replaceChildren(...foot.filter((f): f is Node | string => !!f));
    const scenic = look in BACKDROPS;
    $('#board').className = scenic ? 'scenic' : look;
    $('#backdrop').hidden = !scenic;
    if (scenic) $('#backdrop').style.backgroundImage = `url(story/${look}.webp)`;
    if (scenic) $('#backdrop').style.backgroundPositionY = BACKDROPS[look as Backdrop];
    if ($('#board').hidden) this.open('#board');
    list.scrollTop = scroll;
    this.fade('#board-list');
    if (focused) $('#board').querySelector<HTMLElement>(`[data-key="${focused}"]:not(:disabled)`)?.focus({ preventScroll: true });
  }

  /** The menu of the running game. The clock stands still while it is open. */
  menu(state: FarmState, switches: Switch[], leave: () => void, page: 'rest' | 'help' = 'rest'): void {
    const tabs = this.tabs([['rest', 'Tạm nghỉ'], ['help', 'Cách chơi']], page, (id) => this.menu(state, switches, leave, id));
    const rows = switches.map(({ name, on, flip }) => {
      const row = h('button', { className: 'switch', key: name, onclick: () => { flip(); this.menu(state, switches, leave); } }, h('span', { className: 'about' }, h('b', {}, name)), h('i'));
      row.setAttribute('role', 'switch');
      row.setAttribute('aria-checked', String(on()));
      return row;
    });
    const fine = matchMedia('(pointer: fine)').matches;
    const pages = HELP.map(({ image, name, touch, keys }) => this.card(image, name, fine ? keys : touch, []));
    this.board('Menu', state, tabs, page === 'help' ? pages : rows, [
      h('p', {}, h('b', {}, `Vườn của ${state.playerName}, ngày ${state.day}`), 'Vườn tự lưu sau mỗi việc.'),
      h('button', { className: 'wood', key: 'leave', onclick: leave }, 'Về màn hình đầu'),
      h('button', { className: 'wood green', key: 'go', onclick: () => this.close() }, 'Chơi tiếp'),
    ], 'menu');
  }

  private card(image: string, name: string, note: string | HTMLElement, side: Children, locked = false): HTMLElement {
    return h('div', { className: locked ? 'card locked' : 'card' }, h('div', { className: 'slot' }, picture(image)), h('div', { className: 'about' }, h('b', {}, name), h('small', {}, note)), ...side);
  }

  /** The map of the hamlet: a painted picture with a pin for every place, and what can be done at the one that is picked. */
  map(state: FarmState, places: MapPlace[], here: [number, number], go: (id: string) => void, picked = places[0].id): void {
    const place = places.find(({ id }) => id === picked)!;
    const pins = places.map(({ id, name, picture: image, at: [x, y], now }) => {
      const pin = h('button', { className: now(state) ? 'pin now' : 'pin', key: `pin-${id}`, onclick: () => this.map(state, places, here, go, id) }, picture(image));
      pin.setAttribute('aria-label', now(state) ? `${name}, đang có việc` : name);
      pin.setAttribute('aria-pressed', String(id === picked));
      pin.style.left = `${x}%`;
      pin.style.top = `${y}%`;
      return pin;
    });
    const me = h('span', { className: 'me' });
    me.style.left = `${here[0]}%`;
    me.style.top = `${here[1]}%`;
    this.board('Bản đồ xóm', state, [], [h('div', { className: 'chart' }, ...pins, me)], [
      h('p', {}, h('b', {}, place.name), ...place.what(state).map((line) => h('span', {}, line))),
      h('button', { className: 'wood green', key: 'go', disabled: state.afloat, onclick: () => go(picked) }, state.afloat ? 'Lên bờ đã' : 'Chạy tới'),
    ], 'map');
  }

  shop(state: FarmState, line: string, on: ShopActions): void {
    const tabs = this.tabs(TABS, this.tab, (tab) => { this.tab = tab; this.shop(state, line, on); });
    const buy = (key: string, cost: number, action: () => void, owned?: number) => [
      owned !== undefined && h('small', { className: 'owned' }, `Có ${owned}`),
      h('button', { className: 'wood green', key, disabled: state.money < cost, onclick: action }, 'Mua', price(cost)),
    ];
    this.board('Ghe bác Ba', state, tabs, this.shopCards(state, on, buy), [h('img', { src: 'portraits/bac-ba.webp', alt: '' }), h('p', {}, this.tab === 'sell' ? SELLING : line)], 'ghe-hang');
  }

  private shopCards(state: FarmState, on: ShopActions, buy: (key: string, cost: number, action: () => void, owned?: number) => Children): HTMLElement[] {
    if (this.tab === 'seeds') {
      return CROP_IDS.map((id) => (state.isOpen(id)
        ? this.card(`giong-${id}`, `Giống ${itemName(id).toLowerCase()}`, `${inSeason(id, state.day) ? 'Đúng mùa +20%. ' : ''}${itemNote(id, true)}`, buy(id, CROPS[id].seedPrice, () => on.seed(id), state.seeds[id]))
        : this.card(`giong-${id}`, `Giống ${itemName(id).toLowerCase()}`, `Buôn bán thêm ${CROPS[id].opens - state.earned} đồng nữa bác mới lấy về`, [], true)));
    }
    const goods = (ids: GoodId[]) => ids.map((id) => this.card(id, GOODS[id].name, GOOD_NOTE[id], buy(id, GOODS[id].buyPrice, () => on.good(id), state.goods[id])));
    if (this.tab === 'supplies') return goods([...SUPPLY_IDS]);
    if (this.tab === 'food') return goods(FOODS);
    if (this.tab === 'tools') return [...TOOL_IDS.map((id) => this.card(id, TOOLS[id].name, TOOLS[id].gain, state.tools[id] ? [h('span', { className: 'owned' }, 'Đã có')] : buy(id, TOOLS[id].price, () => on.tool(id)))), ...goods(SNARES)];
    return this.sellCards(state, (id, amount) => on.sell(id, amount), 'home');
  }

  /** Everything that can be sold, at bác Ba's steady prices or at the market's. */
  private sellCards(state: FarmState, sell: (id: CropId | GoodId, amount: number) => void, place: Place): HTMLElement[] {
    const goods = [...CROP_IDS, ...GOOD_IDS].filter((id) => state.sellable(id) > 0);
    const hot = place === 'lane' ? hotGoods(state.day, state.earned) : [];
    const kept = this.keptNote(state);
    if (!goods.length) return [kept ?? h('p', { className: 'none' }, place !== 'home' ? 'Giỏ trống trơn, chưa có gì bán. Sáng mai đem đồ ra sớm nghen.' : 'Chưa có gì bán hết trơn. Chừng nào chín thì chở ra đây bác mua cho.')];
    const total = goods.reduce((sum, id) => sum + state.sellable(id) * state.price(id, place), 0);
    // Selling everything takes two taps, so a stray thumb costs nothing.
    let sure = false;
    const all = h('button', { className: 'wood gold wide', key: 'all', onclick: () => {
      if (sure) return goods.forEach((id) => sell(id, state.sellable(id)));
      sure = true;
      all.replaceChildren(`Chạm lần nữa để bán hết ${goods.length} món`, price(total));
    } }, `Bán hết ${goods.length} món`, price(total));
    return [...(kept ? [kept] : []), all, ...goods.map((id) => {
      const count = state.sellable(id);
      return this.card(id, `${itemName(id)} ×${count}`, hot.includes(id) ? `Hút hàng: ${state.price(id, place)} đồng, thường ${priceOn(id, state.day)}` : `${state.price(id, place)} đồng một phần`, [
        count > 1 && h('button', { className: 'wood', key: `${id}-1`, onclick: () => sell(id, 1) }, 'Bán 1'),
        h('button', { className: 'wood green', key: `${id}-all`, onclick: () => sell(id, count) }, `Bán ${count}`, price(count * state.price(id, place))),
      ]);
    })];
  }

  /** What has been put aside, and for whom. */
  private keptNote(state: FarmState): HTMLElement | null {
    const list = (of: 'request' | 'order') => [...CROP_IDS, ...GOOD_IDS].filter((id) => sellPrice(id) && state.kept(id)[of]).map((id) => `${state.kept(id)[of]} ${itemName(id).toLowerCase()}`).join(', ');
    const [wish, boat] = [list('request'), list('order')];
    const parts = [wish && `${wish} cho ${SPEAKER[state.request!.from]}`, boat && `${boat} cho ghe lớn`].filter(Boolean);
    return parts.length ? h('p', { className: 'kept' }, `Đã cất riêng ${parts.join('; ')}, không bán lộn đâu.`) : null;
  }

  /** Chái bếp: what stands in the crocks, and what could go in. */
  kitchen(state: FarmState, line: string, on: { cook(id: RecipeId): void; open(index: number): void; crock(): void }): void {
    const standing = state.crocks.flatMap((crock, index) => {
      if (!crock) return [];
      const left = state.nightsLeft(crock);
      return [this.card(crock.recipe, `Khạp ${index + 1}: ${itemName(crock.recipe)}`, left ? `Còn ${left} đêm` : 'Tới ngày rồi', [h('button', { className: 'wood gold', key: `crock-${index}`, disabled: left > 0, onclick: () => on.open(index) }, left ? 'Đang ủ' : 'Giở ra')])];
    });
    const room = state.crocks.includes(null);
    const recipes = RECIPE_IDS.map((id) => this.card(id, itemName(id), h('span', {}, ...RECIPES[id].needs.flatMap(([want, amount]) => { const got = Math.min(state.sellable(want), amount); return [h('span', { className: got < amount ? 'lacks' : '' }, `${got}/${amount} ${itemName(want).toLowerCase()}`), ', ']; }).slice(0, -1), `. ${RECIPES[id].nights} đêm, bán ${sellPrice(id)} đồng`), [
      h('button', { className: 'wood green', key: id, disabled: !state.canCook(id), onclick: () => on.cook(id) }, room ? 'Làm' : 'Hết khạp'),
    ]));
    const cost = state.crockPrice;
    const more = cost === null ? [] : [this.card('khap', HOME.crock, HOME.crockNote, [h('button', { className: 'wood gold', key: 'crock', disabled: state.money < cost, onclick: on.crock }, 'Mua', price(cost))])];
    this.board(HOME.title, state, [], [...standing, ...recipes, ...more], [h('img', { src: 'portraits/ma.webp', alt: '' }), h('p', {}, line)], 'bep');
  }

  /** Chợ nổi: the best prices for what the river and the forest give, and a hot bowl of noodles. */
  floatingMarket(state: FarmState, line: string, on: { sell(id: CropId | GoodId, amount: number): void; eat(): void }): void {
    const bowl = this.card('suc', 'Tô hủ tiếu', `Ăn liền, hồi ${NOODLES.energy} sức`, [h('button', { className: 'wood green', key: 'noodles', disabled: state.money < NOODLES.price, onclick: on.eat }, 'Ăn', price(NOODLES.price))]);
    this.board(FLOAT.title, state, [], [bowl, ...this.sellCards(state, on.sell, 'float')], [h('p', {}, line)], 'cho-noi');
  }

  /** The morning market: today's prices, and things for the yard. */
  market(state: FarmState, line: string, on: MarketActions): void {
    const { order } = state;
    if (!order && this.stall === 'order') this.stall = 'sell';
    const stalls: [Stall, string][] = [['sell', 'Bán hàng'], ...(order ? [['order', 'Ghe lớn'] as [Stall, string]] : []), ['decor', 'Sắm đồ']];
    const tabs = this.tabs(stalls, this.stall, (stall) => { this.stall = stall; this.market(state, line, on); });
    const mend = state.nextRepair;
    const repair = mend && this.card(`sua-${mend}`, `Sửa nhà: ${REPAIRS[mend].name}`, `${REPAIR_NOTE[mend]}. +${REPAIR_ENERGY} sức mỗi ngày`, [h('button', { className: 'wood gold', key: 'repair', disabled: state.money < REPAIRS[mend].price, onclick: on.repair }, 'Làm', price(REPAIRS[mend].price))]);
    const wanted = this.stall === 'order' && order ? [
      h('button', { className: 'wood gold wide', key: 'ship', disabled: !state.canShip(), onclick: on.ship }, shipIsIn(state.day) ? 'Giao hết cho ghe' : 'Thứ bảy ghe ghé', price(order.money)),
      ...order.items.map(({ want, amount }) => this.card(want, `${itemName(want)} ×${amount}`, state.owned(want) >= amount ? 'Đủ rồi' : h('span', { className: 'lacks' }, `Còn thiếu ${amount - state.owned(want)}`), [h('span', { className: 'owned' }, `Có ${state.owned(want)}`)])),
    ] : null;
    const cards = wanted ?? (this.stall === 'sell' ? this.sellCards(state, on.sell, 'lane') : [...(repair ? [repair] : []), ...DECOR_IDS.filter((id) => carries(`models/${id}.glb`)).map((id) => this.card(id, DECOR[id].name, DECOR_NOTE[id], state.decor.includes(id)
      ? [h('span', { className: 'owned' }, 'Đã có')]
      : [h('button', { className: 'wood green', key: id, disabled: state.money < DECOR[id].price, onclick: () => on.decor(id) }, 'Mua', price(DECOR[id].price))]))]);
    this.board('Chợ trên bến', state, tabs, cards, [h('p', {}, this.stall === 'sell' ? line : this.stall === 'order' && order ? MARKET.order(order, shipIsIn(state.day), state.gender, rankOf(state.deliveries)) : MARKET.decor)], this.stall === 'order' ? 'ghe-lon' : 'cho-rau');
  }

  /** Mâm cơm chiều: what is in the basket, by the name of the dish it would make. */
  supper(state: FarmState, pick: (id: Wanted) => void): void {
    const cards = state.dishes.map((id) => this.card(id, dishName(id), `${itemName(id)}, đang có ${state.owned(id)}`, [h('button', { className: 'wood green', key: id, onclick: () => pick(id) }, 'Nấu')]));
    this.board(SUPPER_TEXT.title, state, [], cards, [h('img', { src: 'portraits/ma.webp', alt: '' }), h('p', {}, SUPPER_TEXT.ask(dishName(state.craving)))]);
  }

  /** Sổ miệt vườn: what has been found so far, page by page. */
  book(state: FarmState): void {
    const pages = PAGE_IDS.map((page) => {
      const { name, reward, ids } = PAGES[page];
      const found = ids.filter((id) => state.seen.includes(id)).length;
      const slots = ids.map((id) => {
        const known = state.seen.includes(id);
        const slot = h('div', { className: known ? 'slot' : 'slot unknown', title: known ? itemName(id) : '' }, picture(id));
        slot.setAttribute('role', 'img');
        slot.setAttribute('aria-label', known ? itemName(id) : 'Chưa gặp');
        return slot;
      });
      const side = state.pages.includes(page) ? h('span', { className: 'owned' }, 'Đã nhận thưởng')
        : h('button', { className: 'wood green', key: page, disabled: found < ids.length, onclick: () => this.on.claim(page) }, 'Thưởng', price(reward));
      return h('section', { className: 'page' }, h('div', { className: 'head' }, h('b', {}, name), h('small', {}, `${found}/${ids.length}`), side), h('div', { className: 'grid' }, ...slots));
    });
    this.board('Sổ miệt vườn', state, this.bagTabs(state, 'book'), pages, [h('p', {}, 'Má: Có món gì mới, con ghi vô đây nghen. Đầy một trang là má thưởng.')]);
  }

  private bagTabs(state: FarmState, now: 'bag' | 'book'): HTMLElement[] {
    return this.tabs([['bag', 'Giỏ'], ['book', 'Sổ']], now, (id) => {
      if (id === 'bag') return this.bag(state);
      this.on.turn();
      this.book(state);
    });
  }

  /** The basket: everything owned, with what can be done with the chosen thing. */
  bag(state: FarmState): void {
    const things = [
      ...CROP_IDS.map((id) => ({ id, seed: false, count: state.harvest[id] })), ...GOOD_IDS.map((id) => ({ id, seed: false, count: state.goods[id] })),
      ...CROP_IDS.map((id) => ({ id, seed: true, count: state.seeds[id] })),
    ].filter((t) => t.count > 0);
    const same = (t: { id: string; seed: boolean }) => t.id === this.chosen?.id && t.seed === this.chosen.seed;
    if (!things.some(same)) this.chosen = things[0] ?? null;
    const slots = (some: typeof things) => some.map((t) => {
      const slot = h('button', { className: 'slot', key: `${t.id}-${t.seed}`, onclick: () => { this.chosen = t; this.bag(state); } }, picture(t.seed ? `giong-${t.id}` : t.id), h('b', {}, String(t.count)));
      slot.setAttribute('aria-pressed', String(same(t)));
      slot.setAttribute('aria-label', `${t.seed ? 'Giống ' : ''}${itemName(t.id)}: ${t.count}`);
      return slot;
    });
    const tools = TOOL_IDS.filter((id) => state.tools[id]).map((id) => h('div', { className: 'slot', title: TOOLS[id].name }, picture(id)));
    const useful = (id: CropId | GoodId) => !isCrop(id) && (!!GOODS[id].energy || (SUPPLY_IDS as readonly string[]).includes(id));
    const sections: [string, HTMLElement[]][] = [
      ['Vườn và sông', slots(things.filter((t) => !t.seed && !useful(t.id)))], ['Ăn uống, vật tư', slots(things.filter((t) => !t.seed && useful(t.id)))],
      ['Hột giống', slots(things.filter((t) => t.seed))], ['Đồ nghề', tools],
    ];
    const foot: Children = [];
    if (this.chosen) {
      const { id, seed } = this.chosen;
      const asked = !seed && state.request?.want === id ? `${SPEAKER[state.request.from]} đang nhờ món này.` : '';
      const count = things.find(same)!.count;
      foot.push(picture(seed ? `giong-${id}` : id), h('p', {}, h('b', {}, `${seed ? 'Giống ' : ''}${seed ? itemName(id).toLowerCase() : itemName(id)}`), itemNote(id, seed), h('br'), `Đang có ${count}`), asked && h('p', { className: 'asked' }, asked));
      if (!isCrop(id) && GOODS[id].energy) {
        const full = state.energy >= state.maxEnergy;
        foot.push(h('button', { className: 'wood green', key: 'use', disabled: full, onclick: () => this.on.eat(id) }, full ? 'Đang no' : 'Ăn uống'));
      } else if (seed || (SUPPLY_IDS as readonly string[]).includes(id)) {
        foot.push(h('button', { className: 'wood green', key: 'use', onclick: () => { this.on.choose(id as Held); this.close(); } }, 'Cầm lên'));
      }
    }
    this.board('Giỏ đồ', state, this.bagTabs(state, 'bag'), [
      ...sections.filter(([, some]) => some.length).map(([name, some]) => h('section', { className: 'page' }, h('b', {}, name), h('div', { className: 'grid' }, ...some))),
      ...(things.length ? [] : [h('p', { className: 'none' }, 'Giỏ trống trơn.')]),
    ], foot, 'bag');
  }

  /**
   * Covers the game with story pictures, runs `change` behind the first one, and comes back.
   * `change` may give one more scene to end with. A tap goes on sooner.
   */
  async story(scenes: Scene[], change: () => Scene | void, seconds: number): Promise<void> {
    const story = $('#story');
    const text = $('#story p');
    const frames = [...story.querySelectorAll('img')];
    const show = async ({ picture, words }: Scene) => {
      const [now, next] = frames[0].classList.contains('on') ? frames : [frames[1], frames[0]];
      next.src = `story/${picture}.webp`;
      // A picture that will not load leaves the warm paper behind it.
      await Promise.race([next.decode().catch(() => {}), wait(2500)]);
      next.classList.add('on');
      now.classList.remove('on');
      text.textContent = words;
      story.classList.add('on');
    };
    const pause = async () => {
      const skip = new AbortController();
      const tapped = new Promise<void>((done) => {
        story.addEventListener('pointerdown', () => done(), skip);
        addEventListener('keydown', ({ key, repeat }) => { if (!repeat && ['e', 'E', 'Enter', ' '].includes(key)) done(); }, skip);
      });
      await Promise.race([wait(seconds * 1000), tapped]);
      skip.abort();
    };
    await show(scenes[0]);
    await wait(700);
    const last = change();
    await pause();
    for (const scene of [...scenes.slice(1), ...(last ? [last] : [])]) { await show(scene); await pause(); }
    story.classList.remove('on');
    await wait(600);
    for (const frame of frames) frame.classList.remove('on');
  }

  failed(message: string): void {
    $('#progress').hidden = true;
    $('#menu').hidden = true;
    $('#title').hidden = false;
    $('#failed').hidden = false;
    $('#failed').textContent = message;
  }

  /** The opening page. Resolves with a saved game to go on with, or a name for a new one. */
  title(saved: FarmState | null, clean: (raw: string) => string): Promise<{ resume: true } | { name: string; gender: Gender }> {
    $('#progress').hidden = true;
    $('#menu').hidden = false;
    const name = $<HTMLInputElement>('#name');
    const resume = $<HTMLButtonElement>('#resume');
    // Somebody with a farm sees only their farm; starting over takes a small link, a question, and the form.
    const turnTo = (page: 'saved' | 'new') => {
      $('#saved').hidden = page !== 'saved';
      $('#new').hidden = page !== 'new';
      $('#sure').hidden = true;
    };
    turnTo(saved ? 'saved' : 'new');
    if (saved) {
      $<HTMLImageElement>('#saved img').src = `portraits/${saved.gender}.webp`;
      $('#saved b').textContent = `Vườn của ${saved.playerName}`;
      $('#saved span').textContent = `Ngày ${saved.day}, có ${saved.money.toLocaleString('vi')} đồng`;
      $('#sure-title').textContent = `Bỏ vườn của ${saved.playerName}?`;
      $('#sure-text').textContent = `Vườn đang ở ngày ${saved.day}, có ${saved.money.toLocaleString('vi')} đồng. Làm lại từ đầu là mất hết, không lấy lại được.`;
      $('#back').hidden = false;
      $('#restart').addEventListener('click', () => { $('#sure').hidden = false; $('#sure-no').focus(); });
      $('#sure-no').addEventListener('click', () => turnTo('saved'));
      $('#sure').addEventListener('keydown', ({ key }) => { if (key === 'Escape') turnTo('saved'); });
      $('#sure-yes').addEventListener('click', () => turnTo('new'));
      $('#back').addEventListener('click', () => turnTo('saved'));
    } else if (matchMedia('(pointer: fine)').matches) name.focus();
    return new Promise((done) => {
      const finish = (choice: { resume: true } | { name: string; gender: Gender }) => {
        name.blur();
        $('#title').hidden = true;
        done(choice);
      };
      resume.addEventListener('click', () => finish({ resume: true }));
      name.addEventListener('input', () => name.setCustomValidity(''));
      $('#new').addEventListener('submit', (event) => {
        event.preventDefault();
        const typed = clean(name.value);
        if (typed) return finish({ name: typed, gender: $<HTMLInputElement>('#new input[name=gender]:checked').value as Gender });
        name.setCustomValidity('Bạn nhập tên giúp mình nghen');
        name.reportValidity();
      });
    });
  }
}

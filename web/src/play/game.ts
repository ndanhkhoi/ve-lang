import { Object3D, Vector3 } from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clock } from '../core/clock';
import { blocked, enterFullscreen, followScreen, view } from '../core/device';
import { Input } from '../core/input';
import { Sound } from '../core/sound';
import { KEY, store } from '../core/storage';
import { Contacts } from '../gfx/contact';
import { Mirror } from '../gfx/mirror';
import { Quality } from '../gfx/quality';
import { Sky } from '../gfx/sky';
import { Splashes } from '../gfx/splash';
import { touch } from '../gfx/touch';
import { Actor } from '../people/actor';
import { Animals } from '../people/animals';
import { Crew } from '../people/crew';
import { Seller } from '../people/seller';
import { Villagers } from '../people/villagers';
import { cleanName, FarmState, type Gender, type Person } from '../rules/farm-state';
import { type GoodId, itemName } from '../rules/goods';
import { marketOpen, type PageId, PAGES } from '../rules/hamlet';
import type { NeighbourId } from '../rules/neighbours';
import { floatOpen, springOn, TIDE_NAME, tideAt, tideName } from '../rules/river';
import { Hud } from '../ui/hud';
import { blockedText, CO_SAU, DRAW, foodText, intro, LAND, MARKET } from '../ui/words';
import { CONTACTS, floorHeight, PLOTS, SELLERS, shore, smoothstep, SPOTS, underRoof, water, WATER_LEVEL } from '../world/layout';
import { CameraRig } from './camera';
import { FieldWork } from './field-work';
import { Gathering } from './gathering';
import { findWay, Guide } from './guide';
import { Homestead } from './homestead';
import { Rower } from './rower';
import { loadGame, type People, Session } from './session';
import type { Stage } from './stage';
import { findTarget, placeOfGoal, showTarget, type Target } from './targets';
import { Visits } from './visits';
import { onMap, type Place as MapStop, PLACES } from './places';
import { Walker } from './walker';

/** What the stage hands to the game: see stage.ts. */
export type Cast = { leads: Record<Gender, Actor>; people: People; rainHats: Object3D[] };

/** How long the first tap on dear land or a growing plant waits for the second, in milliseconds. */
const SURE_FOR = 4000;

/** The running game: takes what the player does, moves everything by one frame, and draws it. */
export class Game {
  readonly s: Session;
  readonly rig = new CameraRig();
  readonly visits: Visits;
  readonly gathering: Gathering;
  readonly fieldWork: FieldWork;
  readonly quality: Quality;
  readonly mirror: Mirror;
  readonly rower: Rower;
  private homestead: Homestead;
  readonly villagers: Villagers;
  /** The traders of the floating market. */
  readonly crew: Crew;
  private walker: Walker;
  private sky: Sky;
  private animals: Animals;
  private contacts: Contacts;
  private guide: Guide;
  private seller: Seller;
  private sellers: Actor[] = [];
  private target: Target = null;
  private guiding = store.get(KEY.guide) !== '0';
  /** The day cô Sáu was last heard. */
  private called = 0;
  /** Seconds the big button has been held down. */
  private pressed = 0;
  private frames = 0;
  private last = 0;

  constructor(private stage: Stage, private cast: Cast, models: GLTFLoader) {
    const { renderer, scene, sun, light, world } = stage;
    const { people } = cast;
    const sound = new Sound(store.isOn(KEY.muted), store.get(KEY.music) !== '0');
    const hud = new Hud({
      act: () => this.act(), uproot: () => this.uproot(), choose: (id) => this.s.choose(id), menu: () => this.openMenu(), bag: () => this.openBag(), map: () => this.openMap(),
      eat: (id) => this.eat(id), turn: () => sound.page(), claim: (page) => this.claim(page),
    });
    const input = new Input(renderer.domElement, {
      act: () => this.act(),
      pick: (i) => { const id = hud.barItems(this.s.state, this.s.held)[i]; if (id) this.s.choose(id); },
      bag: () => (hud.busy ? hud.close() : this.openBag()), map: () => (hud.busy ? hud.close() : this.openMap()), close: () => (hud.busy ? hud.close() : this.openMenu()),
      look: (dx, dy) => this.rig.look(dx, dy), zoom: (amount) => this.rig.zoom(amount), stick: (at) => hud.stick(at),
    });
    this.sky = new Sky(scene, sun, stage.fill, stage.clouds, (delay) => sound.thunder(delay));
    this.s = new Session(world, people, hud, sound, new Splashes(scene), input, (state) => this.sky.set(state.weather));
    this.animals = new Animals(scene, models, light, {
      duck: (pan, volume) => sound.duck(pan, volume), cluck: (pan) => sound.cluck(pan), bark: () => this.s.playing && sound.bark(), moo: (pan) => this.s.playing && sound.moo(pan),
    });
    this.gathering = new Gathering(this.s, scene);
    this.walker = new Walker(this.s);
    this.rower = new Rower(this.s);
    this.fieldWork = new FieldWork(this.s.bits, sound, hud, (index, job) => {
      if (job === 'trap') world.leaveTrap(index, this.s.state.day);
      this.s.changed();
    });
    this.homestead = new Homestead(this.s, this.fieldWork);
    this.seller = new Seller(people['co-sau']);
    this.villagers = new Villagers(scene, findWay);
    this.crew = new Crew(scene);
    this.visits = new Visits(this.s, () => this.seller, this.villagers);
    this.mirror = new Mirror(world.unmirrored, light ? 320 : 1024, light ? 4 : 1, light);
    this.guide = new Guide(scene, stage.arrow);
    this.contacts = new Contacts(scene, CONTACTS, people);
    for (const id of ['ma', 'ba', 'ti', 'bac-ba'] as const) {
      const { root } = people[id];
      root.position.set(SPOTS[id].x, floorHeight(SPOTS[id]), SPOTS[id].z);
      root.rotation.y = { ma: 0.12, ba: 0.1, ti: 0.5, 'bac-ba': 0 }[id];
      scene.add(root);
    }
    scene.add(people['co-sau'].root);
    // Ba má rest on the porch: she on the plank bed, he in the hammock.
    people.ma.seat = 0.45;
    people.ba.seat = 0.4;
    this.become('nu');
    this.quality = new Quality(renderer, sun, light, stage.ease, () => { this.s.fresh = 3; });
    document.addEventListener('visibilitychange', () => { this.last = 0; sound.sleep(document.hidden); input.release(); });
    followScreen(() => this.resize());
    world.refresh(this.s.state);
    this.aim(1);
  }

  /** Puts the chosen lead on the stage. */
  private become(gender: Gender): void {
    const { people } = this.s;
    people.player.take(null);
    people.player.root.removeFromParent();
    people.player = this.cast.leads[gender];
    this.s.carry();
    this.stage.scene.add(people.player.root);
    for (const id of ['ma', 'ba', 'ti', 'bac-ba', 'co-sau'] as const) people[id].watching = people.player.root;
    people['co-sau'].restless = false;
  }

  /** People at the market, who arrive after everything else has loaded. */
  addSeller(actor: Actor, { x, z, turn, y }: (typeof SELLERS)[number]): void {
    actor.habit = z > 20 ? 'tend' : 'hip';
    actor.root.position.set(x, floorHeight({ x, z }) + (y ?? 0), z);
    actor.root.rotation.y = turn;
    this.stage.scene.add(actor.root);
    this.sellers.push(actor);
  }

  /** True while leaving would cut something off. */
  get working(): boolean { return this.fieldWork.busy || this.s.busy; }

  /** Lets go of every key and finger, for when something covers the game. */
  pause(): void { this.s.input.release(); }

  /** Tells the player that the device has given up. */
  failed(message: string): void { this.s.hud.failed(message); }

  async start(): Promise<void> {
    const { s } = this;
    const saved = loadGame();
    if (saved) s.world.refresh(saved);
    // The title shows the hour the player left at.
    if (saved) s.state.minute = saved.minute;
    this.sky.set((saved ?? s.state).weather);
    // The first touch of the page already brings the garden to life, before the game begins.
    for (const first of ['pointerdown', 'keydown'] as const) addEventListener(first, () => s.sound.start(), { once: true });
    s.hud.onLetters = (who) => s.sound.say(VOICES[who]);
    const choice = await s.hud.title(saved, cleanName);
    void enterFullscreen();
    s.sound.start();
    if ('resume' in choice) {
      s.state = saved!;
      this.become(s.state.gender);
      return this.begin();
    }
    s.state = new FarmState(choice.name);
    s.state.gender = choice.gender;
    this.become(choice.gender);
    await s.hud.story(intro(choice.name, choice.gender), () => this.begin(), 4.5);
    s.people.ma.once('waving', 1.6);
    this.visits.talkToParent('ma');
  }

  private begin(): void {
    this.s.playing = this.s.input.enabled = true;
    this.s.hud.show();
    this.s.changed();
  }

  private openBag(): void {
    if (!this.s.open) return;
    this.pause();
    this.s.sound.tap();
    this.s.hud.bag(this.s.state);
  }

  private openMap(): void {
    const { s } = this;
    if (!s.open) return;
    this.pause();
    s.sound.page();
    s.hud.map(s.state, PLACES, onMap(this.rower.aboard ? this.rower.boat : s.at), (id) => this.runTo(PLACES.find((place) => place.id === id)!));
  }

  /** Runs there by itself, over the bridges, until it arrives or the player takes the stick. */
  private runTo({ name, to, look }: MapStop): void {
    const { s } = this;
    s.hud.close();
    s.sound.tap();
    const way = findWay(s.at, to).slice(1);
    if (!way.length) return;
    if (this.gathering.angler.busy) this.gathering.angler.stop();
    s.people.player.work(null);
    s.route = { to, look, way };
    s.hud.notice(`Chạy tới ${name[0].toLowerCase()}${name.slice(1)}. Kéo cần là dừng`);
  }

  private openMenu(): void {
    const { s, quality } = this;
    if (!s.open) return;
    s.sound.tap();
    this.pause();
    s.hud.menu(s.state, [
      { name: 'Nhạc nền', on: () => s.sound.music, flip: () => { s.sound.setMusic(!s.sound.music); store.turn(KEY.music, s.sound.music); } },
      { name: 'Âm thanh', on: () => !s.sound.muted, flip: () => { s.sound.setMuted(!s.sound.muted); store.turn(KEY.muted, s.sound.muted); } },
      { name: 'Đồ hoạ nhẹ', on: () => quality.plain, flip: () => { quality.plain = !quality.plain; } },
      { name: 'Mũi tên chỉ đường', on: () => this.guiding, flip: () => { this.guiding = !this.guiding; store.turn(KEY.guide, this.guiding); } },
    ], () => {
      // The farm is saved after everything that happens; only the hour has moved on since.
      s.changed();
      location.reload();
    });
  }

  private eat(id: GoodId): void {
    const { s } = this;
    if (!s.state.eat(id)) return s.sound.no();
    s.sound.eat();
    s.hud.notice(foodText(id), id);
    s.changed();
    s.hud.bag(s.state);
  }

  private claim(page: PageId): void {
    const { s } = this;
    const reward = s.state.claim(page);
    if (!reward) return s.sound.no();
    s.sound.good();
    s.hud.notice(`Đủ trang ${PAGES[page].name.toLowerCase()}: +${reward} đồng`, 'tien');
    s.changed();
    s.hud.book(s.state);
  }

  /** The big button. */
  private act(): void {
    const { s, target } = this;
    if (s.hud.busy) return s.hud.advance();
    s.route = null;
    if (this.gathering.angler.busy) return this.gathering.angler.lift();
    if (!s.playing || this.working || s.picking > 0 || !target) return;
    switch (target.kind) {
      case 'angle': return this.gathering.cast(target.index);
      case 'trap': return this.gathering.tendTrap(target.index);
      case 'find': return this.gathering.pickUp(target.index);
      case 'plot': return this.startWork(target.index);
      case 'seller': return this.visits.buyTicket();
      case 'boat': return s.state.boat ? this.rower.board() : this.visits.mendBoat();
      case 'ashore': return this.rower.leave(target.to);
      case 'float': return this.visits.floatingMarket();
      case 'wild': return this.gathering.pickWild(target.index);
      case 'spot':
        if (target.id === 'home') this.rower.home();
        return this.visits.visit(target.id);
      case 'neighbour': return this.visits.neighbour(target.id);
      case 'nest': return this.homestead.nest();
      case 'buffalo': return this.homestead.buffalo();
      case 'kitchen': s.sound.tap(); return this.homestead.kitchen();
      case 'market':
        s.sound.tap();
        return marketOpen(s.state.hour) ? this.visits.market() : s.hud.notice(MARKET.closed);
    }
  }

  /** Holding the big button, or E, goes on with the next job on the same plot: hoe, sow, water. */
  /** Leaving the garden the player puts the tool away, and takes it out again on coming back. Whatever is chosen on the way stays in the hand. */
  private tidy(delta: number): void {
    const { s } = this;
    const near = PLOTS.some((p, i) => !s.state.shut(i) && Math.hypot(p.x - s.at.x, p.z - s.at.z) < (this.gardening ? 4.5 : 2.2));
    if (near) {
      this.away = 0;
      if (!this.gardening && this.tidied) s.stow(false);
      this.gardening = true;
      this.tidied = false;
    } else if (this.gardening && (this.away += delta) > 1.2) {
      this.gardening = false;
      this.tidied = !s.stowed && s.held !== 'can_cau';
      if (this.tidied) s.stow(true);
    }
  }
  /** Whether the player is among the plots, how long they have been gone, and whether the tool went away by itself. */
  private gardening = true;
  private away = 0;
  private tidied = false;

  private keepOn(delta: number): void {
    const { s, target } = this;
    this.pressed = s.hud.pressed || s.input.working ? this.pressed + delta : 0;
    if (this.pressed < 0.45 || this.working || s.hud.busy || target?.kind !== 'plot') return;
    const { index } = target;
    if (s.state.shut(index) || (!s.state.toTake(index, s.held, s.seed) && s.state.blockedReason(index, s.held))) return;
    this.startWork(index);
  }

  private startWork(index: number): void {
    const { s } = this;
    if (s.state.shut(index)) return this.openLand(index);
    const take = s.state.toTake(index, s.held, s.seed);
    if (take) return s.choose(take);
    s.stow(false);
    const reason = s.state.blockedReason(index, s.held);
    if (reason) {
      s.sound.no();
      return s.hud.notice(blockedText(reason, s.held, s.state.plots[index].pest));
    }
    s.face(PLOTS[index]);
    this.fieldWork.start(s.state, index, s.held);
  }

  /** Takes out what grows on the plot ahead, for good; so it asks once more first. */
  private uproot(): void {
    const { s, target } = this;
    if (!s.playing || this.working || s.hud.busy || target?.kind !== 'plot' || !s.state.canUproot(target.index)) return;
    const { index } = target;
    const name = itemName(s.state.plots[index].crop!).toLowerCase();
    if (s.state.energy < 1) {
      s.sound.no();
      return s.hud.notice(blockedText('tired', s.held, null));
    }
    if (!this.twice(index)) return s.hud.notice(`Chạm lần nữa để cuốc bỏ ${name}`, 'hoe');
    s.face(PLOTS[index]);
    this.fieldWork.chore('till', PLOTS[index], () => {
      s.state.uproot(index);
      s.sound.till();
      s.hud.notice(`Cuốc bỏ ${name} rồi, ô này trống`, 'hoe');
      s.changed();
      return { rice: false };
    });
  }

  /** True on the second tap for the same plot within a few seconds. */
  private twice(index: number): boolean {
    const again = this.sure?.index === index && performance.now() < this.sure.until;
    this.sure = again ? null : { index, until: performance.now() + SURE_FOR };
    if (!again) this.s.sound.tap();
    return again;
  }

  /** The land a first tap has asked for, and how long that tap counts. */
  private sure: { index: number; until: number } | null = null;

  /** Wild, poor or somebody else's: once paid for, the weeds come down all at once. */
  private openLand(index: number): void {
    const { s } = this;
    const price = s.state.priceOf(s.state.shut(index)!);
    if (s.state.money < price) {
      s.sound.no();
      return s.hud.notice(`Còn thiếu ${price - s.state.money} đồng nữa`, 'tien');
    }
    // This much money takes two taps on the same piece of land, so a stray thumb costs nothing.
    if (!this.twice(index)) return s.hud.notice(`Chạm lần nữa để trả ${price} đồng`, 'tien');
    const before = PLOTS.map((_, i) => s.state.shut(i) !== null);
    const was = s.state.openLand(index)!;
    s.sound.harvest();
    s.sound.coin();
    PLOTS.forEach((p, i) => { if (before[i] && !s.state.shut(i)) s.bits.throw('leaf', 12, new Vector3(p.x, floorHeight(p) + 0.5, p.z), new Vector3(0, 1.6, 0), 1.2, floorHeight(p)); });
    s.hud.notice(LAND[was.kind].done, 'hoe');
    s.changed();
  }

  private aim(amount: number): void {
    const { s, rig, stage: { sun } } = this;
    rig.aim(amount, { at: s.at, high: s.people.player.root.position.y, playing: s.playing });
    sun.position.copy(rig.focus).addScaledVector(this.sky.way, 40);
    sun.target.position.copy(rig.focus);
  }

  private resize(): void {
    this.s.fresh = 3;
    this.stage.renderer.setSize(view.width, view.height, false);
    this.rig.resize();
  }

  frame(now: number): void {
    const { s } = this;
    const raw = this.last ? (now - this.last) / 1000 : 0;
    this.last = now;
    // Turned upright or squeezed too small: the game waits behind the sheet.
    if (blocked()) return;
    // Behind a board the clock stands still, so the picture already there is kept: the phone has only the board to draw.
    if (!s.hud.boarded) s.fresh = 3;
    else if (s.fresh-- <= 0) { s.fresh = 0; return; }
    const delta = Math.min(raw, 0.1);
    clock.value += delta;
    water.level = WATER_LEVEL + tideAt(s.state.day, s.state.hour);
    if (s.playing) {
      this.play(delta);
      this.quality.measure(raw);
    }
    this.movePeople(delta);
    this.moveWorld(delta);
    this.listen(delta);
    if (s.playing) this.rig.swing(delta, s.input.move);
    this.aim(1 - Math.exp(-9 * delta));
    this.draw();
  }

  /** The player's part of a frame. */
  private play(delta: number): void {
    const { s, fieldWork, gathering: { angler } } = this;
    const { player } = s.people;
    this.keepOn(delta);
    this.tidy(delta);
    if (fieldWork.busy) fieldWork.update(delta, player, s.facing);
    else if (s.picking > 0) {
      s.picking = Math.max(0, s.picking - delta / 1.05);
      player.work(s.picking ? 'catch' : null, 1 - s.picking);
    }
    if (s.open) {
      // A day takes about eleven minutes.
      s.state.pass(delta * 1.5);
      const { day, hour } = s.state;
      const won = s.state.drawTickets();
      if (won !== null) { s.sound[won ? 'coin' : 'tap'](); s.hud.notice(won ? DRAW.won(won) : DRAW.lost, 've_so'); s.changed(); }
      const spring = springOn(day);
      s.hud.time(hour);
      s.hud.tide(TIDE_NAME[tideName(day, hour)], spring > 0.66 ? 'con rong' : spring < 0.34 ? 'con kém' : 'con vừa');
    }
    if (this.rower.aboard) this.rower.update(delta, this.rig.heading);
    else this.walker.update(delta, this.rig.heading, fieldWork.busy, angler);
    // Nobody is turning the view while the player runs by themselves, so it comes round behind them.
    if (s.route) this.rig.follow(s.facing, delta);
    const lifted = angler.update(delta);
    if (lifted !== null) player.work('angle', lifted);
    if (this.working || s.picking || angler.busy) return;
    this.target = findTarget(s, this.seller, this.villagers, this.rower);
    showTarget(s, this.target);
  }

  private movePeople(delta: number): void {
    const { s, rig, seller } = this;
    seller.update(delta, s.state.day, s.state.hour, s.at);
    if (seller.here && s.playing && this.called !== s.state.day && Math.hypot(seller.at.x - s.at.x, seller.at.z - s.at.z) < 14) {
      this.called = s.state.day;
      s.hud.notice(CO_SAU.call, 've_so');
    }
    s.world.deck(s.people['bac-ba'].root.position);
    this.rower.settle(s.world.river.hull);
    Actor.eye.copy(rig.camera.position);
    for (const [id, person] of Object.entries(s.people)) {
      if (id !== 'player') person.root.visible = rig.sees(person.root.position) && (id !== 'co-sau' || seller.here);
      if (!person.root.visible) continue;
      if (id !== 'player' && person.seat === null && person.root.userData.look !== undefined) person.turnTo(person.root.userData.look, 1 - Math.exp(-5 * delta));
      person.talking = s.hud.speaking === id;
      if (id !== 'co-sau') person.update(delta);
    }
    for (const hat of this.cast.rainHats) hat.visible = touch.raining.value > 0;
    this.villagers.update(delta, s.state.hour, s.at, (actor) => rig.sees(actor.root.position), s.hud.speaking);
    this.crew.update(delta, floatOpen(s.state.hour), (boat, into, place) => s.world.river.deck(boat, into, place), (p) => rig.sees(p), s.people.player.root);
    const trading = marketOpen(s.state.hour);
    for (const actor of this.sellers) {
      actor.root.visible = trading && rig.sees(actor.root.position);
      if (!actor.root.visible) continue;
      actor.watching = s.people.player.root;
      actor.update(delta);
    }
  }

  private moveWorld(delta: number): void {
    const { s, guide, sky } = this;
    s.bits.update(delta);
    s.world.update(delta, s.state.hour, sky.dark, sky.lamps);
    guide.dim = 1 - 0.6 * sky.dark;
    guide.update(delta, s.at, this.guiding && s.open && !this.fieldWork.busy ? placeOfGoal(s) : null);
    this.contacts.update();
    this.animals.update(delta, s.at, sky.dark > 0.6);
    sky.update(delta, this.rig.camera.position, s.playing ? s.state.hour : 8.5, s.at, this.stage.renderer.getPixelRatio());
  }

  /** What can be heard from here. */
  private listen(delta: number): void {
    const { s, sky } = this;
    const { hour, weather } = s.state;
    s.sound.evening = hour > 15.5 && hour < 18.6;
    s.sound.engine(s.world.passing.engine);
    const trade = marketOpen(hour) ? 1 - smoothstep(7, 24, Math.hypot(s.at.x + 50, s.at.z - 18)) : 0;
    s.sound.place(smoothstep(-5, 0, shore(s.at)), s.playing ? trade : 0);
    s.sound.around(weather, sky.dark, underRoof(this.rig.camera.position));
    s.sound.update(delta);
  }

  private draw(): void {
    const { stage: { renderer, scene }, rig: { camera } } = this;
    this.s.world.see(camera, this.rig.focus, this.s.held === 'can' && !this.s.stowed && this.s.playing);
    if (this.quality.extras) this.mirror.render(renderer, scene, camera, shore(this.s.at) < -11);
    // On a phone the shadows are redrawn every fourth frame, never in the same one as the mirror, so no frame takes much longer than the others.
    if (!renderer.shadowMap.autoUpdate) renderer.shadowMap.needsUpdate = this.frames++ % 4 === 2;
    renderer.render(scene, camera);
  }
}

/** How high each of them speaks, in hertz. */
const VOICES: Record<Person | NeighbourId, number> = { 'di-tu': 285, 'co-thao': 340, 'ong-nam': 140, 'ba-bay': 262, 'be-men': 460, 'chu-hau': 176, 'anh-lua': 160, 'thay-sau': 150, ma: 300, ba: 168, ti: 430, 'bac-ba': 150, 'co-sau': 330 };

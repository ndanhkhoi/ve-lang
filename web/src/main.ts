import './style.css';
import {
  type AnimationClip, DirectionalLight, EquirectangularReflectionMapping, FogExp2, HemisphereLight, LinearFilter, LoadingManager, Mesh, PCFShadowMap, RepeatWrapping, type Texture, PerspectiveCamera,
  PMREMGenerator, Scene, SRGBColorSpace, TextureLoader, Vector3, WebGLRenderer,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Actor } from './actor';
import { Angler, type Strike } from './angler';
import { Animals } from './animals';
import { carries, fetchArt } from './art';
import { blocked, enterFullscreen, feelNative, followScreen, guardViewport, scaleInterface, view } from './device';
import { type Person, type Action, cleanName, CROP_IDS, FarmState, forageOn, MOST_TICKETS, type Gender, type GoodId, type Held, isCrop, isTool, isWet, itemName, QUESTS, stillThere } from './farm-state';
import { actionPicture, Hud } from './hud';
import { Contacts } from './contact';
import { Far, GRASS_ENDS } from './far';
import { Guide } from './guide';
import { Input } from './input';
import { captureInstallPrompt, mustInstall, showInstallGate } from './install';
import { ANGLING, balancing, centred, CONTACTS, floorHeight, FORAGE_PLACES, hidden, LOG_BRIDGE, logHeight, onDock, onLane, PLOTS, type Point, SELLERS, shore, smoothstep, type SpotId, SPOTS, STALLS, START, TRAPS, underRoof, wading, walk, water, WATER_LEVEL, whyNot } from './layout';
import { nature, setLook } from './look';
import { clock } from './clock';
import { thinNear } from './materials';
import { appetite, bite, springOn, TIDE_NAME, tideAt, tideName } from './river';
import { ring, touch, walkThrough } from './touch';
import { DECOR, type Friend, marketOpen, PAGES, REPAIR_ENERGY, REPAIRS } from './hamlet';
import { Mirror } from './mirror';
import { Seller, ticketTray } from './seller';
import { Sky } from './sky';
import { Sound } from './sound';
import { Splashes } from './splash';
import { forgeTools, SPOUT, TOOLS } from './tools';
import { ACTION_LABEL, ANGLE, BAC_BA, blockedText, takeLabel, CLOSER_TEXT, dishName, CO_SAU, CURE_LABEL, foodText, FORAGE_LABEL, friendship, goal, intro, MA_GIVES, MARKET, morning, parentLine, questAsk, questThanks, REPAIR_THANKS, SPOT_LABEL, STOPPED, story, SUPPER_TEXT, tiIdle, TRAP_LABEL, WADING } from './words';
import { keepUpdated } from './update';
import { World } from './world';

const SAVE_KEY = 've-lang/save';
const MUTE_KEY = 've-lang/muted';
const GUIDE_KEY = 've-lang/guide';
/** How far this device had to be relieved last time (see `ease`). */
const STEP_KEY = 've-lang/step';
/** '1' once the player asked for light graphics. */
const PLAIN_KEY = 've-lang/plain';
/** What is given up first when a device can't keep up: sharpness, then small things further off, then shadows and mirror. */
const STEPS = [
  { ratio: 1.3, limit: 0.02, extras: true }, { ratio: 1.1, limit: 0.026, extras: true }, { ratio: 1, limit: 0.034, extras: true }, { ratio: 0.85, limit: 0.045, extras: false },
] as const;
const MUSIC_KEY = 've-lang/music';
/** How far the picture was turned down after the device ran out of graphics memory: 0, 1 or 2. */
const EASE_KEY = 've-lang/ease';
/** How long each job takes, and the moment in it (0 to 1) when the work is done. */
const WORK: Record<Action, { seconds: number; hit: number }> = {
  till: { seconds: 1.3, hit: 0.52 }, plant: { seconds: 1.3, hit: 0.55 }, water: { seconds: 1.5, hit: 0.5 }, harvest: { seconds: 1.15, hit: 0.5 },
  feed: { seconds: 1.3, hit: 0.55 }, catch: { seconds: 1.3, hit: 0.5 }, cure: { seconds: 1.5, hit: 0.5 },
};
/** Player, má, ba, Tí, bác Ba: everybody stands in their own way. */
/** How high each of them speaks, in hertz. */
const VOICES: Record<Person, number> = { ma: 300, ba: 168, ti: 430, 'bac-ba': 150, 'co-sau': 330 };
const IDLES = ['standing_idle', 'standing_idle', 'breathing_idle', 'neutral_idle', 'happy_idle', 'bored_idle', 'standing_idle'] as const;
type Target = { kind: 'angle'; index: number } | { kind: 'trap'; index: number } | { kind: 'plot'; index: number } | { kind: 'find'; index: number } | { kind: 'spot'; id: SpotId } | { kind: 'seller' } | { kind: 'market' } | null;

// Private windows can refuse storage; the game still has to run there.
const store = {
  get(key: string): string | null { try { return localStorage.getItem(key); } catch { return null; } },
  set(key: string, value: string): boolean { try { localStorage.setItem(key, value); return true; } catch { return false; } },
};

function loadGame(): FarmState | null {
  const text = store.get(SAVE_KEY);
  if (text === null) return null;
  const state = FarmState.parse(text);
  // Keep a save this version can't read: the next one would overwrite it.
  if (!state) store.set(`${SAVE_KEY}.bad`, text);
  return state;
}

class Game {
  private state = new FarmState('');
  private held: Held = 'hoe';
  private target: Target = null;
  private at: Point = { ...START };
  private facing = Math.PI;
  private busy = false;
  private work: { action: Action; index: number; time: number; done: boolean } | null = null;
  private camera = new PerspectiveCamera(46, 1, 0.1, 160);
  private orbit = { yaw: 0.12, pitch: 0.34, distance: 6.4 };
  private eye = new Vector3();
  private focus = new Vector3(START.x, 1.2, START.z);
  private stride = 0;
  private mirror: Mirror | null;
  private seller: Seller;
  /** The day cô Sáu was last heard. */
  private called = 0;
  private playing = false;
  private saveFailed = false;
  private turns = { ma: 0, ba: 0, ti: 0 };
  private sky: Sky;
  private animals: Animals;
  private angler: Angler;
  private contacts: Contacts;
  private guide: Guide;
  private far: Far | null = null;
  private guiding = store.get(GUIDE_KEY) !== '0';
  /** Seconds spent pushing against something, and until the next remark about it. */
  private stuck = 0;
  /** Seconds the player has stood without doing anything. */
  private still = 0;
  /** How fast the legs move, against the recorded step. */
  private tempo = 1;
  private remark = 0;
  private waded = false;
  private inWater = false;
  private picking = 0;
  /** The time of a frame, averaged, in seconds; how long it has been measured; and the step it led to. */
  private pace = 1 / 60;
  private measured = 0;
  private step = 0;
  /** A device that holds itself to 30 pictures a second gains nothing from giving things up. */
  private capped = false;
  private frames = 0;
  /** Pictures still to be drawn behind an open board, after something in the world has changed. */
  private fresh = 0;
  private last = 0;
  private hud: Hud;
  private splashes: Splashes;
  private input: Input;
  private sound = new Sound(store.get(MUTE_KEY) === '1', store.get(MUSIC_KEY) !== '0');

  constructor(private renderer: WebGLRenderer, private scene: Scene, private sun: DirectionalLight, fill: HemisphereLight, picture: Texture, arrow: Texture, private light: boolean, models: GLTFLoader, private world: World,
    private players: Record<Gender, Actor>, private people: Record<'player' | 'ma' | 'ba' | 'ti' | 'bac-ba' | 'co-sau', Actor>, hud: (on: ConstructorParameters<typeof Hud>[0]) => Hud) {
    this.sky = new Sky(scene, sun, fill, picture, (delay) => this.sound.thunder(delay));
    this.animals = new Animals(scene, models, light, { duck: (pan, volume) => this.sound.duck(pan, volume), cluck: (pan) => this.sound.cluck(pan), bark: () => this.playing && this.sound.bark(), moo: (pan) => this.playing && this.sound.moo(pan) });
    this.angler = new Angler(scene, {
      ready: () => this.hud.prompt(ANGLE.lift, 'can_cau'),
      splash: () => this.sound.plunge(),
      nibble: () => this.sound.nibble(),
      bite: () => { this.sound.bite(); navigator.vibrate?.(60); },
      done: (result) => this.landed(result),
    });
    this.mirror = new Mirror(world.unmirrored, light ? 320 : 1024, light ? 4 : 1);
    this.guide = new Guide(scene, arrow);
    if (light) this.far = new Far(scene);
    const plain = store.get(PLAIN_KEY) === '1';
    // One step better than last time: whatever slowed the device down then may be over.
    this.step = light ? plain ? STEPS.length - 1 : Math.max(0, Math.min(STEPS.length, Number(store.get(STEP_KEY) ?? 0)) - 1) : 0;
    if (this.step) this.settle();
    this.hud = hud({
      act: () => this.act(),
      choose: (id) => this.choose(id),
      menu: () => this.openMenu(),
      bag: () => this.openBag(),
      eat: (id) => this.eat(id),
      turn: () => this.sound.page(),
      claim: (page) => {
        const reward = this.state.claim(page);
        if (!reward) return this.sound.no();
        this.sound.good();
        this.hud.notice(`Đủ trang ${PAGES[page].name.toLowerCase()}: +${reward} đồng`, 'tien');
        this.changed();
        this.hud.book(this.state);
      },
    });
    this.splashes = new Splashes(scene);
    this.input = new Input(renderer.domElement, {
      act: () => this.act(),
      pick: (i) => {
        const id = this.hud.barItems(this.state, this.held)[i];
        if (id) this.choose(id);
      },
      bag: () => (this.hud.busy ? this.hud.close() : this.openBag()),
      close: () => (this.hud.busy ? this.hud.close() : this.openMenu()),
      look: (dx, dy) => {
        this.orbit.yaw -= dx * 0.0055;
        this.orbit.pitch = Math.min(Math.max(this.orbit.pitch + dy * 0.004, 0.08), 1.15);
      },
      zoom: (amount) => { this.orbit.distance = Math.min(Math.max(this.orbit.distance * (1 + amount * 0.001), 3.2), 11); },
      stick: (at) => this.hud.stick(at),
    });
    for (const id of ['ma', 'ba', 'ti', 'bac-ba'] as const) {
      const { root } = people[id];
      root.position.set(SPOTS[id].x, floorHeight(SPOTS[id]), SPOTS[id].z);
      root.rotation.y = { ma: 0.12, ba: 0.1, ti: 0.5, 'bac-ba': 0 }[id];
      scene.add(root);
    }
    // Ba má rest on the porch: she on the plank bed, he in the hammock.
    this.seller = new Seller(people['co-sau']);
    scene.add(people['co-sau'].root);
    people.ma.seat = 0.45;
    people.ba.seat = 0.4;
    this.contacts = new Contacts(scene, CONTACTS, people);
    this.become('nu');
    document.addEventListener('visibilitychange', () => { this.last = 0; this.sound.sleep(document.hidden); this.input.release(); });
    followScreen(() => this.resize());
    this.world.refresh(this.state);
    this.aim(1);
  }

  /** Puts the chosen lead on the stage. */
  private become(gender: Gender): void {
    const { people } = this;
    people.player.take(null);
    people.player.root.removeFromParent();
    people.player = this.players[gender];
    this.hold(this.held);
    this.scene.add(people.player.root);
    for (const id of ['ma', 'ba', 'ti', 'bac-ba', 'co-sau'] as const) people[id].watching = people.player.root;
    people['co-sau'].restless = false;
  }

  private sellers: Actor[] = [];
  /** People at the market, who arrive after everything else has loaded. */
  addSeller(actor: Actor, { x, z, turn, y }: (typeof SELLERS)[number]): void {
    actor.root.position.set(x, floorHeight({ x, z }) + (y ?? 0), z);
    actor.root.rotation.y = turn;
    this.scene.add(actor.root);
    this.sellers.push(actor);
  }

  /** True while leaving would cut something off. */
  get working(): boolean { return this.work !== null || this.busy; }

  /** Lets go of every key and finger, for when something covers the game. */
  pause(): void { this.input.release(); }

  async start(): Promise<void> {
    const saved = loadGame();
    if (saved) this.world.refresh(saved);
    // The title shows the hour the player left at.
    if (saved) this.state.minute = saved.minute;
    this.sky.set((saved ?? this.state).weather);
    // The first touch of the page already brings the garden to life, before the game begins.
    for (const first of ['pointerdown', 'keydown'] as const) addEventListener(first, () => this.sound.start(), { once: true });
    this.hud.onLetters = (who) => this.sound.say(VOICES[who]);
    const choice = await this.hud.title(saved, cleanName);
    void enterFullscreen();
    this.sound.start();
    if ('resume' in choice) {
      this.state = saved!;
      this.become(this.state.gender);
      this.begin();
      return;
    }
    this.state = new FarmState(choice.name);
    this.state.gender = choice.gender;
    this.become(choice.gender);
    await this.hud.story(intro(choice.name, choice.gender), () => this.begin(), 4.5);
    this.people.ma.once('waving', 1.6);
    this.talkToParent('ma');
  }

  private begin(): void {
    this.playing = this.input.enabled = true;
    this.hud.show();
    this.changed();
  }

  /** Redraws and saves after anything happened on the farm. */
  private changed(): void {
    this.fresh = 3;
    this.world.refresh(this.state);
    this.hud.refresh(this.state, this.held);
    this.sky.set(this.state.weather);
    touch.raining.value = isWet(this.state.weather) ? 1 : 0;
    if (!store.set(SAVE_KEY, JSON.stringify(this.state)) && !this.saveFailed) {
      this.saveFailed = true;
      this.hud.notice('Trình duyệt này không cho lưu, tắt trang là mất vườn');
    }
  }

  /** Takes something up; a tool is then seen in the hand. */
  private choose(id: Held): void {
    this.hold(id);
    this.sound.tap();
    this.hud.refresh(this.state, id);
  }

  private hold(id: Held): void {
    this.held = id;
    this.people.player.take(isTool(id) ? id : null);
  }

  private openBag(): void {
    if (!this.playing || this.hud.busy || this.busy || this.work) return;
    this.input.release();
    this.sound.tap();
    this.hud.bag(this.state);
  }

  private openMenu(): void {
    if (!this.playing || this.hud.busy || this.busy || this.work) return;
    this.sound.tap();
    this.input.release();
    this.hud.menu(this.state, [
      { name: 'Nhạc nền', note: 'Nhạc chơi lúc làm vườn', on: () => this.sound.music, flip: () => {
        this.sound.setMusic(!this.sound.music);
        store.set(MUSIC_KEY, this.sound.music ? '1' : '0');
      } },
      { name: 'Âm thanh', note: 'Tiếng chim, tiếng nước, cả nhạc', on: () => !this.sound.muted, flip: () => {
        this.sound.setMuted(!this.sound.muted);
        store.set(MUTE_KEY, this.sound.muted ? '1' : '0');
      } },
      { name: 'Đồ hoạ nhẹ', note: 'Cho máy yếu: chạy mượt, đỡ nóng máy', on: () => store.get(PLAIN_KEY) === '1', flip: () => {
        const plain = store.get(PLAIN_KEY) !== '1';
        store.set(PLAIN_KEY, plain ? '1' : '0');
        this.step = plain ? STEPS.length - 1 : 0;
        this.settle();
      } },
      { name: 'Mũi tên chỉ đường', note: 'Dẫn tới chỗ cần làm', on: () => this.guiding, flip: () => {
        this.guiding = !this.guiding;
        store.set(GUIDE_KEY, this.guiding ? '1' : '0');
      } },
    ], () => {
      // The farm is saved after everything that happens; only the hour has moved on since.
      this.changed();
      location.reload();
    });
  }

  private eat(id: GoodId): void {
    if (!this.state.eat(id)) return this.sound.no();
    this.sound.eat();
    this.hud.notice(foodText(id), id);
    this.changed();
    this.hud.bag(this.state);
  }

  private act(): void {
    if (this.hud.busy) return this.hud.advance();
    if (this.angler.busy) return this.angler.lift();
    if (!this.playing || this.busy || this.work || this.picking > 0 || !this.target) return;
    if (this.target.kind === 'angle') return this.cast(this.target.index);
    if (this.target.kind === 'trap') return this.tendTrap(this.target.index);
    if (this.target.kind === 'plot') this.startWork(this.target.index);
    else if (this.target.kind === 'find') this.pickUp(this.target.index);
    else if (this.target.kind === 'seller') this.buyTicket();
    else if (this.target.kind === 'market') { this.sound.tap(); if (marketOpen(this.state.hour)) this.market(); else this.hud.notice(MARKET.closed); }
    else this.visit(this.target.id);
  }

  private startWork(index: number): void {
    const { state, held } = this;
    const take = state.toTake(index, held);
    if (take) return this.choose(take);
    const reason = state.blockedReason(index, held);
    if (reason) {
      this.sound.no();
      this.hud.notice(blockedText(reason, held, state.plots[index].pest));
      return;
    }
    const action = state.nextAction(index, held)!;
    this.facing = Math.atan2(PLOTS[index].x - this.at.x, PLOTS[index].z - this.at.z);
    if (action === 'water') this.sound.water();
    if (action === 'cure') this.sound.cure();
    this.work = { action, index, time: 0, done: false };
  }

  private cast(index: number): void {
    if (!this.state.cast()) { this.sound.no(); return this.hud.notice(ANGLE.tired); }
    const { face } = ANGLING[index];
    this.choose('can_cau');
    this.facing = face;
    // Hungry fish come soon, lazy ones keep a person waiting.
    const hungry = appetite(this.state.day, this.state.hour);
    this.angler.start(this.at, face, 1.6 + (Math.random() * 7) / (0.35 + hungry));
    this.sound.cast();
    this.hud.prompt(ANGLE.lift, 'can_cau', false);
    this.changed();
  }

  private landed(result: Strike): void {
    this.people.player.work(null);
    if (result !== 'caught') { this.sound.no(); return this.hud.notice(ANGLE[result]); }
    const fish = bite(this.state.day, this.state.hour, Math.random());
    this.state.land(fish);
    this.sound.splash();
    this.sound.good();
    this.people.player.once('cheering', 1.6);
    this.hud.notice(`+1 ${itemName(fish).toLowerCase()}`, fish);
    this.changed();
  }

  private tendTrap(index: number): void {
    const place = TRAPS[index];
    this.facing = Math.atan2(place.x - this.at.x, place.z - this.at.z);
    const trap = this.state.traps[index];
    if (!trap) {
      const kind = this.state.goods.luoi ? 'luoi' : 'cau_cam';
      if (!this.state.setTrap(index, kind)) return this.sound.no();
      this.picking = 1;
      this.sound.plunge();
      ring(place.x, place.z, 1);
      this.hud.notice(TRAP_LABEL.set, kind);
      return this.changed();
    }
    const caught = this.state.liftTrap(index);
    if (!caught) { this.sound.no(); return this.hud.notice(TRAP_LABEL.wait); }
    this.picking = 1;
    this.sound.splash();
    ring(place.x, place.z, 1.8);
    if (!caught.length) this.hud.notice(TRAP_LABEL.empty, trap.kind);
    else {
      this.sound.good();
      const kinds = [...new Set(caught)];
      this.hud.notice(kinds.map((id) => `+${caught.filter((c) => c === id).length} ${itemName(id).toLowerCase()}`).join(', '), kinds[0]);
    }
    this.changed();
  }

  private pickUp(index: number): void {
    const place = FORAGE_PLACES[index];
    this.facing = Math.atan2(place.x - this.at.x, place.z - this.at.z);
    this.picking = 1;
    this.sound.catch();
    window.setTimeout(() => {
      const found = this.state.forage(index);
      if (!found) return;
      this.hud.notice(`+1 ${itemName(found).toLowerCase()}`, found);
      this.changed();
    }, 420);
  }

  private updateWork(delta: number): void {
    const work = this.work!;
    const { seconds, hit } = WORK[work.action];
    work.time += delta;
    const t = Math.min(work.time / seconds, 1);
    this.people.player.work(work.action, t);
    const plot = PLOTS[work.index];
    const ground = floorHeight(plot) + 0.08;
    if (work.action === 'water' && t > 0.28 && t < 0.8) {
      const ahead = new Vector3(Math.sin(this.facing), 0, Math.cos(this.facing));
      this.splashes.throw('water', 6, TOOLS.water!.localToWorld(SPOUT.clone()), ahead.multiplyScalar(0.9).setY(-0.3), 0.28, ground);
    }
    if ((work.action === 'plant' || work.action === 'feed') && t > 0.2 && t < 0.82) {
      // Grains slip through the fingers all along the sweep of the hand.
      const hand = this.people.player.root.getObjectByName('mixamorigRightHand')!.getWorldPosition(new Vector3());
      this.splashes.throw('seed', 2, hand, new Vector3(Math.sin(this.facing) * 0.7, -0.2, Math.cos(this.facing) * 0.7), 0.35, ground);
    }
    if (work.action === 'cure' && t > 0.25 && t < 0.8) {
      const ahead = new Vector3(Math.sin(this.facing), 0, Math.cos(this.facing));
      const from = this.people.player.root.position.clone().addScaledVector(ahead, 0.5).setY(ground + 0.9);
      this.splashes.throw('water', 2, from, ahead.multiplyScalar(0.9).setY(-0.9), 0.5, ground);
    }
    if (!work.done && t >= hit) {
      work.done = true;
      const gained = this.state.work(work.index, this.held) ?? {};
      const at = new Vector3(plot.x, ground + 0.06, plot.z);
      if (work.action === 'till') this.splashes.throw('soil', 34, at, new Vector3(0, 1.9, 0), 1.1, ground - 0.05);
      if (work.action === 'plant' || work.action === 'feed') this.splashes.throw('seed', 24, at.setY(ground + 0.35), new Vector3(0, 0.2, 0), 0.9, ground);
      if (work.action === 'harvest') this.splashes.throw('lua' in gained ? 'chaff' : 'soil', 24, at.setY(ground + 0.3), new Vector3(0, 1.2, 0), 0.9, ground);
      if (work.action !== 'water' && work.action !== 'cure') this.sound[work.action]();
      if (work.action === 'catch') this.hud.notice('+1 ốc bươu vàng', 'oc');
      for (const id of CROP_IDS) if (gained[id]) this.hud.notice(`+${gained[id]} ${itemName(id).toLowerCase()}`, id);
      this.changed();
    }
    if (t < 1) return;
    this.people.player.work(null);
    this.work = null;
  }

  private visit(id: SpotId): void {
    this.input.release();
    if (id === 'home') return void this.sleep();
    const person = this.people[id];
    person.root.userData.look = Math.atan2(this.at.x - SPOTS[id].x, this.at.z - SPOTS[id].z);
    this.facing = person.root.userData.look + Math.PI;
    this.sound.tap();
    const closer = this.state.greet(id);
    if (closer) { this.befriended(id, closer); this.changed(); }
    if (this.state.canDeliver(id)) return this.handOver(id);
    if (id === 'ma' && this.state.canDine) return this.supper();
    // Somebody waiting for something says so once a day before anything else.
    const asks = this.state.request?.from === id;
    if (asks && person.root.userData.asked !== this.state.day) {
      person.root.userData.asked = this.state.day;
      person.once('waving', 1.8);
      return this.hud.talk(id, questAsk(this.state), () => id === 'bac-ba' && this.trade(), friendship(this.state, id));
    }
    if (id === 'bac-ba') return this.trade();
    if (id === 'ti') {
      person.once('thankful', 1.8);
      return this.hud.talk('ti', tiIdle(this.state, this.turns.ti++), undefined, friendship(this.state, 'ti'));
    }
    person.once('head_nod_yes', 1.8);
    this.talkToParent(id);
  }

  /** Mâm cơm chiều: picks a dish, then the whole family sits down to it. */
  private supper(): void {
    const { state } = this;
    if (!state.dishes.length) return this.hud.talk('ma', SUPPER_TEXT.bare, undefined, friendship(state, 'ma'));
    this.hud.supper(state, (id) => {
      this.hud.close();
      const eaten = state.dine(id);
      if (!eaten) return this.sound.no();
      this.busy = true;
      this.sound.eat();
      void this.hud.story([{ picture: `mam-com-${state.gender}`, words: SUPPER_TEXT.eaten(dishName(id), state.suppers) }], () => this.changed(), 4).then(() => {
        this.busy = false;
        this.sound.good();
        this.hud.notice(eaten.treat ? SUPPER_TEXT.treat : SUPPER_TEXT.gain, eaten.treat ? 'ca_phe' : 'suc');
        for (const { who, gift } of eaten.closer) this.befriended(who, gift);
      });
    });
  }

  private buyTicket(): void {
    this.input.release();
    const full = this.state.goods.ve_so >= MOST_TICKETS;
    const bought = this.state.buyTicket();
    if (bought) { this.sound.coin(); this.hud.notice('+1 vé số', 've_so'); this.changed(); } else this.sound.tap();
    this.seller.actor.once(bought ? 'thankful' : 'head_nod_yes', 1.8);
    this.hud.talk('co-sau', bought ? CO_SAU.sold[this.state.day % CO_SAU.sold.length] : full ? CO_SAU.enough : CO_SAU.poor);
  }

  private talkToParent(who: 'ma' | 'ba'): void {
    const line = parentLine(who, this.turns[who]++, this.state);
    if (who === 'ba' || !this.state.takeFromMa()) return this.hud.talk(who, line, undefined, friendship(this.state, who));
    this.changed();
    this.hud.talk(who, line, () => this.hud.notice(MA_GIVES, 'banh_it'), friendship(this.state, who));
  }

  /** Says that a friendship has grown, a moment after everything else has been said. */
  private befriended(who: Friend, [thing, amount]: [GoodId, number]): void {
    // Each step brings a story of their own, told once the talk that led to it is over.
    const lines = story(this.state, who);
    const tell = (k: number): void => { if (lines[k]) this.hud.talk(who, lines[k], () => setTimeout(() => tell(k + 1), 60), friendship(this.state, who)); };
    const begin = (): void => { if (this.hud.busy || this.busy) return void setTimeout(begin, 500); this.input.release(); tell(0); };
    setTimeout(begin, 2700);
    setTimeout(() => { this.sound.good(); this.hud.notice(`♥ ${CLOSER_TEXT[who]}: +${amount} ${itemName(thing).toLowerCase()}, +1 sức mỗi ngày`, thing); }, 2600);
  }

  private handOver(id: Friend): void {
    const first = this.state.quest < QUESTS.length ? this.state.quest : null;
    const { request, closer } = this.state.deliver(id)!;
    const { money, gift } = request;
    this.people[id].once('cheering', 2.4);
    this.sound.coin();
    this.changed();
    this.hud.talk(id, questThanks(this.state, request, first), () => {
      this.hud.notice(`+${money} đồng${gift ? `, +${gift[1]} ${itemName(gift[0]).toLowerCase()}` : ''}`, 'tien');
      if (closer) this.befriended(id, closer);
    }, friendship(this.state, id));
  }

  /** The morning market on the lane. */
  private market(line = MARKET.hello(this.state)): void {
    const { state } = this;
    this.input.release();
    this.hud.market(state, line, {
      sell: (id, amount) => {
        const made = state.sell(id, amount, true);
        if (!made) return this.sound.no();
        this.sound.coin();
        this.changed();
        this.market(MARKET.sold(made));
      },
      decor: (id) => {
        if (!state.buyDecor(id)) return this.sound.no();
        this.sound.good();
        this.hud.notice(`${DECOR[id].name} đã đem về sân nhà: +1 sức mỗi ngày`, id);
        this.changed();
        this.market(line);
      },
      ship: () => {
        const sent = state.ship();
        if (!sent) return this.sound.no();
        this.sound.coin();
        this.sound.good();
        this.changed();
        this.hud.notice(`+${sent.order.money} đồng`, 'tien');
        if (sent.closer) this.befriended('bac-ba', sent.closer);
        this.market(MARKET.shipped);
      },
      repair: () => {
        const id = state.repair();
        if (!id) return this.sound.no();
        this.sound.good();
        this.changed();
        this.hud.close();
        const [who, line] = REPAIR_THANKS[id];
        this.hud.talk(who, line, () => this.hud.notice(`${REPAIRS[id].name}: +${REPAIR_ENERGY} sức mỗi ngày`, 'suc'), friendship(state, who));
      },
    });
  }

  private trade(line = BAC_BA.hello): void {
    const { state } = this;
    if (state.isStuck()) {
      state.seeds.lua += 3;
      this.changed();
      line = BAC_BA.help;
    }
    const bought = (ok: boolean, words = line) => {
      if (!ok) return this.sound.no();
      this.sound.coin();
      this.changed();
      this.trade(words);
    };
    this.hud.shop(state, line, {
      seed: (id) => {
        if (!isCrop(this.held) || !state.seeds[this.held]) this.hold(id);
        bought(state.buySeed(id));
      },
      good: (id) => bought(state.buyGood(id)),
      tool: (id) => bought(state.buyTool(id), BAC_BA.tool),
      sell: (id, amount) => {
        const made = state.sell(id, amount);
        bought(made > 0, BAC_BA.sold(made));
      },
    });
  }

  private async sleep(): Promise<void> {
    this.busy = true;
    await this.hud.story([{ picture: 'dem', words: 'Đêm xuống, cả nhà đi ngủ.' }], () => {
      const night = this.state.sleep();
      this.changed();
      this.at = { x: SPOTS.home.x, z: SPOTS.home.z + 0.4 };
      this.facing = 0;
      return { picture: isWet(this.state.weather) ? 'sang-mua' : 'sang-nang', words: morning(this.state, night) };
    }, 2.4);
    this.sound.morning();
    this.busy = false;
  }

  private findTarget(): void {
    // Look a little ahead, so the plot in front wins over the one underfoot.
    const ahead = { x: this.at.x + Math.sin(this.facing) * 0.65, z: this.at.z + Math.cos(this.facing) * 0.65 };
    const gap = (p: Point) => Math.hypot(p.x - ahead.x, p.z - ahead.z);
    let best = 1.5;
    let found: Target = null;
    for (const id of Object.keys(SPOTS) as SpotId[]) {
      // Anywhere along the landing will do to buy from the boat beside it.
      const away = id === 'bac-ba' && onDock(ahead) ? 0.9 : gap(SPOTS[id]);
      if (away < best) { best = away; found = { kind: 'spot', id }; }
    }
    if (this.seller.here && gap(this.seller.at) < Math.min(best, 1.5)) { best = gap(this.seller.at) - 0.3; found = { kind: 'seller' }; }
    for (const stall of STALLS) if (gap(stall) < 3.1 && !found) found = { kind: 'market' };
    const finds = forageOn(this.state.day);
    FORAGE_PLACES.forEach((place, index) => {
      if (stillThere(finds[index], this.state.hour) && !this.state.foraged.includes(index) && gap(place) < Math.min(best, 1.1)) { best = gap(place); found = { kind: 'find', index }; }
    });
    if (this.state.tools.can_cau) ANGLING.forEach((place, index) => {
      if (gap(place) < Math.min(best, 1.2)) { best = gap(place); found = { kind: 'angle', index }; }
    });
    const gear = this.state.goods.luoi + this.state.goods.cau_cam > 0;
    TRAPS.forEach((place, index) => {
      if ((gear || this.state.traps[index]) && gap(place) < Math.min(best, 1.5)) { best = gap(place); found = { kind: 'trap', index }; }
    });
    best = Math.min(best, 1.05);
    for (const [index, plot] of PLOTS.entries()) {
      if (gap(plot) < best) { best = gap(plot); found = { kind: 'plot', index }; }
    }
    this.target = found;
    this.show(found, finds);
  }

  private show(found: Target, finds: (GoodId | null)[]): void {
    this.world.highlight(found?.kind === 'plot' ? found.index : null);
    if (!found) return this.hud.prompt(null);
    if (found.kind === 'market') this.hud.expect('cho-rau', 'ghe-lon');
    if (found.kind === 'spot' && found.id === 'bac-ba') this.hud.expect('ghe-hang');
    if (found.kind === 'spot' && found.id === 'ma' && this.state.canDine) return this.hud.prompt(SUPPER_TEXT.label, '../portraits/ma');
    if (found.kind === 'spot') return this.hud.prompt(SPOT_LABEL[found.id], found.id === 'bac-ba' ? 'tien' : found.id === 'home' ? '' : `../portraits/${found.id}`);
    if (found.kind === 'market') { const open = marketOpen(this.state.hour); return this.hud.prompt(open ? MARKET.label : MARKET.closed, 'tien', open); }
    if (found.kind === 'seller') return this.hud.prompt(CO_SAU.label, 've_so');
    if (found.kind === 'angle') return this.hud.prompt(ANGLE.cast, 'can_cau');
    if (found.kind === 'trap') {
      const trap = this.state.traps[found.index];
      const kind = trap?.kind ?? (this.state.goods.luoi ? 'luoi' : 'cau_cam');
      return this.hud.prompt(!trap ? TRAP_LABEL[kind] : trap.day === this.state.day ? TRAP_LABEL.wait : TRAP_LABEL.lift, kind, trap?.day !== this.state.day);
    }
    if (found.kind === 'find') return this.hud.prompt(FORAGE_LABEL[finds[found.index]!]!, finds[found.index]!);
    const { pest } = this.state.plots[found.index];
    const take = this.state.toTake(found.index, this.held);
    if (take) return this.hud.prompt(takeLabel(take), isTool(take) ? take : `giong-${take}`);
    const action = this.state.nextAction(found.index, this.held);
    if (!action) return this.hud.prompt('Ướt rồi', '', false);
    this.hud.prompt(pest && (action === 'cure' || action === 'catch') ? CURE_LABEL[pest] : ACTION_LABEL[action], actionPicture(action, this.held, pest));
  }

  /** The place the arrows lead to: the nearest of those where the next job can be done. */
  private goal(): (Point & { high: number }) | null {
    const { at, plots } = goal(this.state);
    if (at === 'market') return { x: STALLS[0].x, z: STALLS[0].z - 2, high: 2.6 };
    if (at) return { ...SPOTS[at], high: 2.15 };
    if (!plots?.length) return null;
    const gap = (i: number) => Math.hypot(PLOTS[i].x - this.at.x, PLOTS[i].z - this.at.z);
    const near = plots.reduce((best, i) => (gap(i) < gap(best) ? i : best));
    return { ...PLOTS[near], high: 1.35 };
  }

  private updatePlayer(delta: number): void {
    const { player } = this.people;
    const { x, y } = this.input.move;
    const size = Math.min(1, Math.hypot(x, y));
    const free = !this.work && !this.picking && !this.busy && !this.hud.busy;
    // Walking off pulls the line in.
    if (this.angler.busy && free && size > 0.4) { this.angler.stop(); player.work(null); }
    if (free && size > 0) {
      const { yaw } = this.orbit;
      const dx = Math.cos(yaw) * x - Math.sin(yaw) * y;
      const dz = -Math.sin(yaw) * x - Math.cos(yaw) * y;
      const wet = wading(this.at);
      const pace = ((this.input.running ? 3.8 : 1.95) * (1 - 0.6 * Math.min(wet / 0.5, 1)) * (this.state.weary ? 0.7 : 1) * (balancing(this.at) ? 0.62 : 1) * (this.world.rustles(this.at) ? 0.55 : 1) * Math.max(size, 0.5) * delta) / Math.hypot(dx, dz);
      const before = this.at;
      this.at = centred(walk(this.at, dx * pace, dz * pace), 1 - Math.exp(-12 * delta));
      this.facing = Math.atan2(dx, dz);
      const moved = Math.hypot(this.at.x - before.x, this.at.z - before.z);
      // Held back by a wall or the end of the land: stand still instead of walking on the spot.
      this.stuck = moved < pace * Math.hypot(dx, dz) * 0.3 ? this.stuck + delta : 0;
      if (wet > 0.05 && this.state.wade(moved)) {
        this.changed();
        if (!this.waded) this.hud.notice(WADING);
        this.waded = true;
      }
      if (this.stuck > 0.12) {
        player.walk('standing_idle');
        const ahead = { x: this.at.x + Math.sin(this.facing) * 0.6, z: this.at.z + Math.cos(this.facing) * 0.6 };
        const why = whyNot(ahead);
        if (why && this.remark <= 0 && this.stuck > 0.35) { this.remark = 6; this.hud.notice(STOPPED[why]); }
      } else {
        // The legs keep to the ground actually covered, so no foot slides.
        const stride = (this.input.running ? 2.4 : 1.26) * (this.state.gender === 'nam' ? 1.06 : 1);
        this.tempo += (Math.min(Math.max(moved / Math.max(delta, 0.001) / stride, 0.5), 1.75) - this.tempo) * (1 - Math.exp(-10 * delta));
        player.walk(this.input.running ? 'slow_run' : 'standard_walk', this.tempo);
      }
      this.stride += moved;
      if (this.stride > (this.input.running ? 1.25 : 0.75)) { this.stride = 0;
        if (wet > 0.05) this.splashes.throw('water', Math.round(5 + pace * 90), new Vector3(this.at.x, water.level, this.at.z), new Vector3(dx, 1.3, dz), 0.7, WATER_LEVEL);
        if (this.world.rustles(this.at)) this.sound.rustle();
        if (wet > 0.05) ring(this.at.x + Math.random() * 0.2 - 0.1, this.at.z + Math.random() * 0.2 - 0.1, 0.5 + Math.min(wet, 0.5));
        const plank = floorHeight(this.at) > 0.08 && !onLane(this.at);
        if (balancing(this.at)) this.sound.creak();
        this.sound.step(wet > 0.05 ? 'water' : plank ? 'wood' : isWet(this.state.weather) ? 'mud' : onLane(this.at) ? 'lane' : 'grass');
      }
      this.still = 0;
    } else {
      // Left alone for a while, people shift their weight, look about and stretch.
      this.still = free ? this.still + delta : 0;
      player.walk(this.still < 3.5 ? 'standing_idle' : Math.floor(this.still / 9) % 3 === 0 ? 'happy_idle' : Math.floor(this.still / 9) % 3 === 1 ? 'bored_idle' : 'breathing_idle');
    }
    // On the log one hand slides along the rail, the other keeps the balance.
    const east = Math.sin(this.facing) > 0;
    const held = this.at.x + (east ? 0.24 : -0.24);
    player.rail = balancing(this.at) ? { at: new Vector3(held, logHeight(held) + 0.97, LOG_BRIDGE.z + 0.33), right: east } : null;
    player.turnTo(this.facing, 1 - Math.exp(-13 * delta));
    this.remark -= delta;
    // Turned earth lies higher than the grass around it.
    const ground = floorHeight(this.at) + this.world.heap(this.at);
    const { position } = player.root;
    // Going in with a splash.
    const depth = wading(this.at);
    if (depth > 0.12 && !this.inWater) {
      this.sound.splash();
      ring(this.at.x, this.at.z, 2);
      this.splashes.throw('water', 26, new Vector3(this.at.x, water.level, this.at.z), new Vector3(0, 2, 0), 1.1, WATER_LEVEL);
    }
    this.inWater = depth > 0.12;
    touch.body.value.set(this.at.x, this.at.z, Math.min(depth * 2.2, 1), touch.body.value.w + ((free && size > 0 && depth > 0.05 ? 1 : 0.25) - touch.body.value.w) * (1 - Math.exp(-3 * delta)));
    player.soak(depth, delta);
    if (player.dripping && Math.random() < delta * 9) this.splashes.throw('water', 1, new Vector3(this.at.x + Math.random() * 0.3 - 0.15, position.y + 0.3 + Math.random() * 0.3, this.at.z + Math.random() * 0.3 - 0.15), new Vector3(), 0.1, position.y);
    walkThrough(this.at.x, this.at.z, delta);
    position.set(this.at.x, position.y + (ground - position.y) * (1 - Math.exp(-16 * delta)), this.at.z);
  }

  /** How far back the camera can go in this direction before a house is in the way. */
  private free(yaw: number, wish: number): number {
    const { pitch } = this.orbit;
    for (let d = 0.8; d < wish; d += 0.25) {
      const p = { x: this.focus.x + Math.sin(yaw) * Math.cos(pitch) * d, z: this.focus.z + Math.cos(yaw) * Math.cos(pitch) * d };
      if (hidden(p, this.focus.y + Math.sin(pitch) * d, this.focus)) return Math.max(d - 0.3, 0.9);
    }
    return wish;
  }

  /** With a wall right behind, the view swings round by itself to the nearest side with room. */
  private swing(delta: number): void {
    const { yaw, distance } = this.orbit;
    const enough = Math.min(distance, 3);
    if (this.free(yaw, distance) >= enough) return;
    const turn = [0.2, -0.2, 0.4, -0.4, 0.6, -0.6, 0.8, -0.8, 1.1, -1.1, 1.4, -1.4, 1.8, -1.8].find((a) => this.free(yaw + a, distance) >= enough);
    if (turn) this.orbit.yaw += Math.sign(turn) * Math.min(Math.abs(turn), 2.2 * delta);
  }

  /** Puts the camera behind the player, closer when the house would be in the way. */
  private aim(amount: number): void {
    const { yaw, pitch, distance } = this.orbit;
    const title = !this.playing;
    const target = title ? new Vector3(1.2, 1.9, 5) : new Vector3(this.at.x, this.people.player.root.position.y + 1.25, this.at.z);
    this.focus.lerp(target, amount);
    const way = title ? new Vector3(-0.2 + 0.03 * Math.sin(clock.value * 0.15), 0.1, 1).normalize()
      : new Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const tall = this.camera.aspect < 0.8 ? 1.2 : 1;
    const reach = title ? 12.5 * tall : this.free(yaw, distance * tall);
    this.eye.copy(this.focus).addScaledVector(way, reach);
    this.eye.y = Math.max(this.eye.y, 0.35);
    if (!title && underRoof(this.eye) && this.eye.y < 5.2) this.eye.y = Math.min(this.eye.y, 2.05);
    this.camera.position.copy(this.eye);
    this.camera.lookAt(this.focus);
    nature.sight.value.set(this.focus.x, this.focus.y, this.focus.z, title ? 0 : 0.95);
    this.sun.position.copy(this.focus).addScaledVector(this.sky.way, 40);
    this.sun.target.position.copy(this.focus);
  }

  /** People cost as much as a house each: those behind the camera or too far off to make out are left out. */
  private worthDrawing(p: Vector3): boolean {
    const { position: eye } = this.camera;
    const [dx, dz] = [p.x - eye.x, p.z - eye.z];
    const far = Math.hypot(dx, dz);
    if (far < 9) return true;
    const [ax, az] = [this.focus.x - eye.x, this.focus.z - eye.z];
    return far < (this.light ? 36 : 60) && (dx * ax + dz * az) / (far * Math.hypot(ax, az) + 1e-6) > 0.35;
  }

  private resize(): void {
    this.fresh = 3;
    this.renderer.setSize(view.width, view.height, false);
    this.camera.aspect = view.width / view.height;
    this.camera.updateProjectionMatrix();
  }

  /** Gives something up when the device can't keep a steady pace, and remembers it for the next time. */
  private ease(delta: number): void {
    // A pause behind another window says nothing about the device.
    if (delta > 0.25 || store.get(PLAIN_KEY) === '1' || this.capped) return;
    this.pace += (delta - this.pace) * 0.03;
    this.measured += delta;
    if (this.measured < 2.5 || this.pace < 1 / 50) return;
    this.measured = 0;
    if (this.step < STEPS.length - 1) {
      this.step++;
      store.set(STEP_KEY, String(this.step));
    } else if (Math.abs(this.pace - 1 / 30) < 0.0012) {
      // Nothing helped and it is exactly half the usual pace: the phone is saving power, not struggling.
      this.capped = true;
      this.step = 1;
      store.set(STEP_KEY, '0');
    } else return;
    this.settle();
  }
  private settle(): void {
    const { ratio, limit, extras } = STEPS[this.step];
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, ratio * (this.light ? 1 : 1.5)));
    if (this.far) this.far.limit = limit;
    this.sun.castShadow = extras;
    Mirror.uniforms.mirrorOn.value = extras ? 1 : 0;
    this.resize();
  }

  frame(now: number): void {
    const raw = this.last ? (now - this.last) / 1000 : 0;
    this.last = now;
    const delta = Math.min(raw, 0.1);
    // Turned upright or squeezed too small: the game waits behind the sheet.
    if (blocked()) return;
    // Behind a board the clock stands still, so the picture already there is kept: the phone has only the board to draw.
    if (!this.hud.boarded) this.fresh = 3;
    else if (this.fresh-- <= 0) { this.fresh = 0; return; }
    clock.value += delta;
    water.level = WATER_LEVEL + tideAt(this.state.day, this.state.hour);
    if (this.playing) {
      if (this.work) this.updateWork(delta);
      else if (this.picking > 0) {
        this.picking = Math.max(0, this.picking - delta / 1.05);
        this.people.player.work(this.picking ? 'catch' : null, 1 - this.picking);
      }
      if (!this.hud.busy && !this.busy) {
        // A day takes about eleven minutes.
        this.state.pass(delta * 1.5);
        this.hud.time(this.state.hour);
        const spring = springOn(this.state.day);
        this.hud.tide(TIDE_NAME[tideName(this.state.day, this.state.hour)], spring > 0.66 ? 'con rong' : spring < 0.34 ? 'con kém' : 'con vừa');
      }
      this.updatePlayer(delta);
      const lifted = this.angler.update(delta);
      if (lifted !== null) this.people.player.work('angle', lifted);
      if (!this.work && !this.picking && !this.busy && !this.angler.busy) this.findTarget();
      this.ease(raw);
    }
    this.seller.update(delta, this.state.day, this.state.hour, this.at);
    if (this.seller.here && this.playing && this.called !== this.state.day && Math.hypot(this.seller.at.x - this.at.x, this.seller.at.z - this.at.z) < 14) {
      this.called = this.state.day;
      this.hud.notice(CO_SAU.call, 've_so');
    }
    this.world.deck(this.people['bac-ba'].root.position);
    for (const [id, person] of Object.entries(this.people)) {
      if (id !== 'player') person.root.visible = this.worthDrawing(person.root.position) && (id !== 'co-sau' || this.seller.here);
      if (!person.root.visible) continue;
      if (id !== 'player' && person.seat === null && person.root.userData.look !== undefined) person.turnTo(person.root.userData.look, 1 - Math.exp(-5 * delta));
      person.talking = this.hud.speaking === id;
      if (id !== 'co-sau') person.update(delta);
    }
    const trading = marketOpen(this.state.hour);
    for (const seller of this.sellers) {
      const { position } = seller.root;
      seller.root.visible = trading && this.worthDrawing(position);
      if (!seller.root.visible) continue;
      seller.watching = this.people.player.root;
      seller.update(delta);
    }
    this.splashes.update(delta);
    this.world.update(delta, this.state.hour, this.sky.dark);
    this.sound.evening = this.state.hour > 15.5 && this.state.hour < 18.6;
    this.sound.engine(this.world.passing.engine);
    const trade = marketOpen(this.state.hour) ? 1 - smoothstep(7, 24, Math.hypot(this.at.x + 50, this.at.z - 18)) : 0;
    this.sound.place(smoothstep(-5, 0, shore(this.at)), this.playing ? trade : 0);
    this.guide.dim = 1 - 0.6 * this.sky.dark;
    this.guide.update(delta, this.at, this.playing && this.guiding && !this.hud.busy && !this.busy && !this.work ? this.goal() : null);
    this.contacts.update();
    this.animals.update(delta, this.at, this.sky.dark > 0.6);
    this.sky.update(delta, this.camera.position, this.playing ? this.state.hour : 8.5);
    this.sound.around(this.state.weather, this.sky.dark, underRoof(this.camera.position));
    this.sound.update(delta);
    if (this.playing) this.swing(delta);
    this.aim(1 - Math.exp(-9 * delta));
    this.far?.update(this.camera);
    if (this.step < STEPS.length - 1) this.mirror?.render(this.renderer, this.scene, this.camera, shore(this.at) < -11);
    // On a phone the shadows are redrawn every fourth frame, never in the same one as the mirror, so no frame takes much longer than the others.
    if (!this.renderer.shadowMap.autoUpdate) this.renderer.shadowMap.needsUpdate = this.frames++ % 4 === 2;
    this.renderer.render(this.scene, this.camera);
  }
}

async function boot(): Promise<void> {
  feelNative();
  if (mustInstall()) return showInstallGate();
  scaleInterface();
  let game: Game | undefined;
  guardViewport(() => game?.pause());
  if (import.meta.env.PROD) keepUpdated(() => game?.working ?? false);
  document.querySelector('#version')!.textContent = `Phiên bản: ${__APP_VERSION__}`;
  let hud: Hud | undefined;
  const fail = (message: string) => {
    document.querySelector<HTMLElement>('#progress')!.hidden = true;
    const box = document.querySelector<HTMLElement>('#failed')!;
    box.hidden = false;
    box.textContent = message;
  };
  const ease = Math.min(2, Number(store.get(EASE_KEY)) || 0);
  const light = matchMedia('(pointer: coarse)').matches || ease > 0 || store.get(PLAIN_KEY) === '1';
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas: document.querySelector<HTMLCanvasElement>('#view')!, antialias: ease === 0, powerPreference: 'high-performance' });
  } catch {
    return fail('Máy này không mở được đồ họa 3D. Bạn thử trình duyệt khác, hoặc bật tăng tốc phần cứng giúp nghen.');
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, light ? [1.3, 1, 0.75][ease] : 2));
  setLook(renderer, light);
  if (light) nature.reach.value = GRASS_ENDS;
  renderer.toneMappingExposure = 0.94;
  renderer.shadowMap.enabled = ease < 2;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = !light;

  const bar = document.querySelector<HTMLElement>('#progress i')!;
  const note = document.querySelector<HTMLElement>('#progress span')!;
  bar.style.transform = 'scaleX(0)';
  const megabytes = (bytes: number) => (bytes / 1048576).toFixed(1).replace('.', ',');
  const heavy = (path: string) => (path.startsWith('models/') || path.startsWith('characters/')) && path !== 'characters/moves.glb';
  await fetchArt((path) => !path.startsWith('sound/') && !(light ? heavy(path) : /-nhe\//.test(path)) && path !== 'ui/banner.webp' && path !== 'ui/nen-doc.webp' && path !== (light ? 'sky/sky.webp' : 'sky/sky-small.webp'), (got, total) => {
    bar.style.transform = `scaleX(${got / total})`;
    note.textContent = `Đang tải ${megabytes(got)}/${megabytes(total)} MB`;
  });
  note.textContent = 'Đang dựng vườn';
  const manager = new LoadingManager();
  const ready = new Promise<void>((done, stop) => {
    manager.onLoad = done;
    manager.onProgress = (_url, loaded, total) => { bar.style.transform = `scaleX(${loaded / total})`; };
    manager.onError = (url) => stop(new Error(`could not load ${url}`));
  });
  // Phones load copies with fewer triangles and smaller pictures (tools/prepare-light.mjs).
  if (light) manager.setURLModifier((url) => url.replace(/^(models|characters)\/(?!moves)/, '$1-nhe/'));
  const models = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);

  const scene = new Scene();
  scene.fog = new FogExp2('#c9d6d6', 0.014);
  const sky = new TextureLoader(manager).load(light ? 'sky/sky-small.webp' : 'sky/sky.webp');
  const arrow = new TextureLoader(manager).load('ui/mui-ten.webp');
  arrow.colorSpace = SRGBColorSpace;
  arrow.anisotropy = 4;
  sky.wrapS = RepeatWrapping;
  sky.colorSpace = SRGBColorSpace;
  sky.generateMipmaps = false;
  sky.minFilter = LinearFilter;
  new HDRLoader(manager).load('sky/sky.hdr', (texture) => {
    texture.mapping = EquirectangularReflectionMapping;
    const maker = new PMREMGenerator(renderer);
    scene.environment = maker.fromEquirectangular(texture).texture;
    texture.dispose();
    maker.dispose();
  });
  scene.environmentIntensity = 1.05;
  const sun = new DirectionalLight();
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(light ? 1024 : 2560);
  Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 80 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 2.5;
  scene.add(sun, sun.target);

  // Light from the ground and the open sky, so faces under a nón lá stay readable.
  const fill = new HemisphereLight('#e9f0ff', '#c9a982', 0.75);
  scene.add(fill);

  try {
    const world = new World(scene, manager, models, light);
    const [hat, moves, ...cast] = await Promise.all(['models/hat', ...['moves', 'player-nu', 'player-nam', 'ma', 'ba', 'ti', 'bac-ba', 'co-sau'].map((name) => `characters/${name}`)].map((file) => models.loadAsync(`${file}.glb`)));
    await Promise.all([ready, forgeTools(models)]);
    const clips = new Map<string, AnimationClip>(moves.animations.map((clip) => [clip.name, clip]));
    const [nu, nam, ma, ba, ti, bacBa, coSau] = cast.map((model, i) => new Actor(model.scene, clips, IDLES[i]));
    nu.learnGrip();
    nam.learnGrip();
    // Nobody works in this sun without a nón lá.
    hat.scene.traverse((node) => {
      if (!(node instanceof Mesh)) return;
      node.castShadow = true;
      // It thins out together with its wearer when the camera comes close.
      thinNear(node.material);
      node.material.defines = { ...node.material.defines, PERSON: '' };
    });
    for (const [lead, height] of [[nu, 1.6], [nam, 1.7]] as const) {
      const worn = hat.scene.clone();
      worn.position.set(0, height - 0.135, 0.02);
      worn.rotation.x = -0.1;
      lead.carry(worn, 'Head');
    }
    coSau.carry(ticketTray(manager), 'Spine1');
    const playing = (game = new Game(renderer, scene, sun, fill, sky, arrow, light, models, world, { nu, nam }, { player: nu, ma, ba, ti, 'bac-ba': bacBa, 'co-sau': coSau }, (on) => (hud = new Hud(on))));
    if (import.meta.env.DEV) Object.assign(window, { game: playing });
    renderer.setAnimationLoop((now) => playing.frame(now));
    renderer.domElement.addEventListener('webglcontextlost', () => {
      renderer.setAnimationLoop(null);
      // A page in the background loses its graphics without being at fault.
      if (document.hidden) return void document.addEventListener('visibilitychange', () => location.reload(), { once: true });
      if (ease === 2) return hud!.failed('Máy này hết bộ nhớ đồ họa. Vườn đã lưu rồi, bạn đóng bớt ứng dụng khác rồi mở lại game nghen.');
      // Come back by itself with a lighter picture; the farm was saved after the last change.
      store.set(EASE_KEY, String(ease + 1));
      location.reload();
    });
    // Sounds follow once the village is up; until one arrives it is only silent.
    void fetchArt((path) => path.startsWith('sound/'));
    for (const seller of SELLERS) if (carries(`characters/${seller.file}.glb`)) void models.loadAsync(`characters/${seller.file}.glb`).then(({ scene: body }) => {
      playing.addSeller(new Actor(body, clips, 'neutral_idle'), seller);
    });
    await playing.start();
  } catch (error) {
    console.error(error);
    fail('Tải game chưa xong. Bạn kiểm tra mạng rồi tải lại trang giúp nghen.');
  }
}

captureInstallPrompt();
void boot();

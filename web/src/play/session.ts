import { parseFarm } from '../rules/save';
import { Vector3 } from 'three';
import { KEY, store } from '../core/storage';
import type { Input } from '../core/input';
import type { Sound } from '../core/sound';
import { touch } from '../gfx/touch';
import type { Splashes } from '../gfx/splash';
import type { Actor } from '../people/actor';
import { FarmState, type Held } from '../rules/farm-state';
import { type CropId, isCrop, isTool } from '../rules/goods';
import { isWet } from '../rules/weather';
import type { Hud } from '../ui/hud';
import { type Point, START } from '../world/layout';
import type { World } from '../world/world';

export type PersonId = 'player' | 'ma' | 'ba' | 'ti' | 'bac-ba' | 'co-sau';
export type People = Record<PersonId, Actor>;

/** One sitting at the game: the farm, where the player stands and what they hold, and everything that answers to them. */
export class Session {
  state = new FarmState('');
  at: Point = { ...START };
  facing = Math.PI;
  held: Held = 'hoe';
  /** The seed held last; sowing goes on with it. */
  seed: CropId | null = null;
  /** The title is gone and the clock runs. */
  playing = false;
  /** A story picture covers the game. */
  busy = false;
  /** From 1 down to 0 while the player crouches to pick something up. */
  picking = 0;
  /** Pictures still to be drawn behind an open board, after something in the world has changed. */
  fresh = 0;
  private saveFailed = false;

  constructor(readonly world: World, readonly people: People, readonly hud: Hud, readonly sound: Sound, readonly bits: Splashes, readonly input: Input, private weather: (now: FarmState) => void) {}

  /** Nothing covers the game and nothing is being told. */
  get open(): boolean { return this.playing && !this.hud.busy && !this.busy; }

  /** Redraws and saves after anything happened on the farm. */
  changed(): void {
    this.fresh = 3;
    this.world.refresh(this.state);
    this.hud.refresh(this.state, this.held);
    this.weather(this.state);
    touch.raining.value = isWet(this.state.weather) ? 1 : 0;
    if (!store.set(KEY.save, JSON.stringify(this.state)) && !this.saveFailed) {
      this.saveFailed = true;
      this.hud.notice('Trình duyệt này không cho lưu, tắt trang là mất vườn');
    }
  }

  /** Takes something up; a tool is then seen in the hand. */
  choose(id: Held): void {
    this.hold(id);
    this.sound.tap();
    this.hud.refresh(this.state, id);
  }

  hold(id: Held): void {
    this.held = id;
    if (isCrop(id)) this.seed = id;
    this.people.player.take(isTool(id) && !this.state.afloat ? id : null);
  }

  face(p: Point): void { this.facing = Math.atan2(p.x - this.at.x, p.z - this.at.z); }
  /** One step ahead of the player, at a height above the ground. */
  ahead(far: number, high: number): Vector3 { return new Vector3(this.at.x + Math.sin(this.facing) * far, high, this.at.z + Math.cos(this.facing) * far); }
}

/** The saved farm, if there is one this version can read. */
export function loadGame(): FarmState | null {
  const text = store.get(KEY.save);
  if (text === null) return null;
  const state = parseFarm(text);
  // Keep a save this version can't read: the next one would overwrite it.
  if (!state) store.set(`${KEY.save}.bad`, text);
  return state;
}

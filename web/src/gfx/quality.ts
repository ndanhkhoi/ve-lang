import type { DirectionalLight, WebGLRenderer } from 'three';
import { view } from '../core/device';
import { KEY, store } from '../core/storage';
import { Mirror } from './mirror';

/** Dots drawn for each point of the screen, and what is given up when a device can't keep up: sharpness first, shadows and mirror last. Nothing is ever left out of the picture. */
const STEPS = [
  { ratio: 2, extras: true }, { ratio: 1.7, extras: true }, { ratio: 1.4, extras: true }, { ratio: 1.2, extras: true }, { ratio: 1.1, extras: false },
] as const;
const LAST = STEPS.length - 1;
/** Apple's phones draw fast enough to begin with the sharpest picture; the others begin in the middle and climb. */
const FIRST = /iPhone|iPad|Macintosh/.test(navigator.userAgent) ? 0 : 2;
/** Seconds: the beginning, when things still arrive, says little; so long everything has to run smoothly before more is asked for. */
const SETTLING = 10;
const SMOOTH = 15;
/** A step down has to make every frame at least this much shorter, or it is taken back and nothing more is given up for a while (seconds). */
const HELPS = 0.93;
const PATIENCE = 90;
/** The sharpest step for a device that has never, once or twice run out of graphics memory. */
const EASED = [0, 2, 3];

/** Keeps the picture as sharp as the device can draw it at a steady pace, and remembers what that was. */
export class Quality {
  /** The time of a frame, averaged, in seconds; how long it has been measured, and how long it has been smooth. */
  private pace = 1 / 60;
  private measured = -SETTLING;
  private smooth = 0;
  private step: number;
  /** The sharpest step that has not proved too much. */
  private best = 0;
  /** The time of a frame before the last step down, until it is known whether that helped. */
  private before: number | null = null;
  /** Seconds in which nothing is given up: the device is slow for some other reason, such as saving power. */
  private patience = 0;

  /** `ease` is how often this device has run out of graphics memory: then it is never asked for as much again. */
  constructor(private renderer: WebGLRenderer, private sun: DirectionalLight, light: boolean, ease: number, private changed: () => void) {
    this.best = EASED[ease];
    const before = store.get(KEY.sharp);
    this.step = this.plain ? LAST : light ? Math.max(this.best, Math.min(2, before === null ? FIRST : Number(before) || 0)) : 0;
    this.settle();
  }

  /** Shadows and the picture in the water. */
  get extras(): boolean { return STEPS[this.step].extras; }

  get plain(): boolean { return store.isOn(KEY.plain); }
  set plain(on: boolean) {
    store.turn(KEY.plain, on);
    this.step = on ? LAST : Math.max(FIRST, this.best);
    this.settle();
  }

  /** Call once a frame with the time since the last one. */
  measure(delta: number): void {
    // A pause behind another window says nothing about the device.
    if (delta > 0.25 || this.plain) return;
    this.pace += (delta - this.pace) * 0.03;
    this.measured += delta;
    this.patience -= delta;
    this.smooth = this.pace < 1 / 55 ? this.smooth + delta : 0;
    if (this.smooth > SMOOTH && this.step > this.best) return this.go(this.step - 1);
    if (this.measured < 2.5) return;
    const { before } = this;
    this.before = null;
    if (before !== null && this.pace > before * HELPS) {
      this.patience = PATIENCE;
      return this.go(this.step - 1);
    }
    // Whatever was too much once is not tried again today.
    if (before !== null) this.best = Math.max(this.best, this.step);
    if (this.pace < 1 / 50 || this.patience > 0 || this.step === LAST) return;
    this.before = this.pace;
    this.go(this.step + 1);
  }

  private go(step: number): void {
    this.step = step;
    this.measured = this.smooth = 0;
    store.set(KEY.sharp, String(step));
    this.settle();
  }

  private settle(): void {
    const { ratio, extras } = STEPS[this.step];
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, ratio));
    this.renderer.setSize(view.width, view.height, false);
    this.sun.castShadow = extras;
    Mirror.uniforms.mirrorOn.value = extras ? 1 : 0;
    this.changed();
  }
}

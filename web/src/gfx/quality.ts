import type { DirectionalLight, WebGLRenderer } from 'three';
import { view } from '../core/device';
import { KEY, store } from '../core/storage';
import { Mirror } from './mirror';

/** Dots drawn for each point of the screen, and what is given up when a device can't keep up: sharpness first, shadows and mirror last. Nothing is ever left out of the picture. */
const STEPS = [
  { ratio: 2, extras: true }, { ratio: 1.7, extras: true }, { ratio: 1.4, extras: true }, { ratio: 1.15, extras: true }, { ratio: 0.95, extras: true }, { ratio: 0.8, extras: false },
] as const;
const LAST = STEPS.length - 1;
/** Apple's phones draw fast enough to begin with the sharpest picture; the others begin in the middle and climb. */
const FIRST = /iPhone|iPad|Macintosh/.test(navigator.userAgent) ? 0 : 2;
/** Seconds: the beginning, when things still arrive, says little; so long everything has to run smoothly before more is asked for. */
const SETTLING = 10;
const SMOOTH = 15;

/** Keeps the picture as sharp as the device can draw it at a steady pace, and remembers what that was. */
export class Quality {
  /** The time of a frame, averaged, in seconds; how long it has been measured, and how long it has been smooth. */
  private pace = 1 / 60;
  private measured = -SETTLING;
  private smooth = 0;
  private step: number;
  /** The sharpest step that has not proved too much. */
  private best = 0;
  /** A device that holds itself to 30 pictures a second gains nothing from giving things up. */
  private capped = false;

  /** `ease` is how often this device has run out of graphics memory: then it is never asked for as much again. */
  constructor(private renderer: WebGLRenderer, private sun: DirectionalLight, light: boolean, ease: number, private changed: () => void) {
    this.best = ease ? 3 : 0;
    const before = store.get(KEY.sharp);
    this.step = this.plain ? LAST : light ? Math.max(this.best, Math.min(LAST, before === null ? FIRST : Number(before) || 0)) : 0;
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
    if (delta > 0.25 || this.plain || this.capped) return;
    this.pace += (delta - this.pace) * 0.03;
    this.measured += delta;
    this.smooth = this.pace < 1 / 55 ? this.smooth + delta : 0;
    if (this.smooth > SMOOTH && this.step > this.best) return this.go(this.step - 1);
    if (this.measured < 2.5 || this.pace < 1 / 50) return;
    if (this.step < LAST) {
      // Whatever was too much once is not tried again today.
      this.best = Math.max(this.best, Math.min(this.step + 1, LAST - 1));
      this.go(this.step + 1);
    } else if (Math.abs(this.pace - 1 / 30) < 0.0012) {
      // Nothing helped and it is exactly half the usual pace: the phone is saving power, not struggling.
      this.capped = true;
      this.go(FIRST);
    }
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

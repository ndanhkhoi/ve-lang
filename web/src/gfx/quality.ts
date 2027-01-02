import type { DirectionalLight, WebGLRenderer } from 'three';
import { view } from '../core/device';
import { KEY, store } from '../core/storage';
import { Mirror } from './mirror';

/** What is given up when a device can't keep up: sharpness first, shadows and mirror last. Nothing is ever left out of the picture. */
const STEPS = [
  { ratio: 1.3, extras: true }, { ratio: 1.1, extras: true }, { ratio: 0.95, extras: true }, { ratio: 0.8, extras: false },
] as const;
const LAST = STEPS.length - 1;
const DESKTOP = 1.5;

/** Keeps the picture as sharp as the device can draw it at a steady pace, and remembers what that was. */
export class Quality {
  /** The time of a frame, averaged, in seconds; and how long it has been measured. */
  private pace = 1 / 60;
  private measured = 0;
  private step: number;
  /** A device that holds itself to 30 pictures a second gains nothing from giving things up. */
  private capped = false;

  constructor(private renderer: WebGLRenderer, private sun: DirectionalLight, private light: boolean, private changed: () => void) {
    // One step better than last time: whatever slowed the device down then may be over.
    this.step = !light ? 0 : this.plain ? LAST : Math.max(0, Math.min(LAST + 1, Number(store.get(KEY.step) ?? 0)) - 1);
    if (this.step) this.settle();
  }

  /** Shadows and the picture in the water. */
  get extras(): boolean { return STEPS[this.step].extras; }

  get plain(): boolean { return store.isOn(KEY.plain); }
  set plain(on: boolean) {
    store.turn(KEY.plain, on);
    this.step = on ? LAST : 0;
    this.settle();
  }

  /** Call once a frame with the time since the last one. */
  measure(delta: number): void {
    // A pause behind another window says nothing about the device.
    if (delta > 0.25 || this.plain || this.capped) return;
    this.pace += (delta - this.pace) * 0.03;
    this.measured += delta;
    if (this.measured < 2.5 || this.pace < 1 / 50) return;
    this.measured = 0;
    if (this.step < LAST) {
      this.step++;
      store.set(KEY.step, String(this.step));
    } else if (Math.abs(this.pace - 1 / 30) < 0.0012) {
      // Nothing helped and it is exactly half the usual pace: the phone is saving power, not struggling.
      this.capped = true;
      this.step = 1;
      store.set(KEY.step, '0');
    } else return;
    this.settle();
  }

  private settle(): void {
    const { ratio, extras } = STEPS[this.step];
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, ratio * (this.light ? 1 : DESKTOP)));
    this.renderer.setSize(view.width, view.height, false);
    this.sun.castShadow = extras;
    Mirror.uniforms.mirrorOn.value = extras ? 1 : 0;
    this.changed();
  }
}

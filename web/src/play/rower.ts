import type { Vector3 } from 'three';
import { clock } from '../core/clock';
import { ring, touch } from '../gfx/touch';
import { floatOpen } from '../rules/river';
import { type Point, water } from '../world/layout';
import { anchored, type Snag, touching } from '../world/hulls';
import { BERTH, canFloat, landingFrom } from '../world/waterways';
import { SNAGGED } from '../ui/words';
import type { Session } from './session';

/** Seconds from one stroke of the paddle to the next, and how hard it pushes. */
const STROKE = 1.15;
const PUSH = { calm: 2.5, hard: 3.7 };
/** The rower sits this far behind the middle of the boat. */
const STERN = 0.78;

/** Chèo xuồng: the boat under the player, its weight in the water, and the way aboard and ashore. */
export class Rower {
  aboard = false;
  readonly boat = { ...BERTH };
  private speed = 0;
  private stroke = 0;
  /** Seconds spent paddling against something, and until the next word about it. */
  private held = 0;
  private quiet = 0;

  constructor(private s: Session) {}

  board(): void {
    const { s } = this;
    this.aboard = s.state.afloat = true;
    this.speed = 0;
    s.people.player.seat = 0.26;
    s.people.player.take(null);
    s.sound.plunge();
    ring(this.boat.x, this.boat.z, 1.4);
    s.hud.refresh(s.state, s.held);
  }

  /** Steps out onto the bank; the boat stays where it is. */
  leave(to: Point): void {
    const { s } = this;
    this.aboard = s.state.afloat = false;
    s.people.player.seat = null;
    s.people.player.work(null);
    s.carry();
    s.face(to);
    s.at = { ...to };
    s.sound.step('grass');
    s.hud.refresh(s.state, s.held);
  }

  /** Overnight somebody brings it back to the landing. */
  home(): void { Object.assign(this.boat, BERTH); }

  get landing(): Point | null { return this.speed < 1.3 ? landingFrom(this.boat) : null; }

  update(delta: number, yaw: number): void {
    const { s, boat } = this;
    const { x, y } = s.input.move;
    const size = s.open ? Math.min(1, Math.hypot(x, y)) : 0;
    const { player } = s.people;
    if (size > 0.1) {
      const wish = Math.atan2(Math.cos(yaw) * x - Math.sin(yaw) * y, -Math.sin(yaw) * x - Math.cos(yaw) * y);
      const off = Math.atan2(Math.sin(wish - boat.turn), Math.cos(wish - boat.turn));
      // A boat turns slowly, and gathers way only once it points where it should.
      boat.turn += Math.sign(off) * Math.min(Math.abs(off), delta * 1.25);
      const aim = (s.input.running ? PUSH.hard : PUSH.calm) * (s.state.helps('ong-nam') ? 1.25 : 1) * size * Math.max(0.15, Math.cos(off)) * (s.state.weary ? 0.6 : 1);
      this.speed += (aim - this.speed) * (1 - Math.exp(-0.9 * delta));
      const before = this.stroke;
      this.stroke = (this.stroke + (delta / STROKE) * (s.input.running ? 1.35 : 1)) % 1;
      if (this.stroke < before) {
        s.sound.step('water');
        // The blade leaves a whirl where it went in, on the right.
        ring(boat.x - Math.cos(boat.turn) * 0.75, boat.z + Math.sin(boat.turn) * 0.75, 0.55);
      }
    } else {
      this.speed *= Math.exp(-0.55 * delta);
      this.stroke = this.stroke > 0.02 && this.stroke < 0.98 ? Math.min(1, this.stroke + delta / STROKE) % 1 : 0;
    }
    this.glide(delta);
    this.bump(delta, size > 0.3);
    // The pose is kept away from its two ends, where it fades out.
    player.work('row', 0.25 + 0.45 * this.stroke);
    s.at = { x: boat.x - Math.sin(boat.turn) * STERN, z: boat.z - Math.cos(boat.turn) * STERN };
    s.facing = boat.turn;
    player.turnTo(boat.turn, 1);
    player.soak(0, delta);
  }

  /** Moves the hull on, sliding along whatever it touches. */
  private glide(delta: number): void {
    const { boat } = this;
    const far = this.speed * delta;
    // Traders may come in around a boat already lying there: they must not hold it fast.
    const trading = floatOpen(this.s.state.hour) && canFloat(boat);
    const way = [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2].find((a) => canFloat({ x: boat.x + Math.sin(boat.turn + a) * (far + 0.02), z: boat.z + Math.cos(boat.turn + a) * (far + 0.02) }, trading));
    if (way === undefined) { this.speed *= Math.exp(-6 * delta); return; }
    boat.x += Math.sin(boat.turn + way) * far * Math.cos(way);
    boat.z += Math.cos(boat.turn + way) * far * Math.cos(way);
    if (way) this.speed *= Math.exp(-2.5 * Math.abs(way) * delta);
  }

  /** Keeps the whole length of the boat out of banks, trunks and other boats, and says what is in the way. */
  private bump(delta: number, paddling: boolean): void {
    const { boat, s } = this;
    const { hull } = s.world.passing;
    const touch_ = touching(boat, [...anchored(floatOpen(s.state.hour)), ...(hull ? [hull] : [])]);
    this.quiet -= delta;
    if (!touch_) { this.held = Math.max(0, this.held - delta); return; }
    const give = 1 - Math.exp(-9 * delta);
    boat.x += touch_.dx * give;
    boat.z += touch_.dz * give;
    boat.turn += touch_.turn * give;
    this.speed *= Math.exp(-2.2 * delta);
    this.held += paddling ? delta : 0;
    if (this.held < 0.5 || this.quiet > 0) return;
    this.quiet = 5;
    this.held = 0;
    this.warn(touch_.snag);
  }

  private warn(snag: Snag): void {
    if (snag !== 'edge') this.s.sound.tap();
    this.s.hud.notice(SNAGGED[snag]);
  }

  /** Puts the hull, and whoever sits in it, on the moving water. `hull` is the boat in the world. */
  settle(hull: { position: Vector3; rotation: { set(x: number, y: number, z: number): unknown } }): void {
    const { boat, s } = this;
    const t = clock.value;
    const roll = 0.025 * Math.sin(t * 1.25) + (this.aboard ? 0.035 * Math.sin(this.stroke * Math.PI * 2) * Math.min(1, this.speed) : 0);
    s.world.passing.avoid = boat;
    hull.position.set(boat.x, water.level - 0.2 + 0.014 * Math.sin(t * 1.5), boat.z);
    touch.boat.value.set(boat.x, boat.z, boat.turn, this.aboard ? this.speed : 0);
    hull.rotation.set(roll, boat.turn - Math.PI / 2, 0.012 * Math.sin(t * 0.9) + 0.02 * Math.min(this.speed, 2));
    if (this.aboard) s.people.player.root.position.set(s.at.x, hull.position.y + 0.18, s.at.z);
  }
}

import { Vector3 } from 'three';
import { ring, touch, walkThrough } from '../gfx/touch';
import { isWet } from '../rules/weather';
import { STOPPED, WADING } from '../ui/words';
import { balancing, centred, floorHeight, LOG_BRIDGE, logHeight, onLane, wading, walk, water, WATER_LEVEL, whyNot } from '../world/layout';
import { Angler } from './angler';
import { findWay } from './guide';
import { Session } from './session';

/** Takes the player over the land: pace, steps, water, and why there is no way on. */
export class Walker {
  /** Ground covered since the last footstep. */
  private stride = 0;
  /** Seconds spent pushing against something, and until the next remark about it. */
  private stuck = 0;
  private remark = 0;
  /** Seconds the player has stood without doing anything. */
  private still = 0;
  /** How fast the legs move, against the recorded step. */
  private tempo = 1;
  private waded = false;
  private inWater = false;

  constructor(private s: Session) {}

  /** The stick, as it would have to be held to follow the way picked on the map; null without one. */
  private ownWay(yaw: number, delta: number): { x: number; y: number } | null {
    const { route, at } = this.s;
    if (!route) return null;
    while (route.way.length && Math.hypot(route.way[0].x - at.x, route.way[0].z - at.z) < 0.3) route.way.shift();
    // Something in the way that was not there before: look for another way, and give up when there is none.
    if (this.stuck > 0.6) {
      this.blocked += 1;
      this.stuck = 0;
      route.way = this.blocked > 3 ? [] : findWay(at, route.to, false).slice(1);
    }
    const next = route.way[0];
    if (!next) { this.s.route = null; this.blocked = 0; if (Math.hypot(route.to.x - at.x, route.to.z - at.z) < 1) this.s.face(route.look); return null; }
    const [dx, dz] = [next.x - at.x, next.z - at.z];
    // The last step is no longer than what is left.
    const size = route.way.length === 1 ? Math.min(1, Math.hypot(dx, dz) / (3.8 * delta)) : 1;
    const far = Math.hypot(dx, dz) / size;
    return { x: (Math.cos(yaw) * dx - Math.sin(yaw) * dz) / far, y: (-Math.sin(yaw) * dx - Math.cos(yaw) * dz) / far };
  }
  /** How often the way from the map has been looked for again. */
  private blocked = 0;

  update(delta: number, yaw: number, working: boolean, angler: Angler): void {
    const { player } = this.s.people;
    const free = !working && !this.s.picking && !this.s.busy && !this.s.hud.busy;
    const byHand = Math.hypot(this.s.input.move.x, this.s.input.move.y) > 0.1;
    // Whoever takes the stick is in charge again.
    if (byHand || working) this.s.route = null;
    const { x, y } = (free && this.ownWay(yaw, delta)) || this.s.input.move;
    const running = this.s.input.running || this.s.route !== null;
    const size = Math.min(1, Math.hypot(x, y));
    // Walking off pulls the line in.
    if (angler.busy && free && size > 0.4) { angler.stop(); player.work(null); }
    if (free && size > 0) {
      const dx = Math.cos(yaw) * x - Math.sin(yaw) * y;
      const dz = -Math.sin(yaw) * x - Math.cos(yaw) * y;
      const wet = wading(this.s.at);
      const pace = ((running ? 3.8 : 1.95) * (1 - 0.6 * Math.min(wet / 0.5, 1)) * (this.s.state.weary ? 0.7 : 1) * (balancing(this.s.at) ? 0.62 : 1) * (this.s.world.rustles(this.s.at) ? 0.55 : 1) * Math.max(size, 0.5) * delta) / Math.hypot(dx, dz);
      const before = this.s.at;
      this.s.at = centred(walk(this.s.at, dx * pace, dz * pace), 1 - Math.exp(-12 * delta));
      this.s.facing = Math.atan2(dx, dz);
      const moved = Math.hypot(this.s.at.x - before.x, this.s.at.z - before.z);
      // Held back by a wall or the end of the land: stand still instead of walking on the spot.
      this.stuck = moved < pace * Math.hypot(dx, dz) * 0.3 ? this.stuck + delta : 0;
      if (wet > 0.05 && this.s.state.wade(moved)) {
        this.s.changed();
        if (!this.waded) this.s.hud.notice(WADING);
        this.waded = true;
      }
      if (this.stuck > 0.12) {
        player.walk('standing_idle');
        const ahead = { x: this.s.at.x + Math.sin(this.s.facing) * 0.6, z: this.s.at.z + Math.cos(this.s.facing) * 0.6 };
        const why = whyNot(ahead);
        if (why && this.remark <= 0 && this.stuck > 0.35) { this.remark = 6; this.s.hud.notice(STOPPED[why]); }
      } else {
        // The legs keep to the ground actually covered, so no foot slides.
        const stride = (running ? 2.4 : 1.26) * (this.s.state.gender === 'nam' ? 1.06 : 1);
        this.tempo += (Math.min(Math.max(moved / Math.max(delta, 0.001) / stride, 0.5), 1.75) - this.tempo) * (1 - Math.exp(-10 * delta));
        player.walk(running ? 'slow_run' : 'standard_walk', this.tempo);
      }
      this.stride += moved;
      if (this.stride > (running ? 1.25 : 0.75)) { this.stride = 0;
        if (wet > 0.05) this.s.bits.throw('water', Math.round(5 + pace * 90), new Vector3(this.s.at.x, water.level, this.s.at.z), new Vector3(dx, 1.3, dz), 0.7, WATER_LEVEL);
        if (this.s.world.rustles(this.s.at)) this.s.sound.rustle();
        if (wet > 0.05) ring(this.s.at.x + Math.random() * 0.2 - 0.1, this.s.at.z + Math.random() * 0.2 - 0.1, 0.5 + Math.min(wet, 0.5));
        const plank = floorHeight(this.s.at) > 0.08 && !onLane(this.s.at);
        if (balancing(this.s.at)) this.s.sound.creak();
        this.s.sound.step(wet > 0.05 ? 'water' : plank ? 'wood' : isWet(this.s.state.weather) ? 'mud' : onLane(this.s.at) ? 'lane' : 'grass');
      }
      this.still = 0;
    } else {
      // Left alone for a while, people shift their weight, look about and stretch.
      this.still = free ? this.still + delta : 0;
      player.walk(this.still < 3.5 ? 'standing_idle' : Math.floor(this.still / 9) % 3 === 0 ? 'happy_idle' : Math.floor(this.still / 9) % 3 === 1 ? 'bored_idle' : 'breathing_idle');
    }
    // On the log one hand slides along the rail, the other keeps the balance.
    const east = Math.sin(this.s.facing) > 0;
    const held = this.s.at.x + (east ? 0.24 : -0.24);
    player.rail = balancing(this.s.at) ? { at: new Vector3(held, logHeight(held) + 0.97, LOG_BRIDGE.z + 0.33), right: east } : null;
    player.handsFull = wading(this.s.at) > 0.12 || balancing(this.s.at) || this.s.hud.busy;
    player.turnTo(this.s.facing, 1 - Math.exp(-13 * delta));
    this.remark -= delta;
    // Turned earth lies higher than the grass around it.
    const ground = floorHeight(this.s.at) + this.s.world.heap(this.s.at);
    const { position } = player.root;
    // Going in with a splash.
    const depth = wading(this.s.at);
    if (depth > 0.12 && !this.inWater) {
      this.s.sound.splash();
      ring(this.s.at.x, this.s.at.z, 2);
      this.s.bits.throw('water', 26, new Vector3(this.s.at.x, water.level, this.s.at.z), new Vector3(0, 2, 0), 1.1, WATER_LEVEL);
    }
    this.inWater = depth > 0.12;
    touch.body.value.set(this.s.at.x, this.s.at.z, Math.min(depth * 2.2, 1), touch.body.value.w + ((free && size > 0 && depth > 0.05 ? 1 : 0.25) - touch.body.value.w) * (1 - Math.exp(-3 * delta)));
    player.soak(depth, delta);
    if (player.dripping && Math.random() < delta * 9) this.s.bits.throw('water', 1, new Vector3(this.s.at.x + Math.random() * 0.3 - 0.15, position.y + 0.3 + Math.random() * 0.3, this.s.at.z + Math.random() * 0.3 - 0.15), new Vector3(), 0.1, position.y);
    walkThrough(this.s.at.x, this.s.at.z, delta);
    position.set(this.s.at.x, position.y + (ground - position.y) * (1 - Math.exp(-16 * delta)), this.s.at.z);
  }
}

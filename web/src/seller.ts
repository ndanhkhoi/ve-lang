import { Actor } from './actor';
import { floorHeight, type Point } from './layout';
import { ticketsSoldOn } from './river';

/** Her round: along the lane, through the yard, down to the market and back. */
const ROUND: Point[] = [{ x: 27, z: 17.7 }, { x: 8, z: 17.6 }, { x: -1.5, z: 16.9 }, { x: -2.2, z: 12.2 }, { x: -1.5, z: 16.9 }, { x: -16, z: 17.8 }, { x: -30, z: 17.7 }, { x: -44, z: 18.6 }, { x: -55, z: 17.9 }];
const [FROM, TO] = [7, 17.5];

/** Cô Sáu, who sells lottery tickets on foot. She is only here on some days and stops for anybody near. */
export class Seller {
  private leg = 1;
  private way = 1;
  private rest = 0;
  /** True while the player can talk to her. */
  here = false;

  constructor(readonly actor: Actor) {
    actor.root.visible = false;
    actor.root.position.set(ROUND[0].x, 0, ROUND[0].z);
  }

  get at(): Point { return { x: this.actor.root.position.x, z: this.actor.root.position.z }; }

  update(delta: number, day: number, hour: number, player: Point): void {
    this.here = ticketsSoldOn(day) && hour > FROM && hour < TO;
    const { actor } = this;
    actor.root.visible = this.here;
    if (!this.here) return;
    const { position } = actor.root;
    const near = Math.hypot(player.x - position.x, player.z - position.z);
    if (near < 2.6) {
      actor.walk('standing_idle');
      actor.turnTo(Math.atan2(player.x - position.x, player.z - position.z), 1 - Math.exp(-6 * delta));
    } else if (this.rest > 0) {
      this.rest -= delta;
      actor.walk('standing_idle');
    } else {
      const goal = ROUND[this.leg];
      const [dx, dz] = [goal.x - position.x, goal.z - position.z];
      const far = Math.hypot(dx, dz);
      if (far < 0.3) {
        if (this.leg === 0 || this.leg === ROUND.length - 1) this.way = this.leg ? -1 : 1;
        this.leg += this.way;
        this.rest = 2 + Math.random() * 5;
        return;
      }
      actor.walk('standard_walk', 0.95);
      actor.turnTo(Math.atan2(dx, dz), 1 - Math.exp(-5 * delta));
      position.x += (dx / far) * Math.min(far, delta * 1.05);
      position.z += (dz / far) * Math.min(far, delta * 1.05);
    }
    position.y = floorHeight(position);
    actor.update(delta);
  }
}

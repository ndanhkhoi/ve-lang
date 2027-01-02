import { type Scene } from 'three';
import { ring } from '../gfx/touch';
import { itemName } from '../rules/farm-state';
import { appetite, bite } from '../rules/river';
import { ANGLE, TRAP_LABEL } from '../ui/words';
import { ANGLING, FORAGE_PLACES, TRAPS } from '../world/layout';
import { Angler, type Strike } from './angler';
import { Session } from './session';

/** What the water and the wild places give: the rod, traps left overnight, and things picked up on the way. */
export class Gathering {
  readonly angler: Angler;

  constructor(private s: Session, scene: Scene) {
    this.angler = new Angler(scene, {
      ready: () => s.hud.prompt(ANGLE.lift, 'can_cau'),
      splash: () => s.sound.plunge(),
      nibble: () => s.sound.nibble(),
      bite: () => { s.sound.bite(); navigator.vibrate?.(60); },
      done: (result) => this.landed(result),
    });
  }

  cast(index: number): void {
    if (!this.s.state.cast()) { this.s.sound.no(); return this.s.hud.notice(ANGLE.tired); }
    const { face } = ANGLING[index];
    this.s.choose('can_cau');
    this.s.facing = face;
    // Hungry fish come soon, lazy ones keep a person waiting.
    const hungry = appetite(this.s.state.day, this.s.state.hour);
    this.angler.start(this.s.at, face, 1.6 + (Math.random() * 7) / (0.35 + hungry));
    this.s.sound.cast();
    this.s.hud.prompt(ANGLE.lift, 'can_cau', false);
    this.s.changed();
  }

  private landed(result: Strike): void {
    this.s.people.player.work(null);
    if (result !== 'caught') { this.s.sound.no(); return this.s.hud.notice(ANGLE[result]); }
    const fish = bite(this.s.state.day, this.s.state.hour, Math.random());
    this.s.state.land(fish);
    this.s.sound.splash();
    this.s.sound.good();
    this.s.people.player.once('cheering', 1.6);
    this.s.hud.notice(`+1 ${itemName(fish).toLowerCase()}`, fish);
    this.s.changed();
  }

  tendTrap(index: number): void {
    const place = TRAPS[index];
    this.s.facing = Math.atan2(place.x - this.s.at.x, place.z - this.s.at.z);
    const trap = this.s.state.traps[index];
    if (!trap) {
      const kind = this.s.state.goods.luoi ? 'luoi' : 'cau_cam';
      if (!this.s.state.setTrap(index, kind)) return this.s.sound.no();
      this.s.picking = 1;
      this.s.sound.plunge();
      ring(place.x, place.z, 1);
      this.s.hud.notice(TRAP_LABEL.set, kind);
      return this.s.changed();
    }
    const caught = this.s.state.liftTrap(index);
    if (!caught) { this.s.sound.no(); return this.s.hud.notice(TRAP_LABEL.wait); }
    this.s.picking = 1;
    this.s.sound.splash();
    ring(place.x, place.z, 1.8);
    if (!caught.length) this.s.hud.notice(TRAP_LABEL.empty, trap.kind);
    else {
      this.s.sound.good();
      const kinds = [...new Set(caught)];
      this.s.hud.notice(kinds.map((id) => `+${caught.filter((c) => c === id).length} ${itemName(id).toLowerCase()}`).join(', '), kinds[0]);
    }
    this.s.changed();
  }

  /** From the boat: a comb from the tree or a pod from the lotus bed. */
  pickWild(index: number): void {
    const { s } = this;
    const found = s.state.pickWild(index);
    if (!found) return;
    s.sound[found === 'mat_ong' ? 'good' : 'catch']();
    s.hud.notice(`+1 ${itemName(found).toLowerCase()}`, found);
    s.changed();
  }

  pickUp(index: number): void {
    const place = FORAGE_PLACES[index];
    this.s.facing = Math.atan2(place.x - this.s.at.x, place.z - this.s.at.z);
    this.s.picking = 1;
    this.s.sound.catch();
    window.setTimeout(() => {
      const found = this.s.state.forage(index);
      if (!found) return;
      this.s.hud.notice(`+1 ${itemName(found).toLowerCase()}`, found);
      this.s.changed();
    }, 420);
  }
}

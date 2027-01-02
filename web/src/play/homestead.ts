import { BUFFALO_CARE, RECIPES, type RecipeId } from '../rules/homestead';
import { itemName } from '../rules/farm-state';
import { HOME } from '../ui/words';
import { BUFFALO, NEST } from '../world/layout';
import type { FieldWork } from './field-work';
import type { Session } from './session';

/** Work around the house: the hens and their nest, the neighbour's buffalo, and the crocks in the kitchen. */
export class Homestead {
  constructor(private s: Session, private work: FieldWork) {}

  /** Takes the eggs when there are any, and otherwise throws the hens something to eat. */
  nest(): void {
    const { s } = this;
    s.face(NEST);
    const eggs = s.state.takeEggs();
    if (eggs) {
      s.picking = 1;
      s.sound.catch();
      s.hud.notice(`+${eggs} ${itemName('trung').toLowerCase()}`, 'trung');
      return s.changed();
    }
    const food = s.state.henFood;
    if (!food || s.state.hensFed === s.state.day) { s.sound.no(); return s.hud.notice(food ? HOME.hensFull : HOME.noFood); }
    this.work.chore('sow', NEST, () => {
      s.state.feedHens();
      s.sound.cluck(0);
      s.hud.notice(HOME.hensFed, food);
      s.changed();
      return { rice: false };
    });
  }

  buffalo(): void {
    const { s } = this;
    if (s.state.buffaloFed === s.state.day) return s.hud.notice(HOME.buffaloFull);
    if (s.state.energy < BUFFALO_CARE.energy) { s.sound.no(); return s.hud.notice(HOME.tired); }
    s.face(BUFFALO);
    this.work.chore('reap', { x: s.at.x + Math.sin(s.facing) * 0.6, z: s.at.z + Math.cos(s.facing) * 0.6 }, () => {
      s.state.tendBuffalo();
      s.sound.harvest();
      s.sound.moo(0.2);
      s.hud.notice(HOME.buffaloFed, 'phan');
      s.changed();
      return { rice: false };
    });
  }

  kitchen(line: string = HOME.kitchen): void {
    const { s } = this;
    s.input.release();
    s.hud.kitchen(s.state, line, {
      cook: (id: RecipeId) => {
        if (!s.state.cook(id)) return s.sound.no();
        s.sound.plunge();
        s.changed();
        this.kitchen(HOME.cooking(id, RECIPES[id].nights));
      },
      crock: () => {
        if (!s.state.buyCrock()) return s.sound.no();
        s.sound.coin();
        s.changed();
        this.kitchen(HOME.bought);
      },
      open: (index: number) => {
        const made = s.state.openCrock(index);
        if (!made) return s.sound.no();
        s.sound.good();
        s.hud.notice(`+1 ${itemName(made).toLowerCase()}`, made);
        s.changed();
        this.kitchen(HOME.opened);
      },
    });
  }
}

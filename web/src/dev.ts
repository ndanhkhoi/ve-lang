import type { Game } from './play/game';
import type { Stage } from './play/stage';

/** While developing, `game` in the console reaches into every part of the running game by the plain name of the thing. */
export function expose(game: Game, stage: Stage): void {
  const parts: object[] = [game, game.s, game.rig, game.visits, game.gathering, stage];
  const owner = (key: PropertyKey) => parts.find((part) => key in part) ?? game;
  const all = new Proxy(game, {
    get: (_, key) => { const from = owner(key); const value = Reflect.get(from, key, from); return typeof value === 'function' ? value.bind(from) : value; },
    set: (_, key, value) => Reflect.set(owner(key), key, value, owner(key)),
    has: (_, key) => parts.some((part) => key in part),
  });
  Object.assign(window, { game: all });
}

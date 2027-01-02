import type { Seller } from '../people/seller';
import type { Villagers } from '../people/villagers';
import { isTool } from '../rules/goods';
import { marketOpen } from '../rules/hamlet';
import type { NeighbourId } from '../rules/neighbours';
import { BOAT_PRICE, floatOpen, wildOn } from '../rules/river';
import { forageOn, stillThere } from '../rules/wild';
import { actionPicture } from '../ui/hud';
import { presentLabel } from '../ui/neighbour-words';
import { ACTION_LABEL, ANGLE, BOAT, CO_SAU, CURE_LABEL, FLOAT, FORAGE_LABEL, goal, HOME, LAND, MARKET, SPOT_LABEL, SUPPER_TEXT, takeLabel, TRAP_LABEL, WILD_LABEL } from '../ui/words';
import { ANGLING, BUFFALO, COOKING, FORAGE_PLACES, NEST, PLOTS, type Point, type SpotId, SPOTS, STALLS, TRAPS } from '../world/layout';
import { BERTH, FLOAT_BOATS, WILD_PLACES } from '../world/waterways';
import { Rower } from './rower';
import { Session } from './session';

/** What the player could do right here, what the big button says about it, and where the arrows lead. */
export type Target = { kind: 'angle'; index: number } | { kind: 'trap'; index: number } | { kind: 'plot'; index: number } | { kind: 'find'; index: number } | { kind: 'spot'; id: SpotId } | { kind: 'seller' } | { kind: 'market' }
  | { kind: 'boat' } | { kind: 'ashore'; to: Point } | { kind: 'float' } | { kind: 'wild'; index: number }
  | { kind: 'nest' } | { kind: 'buffalo' } | { kind: 'kitchen' }
  | { kind: 'neighbour'; id: NeighbourId } | null;

/** What can be done from the boat: trade, gather, or step ashore. */
export function findFromBoat(s: Session, rower: Rower): Target {
  const gap = (p: Point) => Math.hypot(p.x - rower.boat.x, p.z - rower.boat.z);
  const wild = wildOn(s.state.day);
  const index = WILD_PLACES.findIndex((p, i) => wild[i] && !s.state.gathered.includes(i) && gap(p) < 2.6);
  if (index >= 0) return { kind: 'wild', index };
  if (floatOpen(s.state.hour) && FLOAT_BOATS.some((b) => gap(b) < 7)) return { kind: 'float' };
  const to = rower.landing;
  return to && { kind: 'ashore', to };
}

/** The thing within reach. */
export function findTarget(s: Session, seller: Seller, villagers: Villagers, rower: Rower): Target {
  if (rower.aboard) return findFromBoat(s, rower);
  // Look a little ahead, so the plot in front wins over the one underfoot.
  const ahead = { x: s.at.x + Math.sin(s.facing) * 0.65, z: s.at.z + Math.cos(s.facing) * 0.65 };
  const gap = (p: Point) => Math.hypot(p.x - ahead.x, p.z - ahead.z);
  let best = 1.5;
  let found: Target = null;
  for (const id of Object.keys(SPOTS) as SpotId[]) {
    const away = gap(SPOTS[id]);
    if (away < best) { best = away; found = { kind: 'spot', id }; }
  }
  const berth = gap(rower.boat);
  if (berth < 2) { best = Math.min(best, berth, 0.8); found = { kind: 'boat' }; }
  if (gap(NEST) < Math.min(best, 1)) { best = gap(NEST); found = { kind: 'nest' }; }
  if (gap(COOKING) < Math.min(best, 1)) { best = gap(COOKING); found = { kind: 'kitchen' }; }
  if (gap(BUFFALO) < 2.1 && !found) found = { kind: 'buffalo' };
  // Somebody who happens to walk past does not take the shop's place on the button.
  const passing = Math.min(best, found?.kind === 'spot' && found.id === 'bac-ba' ? 0.6 : 1.5);
  if (seller.here && gap(seller.at) < passing) { best = gap(seller.at) - 0.3; found = { kind: 'seller' }; }
  const neighbour = villagers.near(ahead, Math.min(best, passing));
  if (neighbour) { best = neighbour.gap - 0.3; found = { kind: 'neighbour', id: neighbour.id }; }
  for (const stall of STALLS) if (gap(stall) < 3.1 && !found) found = { kind: 'market' };
  const finds = forageOn(s.state.day);
  FORAGE_PLACES.forEach((place, index) => {
    if (stillThere(finds[index], s.state.hour) && !s.state.foraged.includes(index) && gap(place) < Math.min(best, 1.1)) { best = gap(place); found = { kind: 'find', index }; }
  });
  // With the rod put away, whoever or whatever else is here comes before fishing.
  const rod = s.held === 'can_cau' && !s.stowed;
  if (s.state.tools.can_cau && (rod || !found)) ANGLING.forEach((place, index) => {
    if (gap(place) < Math.min(best, 1.2)) { best = gap(place); found = { kind: 'angle', index }; }
  });
  const gear = s.state.goods.luoi + s.state.goods.cau_cam > 0;
  TRAPS.forEach((place, index) => {
    if ((gear || s.state.traps[index]) && gap(place) < Math.min(best, 1.5)) { best = gap(place); found = { kind: 'trap', index }; }
  });
  best = Math.min(best, 1.05);
  for (const [index, plot] of PLOTS.entries()) {
    if (gap(plot) < best) { best = gap(plot); found = { kind: 'plot', index }; }
  }
  return found;
}

/** Puts what can be done with it on the big button. */
export function showTarget(s: Session, found: Target): void {
  s.hud.offerUproot(found?.kind === 'plot' && s.held === 'hoe' && !s.stowed && s.state.canUproot(found.index));
  s.world.highlight(found?.kind === 'plot' ? found.index : null);
  if (!found) return s.hud.prompt(null);
  if (found.kind === 'market') s.hud.expect('cho-rau', 'ghe-lon');
  if (found.kind === 'spot' && found.id === 'bac-ba') s.hud.expect('ghe-hang');
  if (found.kind === 'spot' && found.id === 'ma' && s.state.canDine) return s.hud.prompt(SUPPER_TEXT.label, '../portraits/ma');
  if (found.kind === 'spot') return s.hud.prompt(SPOT_LABEL[found.id], found.id === 'bac-ba' ? 'tien' : found.id === 'home' ? '' : `../portraits/${found.id}`);
  if (found.kind === 'boat') return s.state.boat ? s.hud.prompt(BOAT.board, 'xuong') : s.hud.prompt(BOAT.mend, 'xuong', s.state.money >= BOAT_PRICE);
  if (found.kind === 'neighbour') {
    // First a word; then there may be something to give.
    const want = s.state.chatted.includes(found.id) ? s.state.presentFor(found.id) : null;
    return want ? s.hud.prompt(presentLabel(want), want) : s.hud.prompt('Nói chuyện', `../portraits/${found.id}`);
  }
  if (found.kind === 'nest') { const { eggs, hensFed, day, henFood } = s.state; return s.hud.prompt(eggs ? HOME.eggs : HOME.feed, eggs || !henFood ? 'trung' : henFood, eggs > 0 || (hensFed !== day && !!henFood)); }
  if (found.kind === 'buffalo') return s.hud.prompt(HOME.grass, 'sickle', s.state.buffaloFed !== s.state.day);
  if (found.kind === 'kitchen') return s.hud.prompt(s.state.crocks.some((c) => c && !s.state.nightsLeft(c)) ? HOME.ready : HOME.cook, 'mam_ca_linh');
  if (found.kind === 'ashore') return s.hud.prompt(BOAT.ashore, '');
  if (found.kind === 'float') { s.hud.expect('cho-noi'); return s.hud.prompt(FLOAT.label, 'tien'); }
  if (found.kind === 'wild') { const id = wildOn(s.state.day)[found.index]!; return s.hud.prompt(WILD_LABEL[id], id); }
  if (found.kind === 'market') { const open = marketOpen(s.state.hour); return s.hud.prompt(open ? MARKET.label : MARKET.closed, 'tien', open); }
  if (found.kind === 'seller') return s.hud.prompt(CO_SAU.label, 've_so');
  if (found.kind === 'angle') return s.hud.prompt(ANGLE.cast, 'can_cau');
  if (found.kind === 'trap') {
    const trap = s.state.traps[found.index];
    const kind = trap?.kind ?? (s.state.goods.luoi ? 'luoi' : 'cau_cam');
    return s.hud.prompt(!trap ? TRAP_LABEL[kind] : trap.day === s.state.day ? TRAP_LABEL.wait : TRAP_LABEL.lift, kind, trap?.day !== s.state.day);
  }
  if (found.kind === 'find') return s.hud.prompt(FORAGE_LABEL[forageOn(s.state.day)[found.index]!]!, forageOn(s.state.day)[found.index]!);
  const { pest } = s.state.plots[found.index];
  const shut = s.state.shut(found.index);
  if (shut) { const price = s.state.priceOf(shut); return s.hud.prompt(`${LAND[shut.kind].label}, ${price}\u00a0đồng`, LAND[shut.kind].picture, s.state.money >= price); }
  const take = s.state.toTake(found.index, s.held, s.seed);
  if (take) return s.hud.prompt(takeLabel(take), isTool(take) ? take : `giong-${take}`);
  const action = s.state.nextAction(found.index, s.held);
  if (!action) return s.hud.prompt('Ướt rồi', '', false);
  s.hud.prompt(pest && (action === 'cure' || action === 'catch') ? CURE_LABEL[pest] : ACTION_LABEL[action], actionPicture(action, s.held, pest));
}

/** The place the arrows lead to: the nearest of those where the next job can be done. */
export function placeOfGoal(s: Session): (Point & { high: number }) | null {
  const { at, plots } = goal(s.state);
  if (at === 'market') return { x: STALLS[0].x, z: STALLS[0].z - 2, high: 2.6 };
  if (at === 'nest') return { ...NEST, high: 0.9 };
  if (at === 'kitchen') return { ...COOKING, high: 1.9 };
  if (at === 'boat') return { x: BERTH.x, z: BERTH.z, high: 1.9 };
  if (at) return { ...SPOTS[at], high: 2.15 };
  if (!plots?.length) return null;
  const gap = (i: number) => Math.hypot(PLOTS[i].x - s.at.x, PLOTS[i].z - s.at.z);
  const near = plots.reduce((best, i) => (gap(i) < gap(best) ? i : best));
  return { ...PLOTS[near], high: 1.35 };
}

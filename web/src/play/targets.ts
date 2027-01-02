import { Seller } from '../people/seller';
import { CLEARING, forageOn, isTool, stillThere } from '../rules/farm-state';
import { marketOpen } from '../rules/hamlet';
import { actionPicture } from '../ui/hud';
import { ACTION_LABEL, ANGLE, CO_SAU, CURE_LABEL, FORAGE_LABEL, goal, MARKET, SPOT_LABEL, SUPPER_TEXT, takeLabel, TRAP_LABEL } from '../ui/words';
import { ANGLING, FORAGE_PLACES, onDock, PLOTS, type Point, type SpotId, SPOTS, STALLS, TRAPS } from '../world/layout';
import { Session } from './session';

/** What the player could do right here, what the big button says about it, and where the arrows lead. */
export type Target = { kind: 'angle'; index: number } | { kind: 'trap'; index: number } | { kind: 'plot'; index: number } | { kind: 'find'; index: number } | { kind: 'spot'; id: SpotId } | { kind: 'seller' } | { kind: 'market' } | null;

/** The thing within reach. */
export function findTarget(s: Session, seller: Seller): Target {
  // Look a little ahead, so the plot in front wins over the one underfoot.
  const ahead = { x: s.at.x + Math.sin(s.facing) * 0.65, z: s.at.z + Math.cos(s.facing) * 0.65 };
  const gap = (p: Point) => Math.hypot(p.x - ahead.x, p.z - ahead.z);
  let best = 1.5;
  let found: Target = null;
  for (const id of Object.keys(SPOTS) as SpotId[]) {
    // Anywhere along the landing will do to buy from the boat beside it.
    const away = id === 'bac-ba' && onDock(ahead) ? 0.9 : gap(SPOTS[id]);
    if (away < best) { best = away; found = { kind: 'spot', id }; }
  }
  if (seller.here && gap(seller.at) < Math.min(best, 1.5)) { best = gap(seller.at) - 0.3; found = { kind: 'seller' }; }
  for (const stall of STALLS) if (gap(stall) < 3.1 && !found) found = { kind: 'market' };
  const finds = forageOn(s.state.day);
  FORAGE_PLACES.forEach((place, index) => {
    if (stillThere(finds[index], s.state.hour) && !s.state.foraged.includes(index) && gap(place) < Math.min(best, 1.1)) { best = gap(place); found = { kind: 'find', index }; }
  });
  if (s.state.tools.can_cau) ANGLING.forEach((place, index) => {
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
  s.world.highlight(found?.kind === 'plot' ? found.index : null);
  if (!found) return s.hud.prompt(null);
  if (found.kind === 'market') s.hud.expect('cho-rau', 'ghe-lon');
  if (found.kind === 'spot' && found.id === 'bac-ba') s.hud.expect('ghe-hang');
  if (found.kind === 'spot' && found.id === 'ma' && s.state.canDine) return s.hud.prompt(SUPPER_TEXT.label, '../portraits/ma');
  if (found.kind === 'spot') return s.hud.prompt(SPOT_LABEL[found.id], found.id === 'bac-ba' ? 'tien' : found.id === 'home' ? '' : `../portraits/${found.id}`);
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
  if (s.state.isWild(found.index)) return s.hud.prompt(`Dọn liếp, ${CLEARING} đồng`, 'sickle', s.state.money >= CLEARING);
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
  if (at) return { ...SPOTS[at], high: 2.15 };
  if (!plots?.length) return null;
  const gap = (i: number) => Math.hypot(PLOTS[i].x - s.at.x, PLOTS[i].z - s.at.z);
  const near = plots.reduce((best, i) => (gap(i) < gap(best) ? i : best));
  return { ...PLOTS[near], high: 1.35 };
}

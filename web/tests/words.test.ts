import { describe, expect, it } from 'vitest';
import { FarmState, QUESTS } from '../src/rules/farm-state';
import { bigOrder, CLOSER, FRIENDS, requestOn } from '../src/rules/hamlet';
import { intro, MARKET, questAsk, questThanks, story, tiIdle } from '../src/ui/words';

/** Everything Tí and anh Tư Lắm can say to somebody playing as `gender`. */
function heard(gender: 'nu' | 'nam'): string {
  const state = Object.assign(new FarmState('Út'), { gender, earned: 2000 });
  const lines = [0, 1, 2].map((turn) => tiIdle(state, turn));
  QUESTS.forEach((_, i) => {
    state.quest = i;
    lines.push(questAsk(state), questThanks(state, state.request!, i));
  });
  state.quest = QUESTS.length;
  for (let day = 5; day < 200; day++) {
    const request = requestOn(day, state.earned, true);
    state.day = day;
    if (request.from === 'ti') lines.push(questAsk(state), questThanks(state, request, null));
  }
  for (const { at: points } of CLOSER) for (const who of FRIENDS) lines.push(...story(Object.assign(state, { hearts: { ma: points, ba: points, ti: points, 'bac-ba': points } }), who));
  return lines.join(' ');
}

const painted = Object.keys(import.meta.glob('../public/story/*.webp'));

describe('a man and a woman are spoken to, and painted, as themselves', () => {
  it('Tí says chị to a woman and anh to a man, everywhere', () => {
    expect(heard('nu')).toMatch(/chị Hai/i);
    expect(heard('nam')).toMatch(/anh Hai/i);
    expect(heard('nam')).not.toMatch(/(?<!\p{L})chị(?!\p{L})/iu);
    // Only the word itself changes, never a part of another, such as `chịu`.
    expect(heard('nam')).not.toMatch(/anhu/);
  });
  it('anh Tư Lắm knows who he asks', () => {
    const order = bigOrder(20, 2000, true)!;
    expect(MARKET.order(order, false, 'nam')).toContain('Chú em');
    expect(MARKET.order(order, false, 'nu')).toContain('Cô em');
  });
  it('has both pictures wherever the player is painted', () => {
    for (const gender of ['nu', 'nam'] as const) {
      const pictures = [...intro('Út', gender).map((scene) => scene.picture), `mam-com-${gender}`];
      for (const picture of pictures) expect(painted).toContain(`../public/story/${picture}.webp`);
    }
  });
});

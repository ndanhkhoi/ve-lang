import { Seller } from '../people/seller';
import { MOST_TICKETS, QUESTS } from '../rules/farm-state';
import { type GoodId, isCrop, itemName } from '../rules/goods';
import { isWet } from '../rules/weather';
import { CLOSER, DECOR, type Friend, giftsGiven, REPAIR_ENERGY, REPAIRS } from '../rules/hamlet';
import { BAC_BA, CLOSER_TEXT, CO_SAU, dishName, friendship, MA_GIVES, SPEAKER, MARKET, morning, parentLine, questAsk, questThanks, REPAIR_THANKS, story, SUPPER_TEXT, tiIdle, BOAT, FLOAT } from '../ui/words';
import type { Villagers } from '../people/villagers';
import { NEIGHBOURHOOD, type NeighbourId } from '../rules/neighbours';
import { neighbourHearts, neighbourLine, neighbourStep, neighbourThanks } from '../ui/neighbour-words';
import { type SpotId, SPOTS } from '../world/layout';
import { Session } from './session';

/** Talking, trading, eating and sleeping: everything that happens with other people. */
export class Visits {
  private turns: Record<'ma' | 'ba' | 'ti', number> & Partial<Record<NeighbourId, number>> = { ma: 0, ba: 0, ti: 0 };

  constructor(private s: Session, private seller: () => Seller, private villagers: Villagers) {}

  visit(id: SpotId): void {
    this.s.input.release();
    if (id === 'home') return void this.sleep();
    const person = this.s.people[id];
    person.root.userData.look = Math.atan2(this.s.at.x - SPOTS[id].x, this.s.at.z - SPOTS[id].z);
    this.s.facing = person.root.userData.look + Math.PI;
    this.s.sound.tap();
    const closer = this.s.state.greet(id);
    if (closer) { this.befriended(id, closer); this.s.changed(); }
    if (this.s.state.canDeliver(id)) return this.handOver(id);
    if (id === 'ma' && this.s.state.canDine) return this.supper();
    // Somebody waiting for something says so once a day before anything else.
    const asks = this.s.state.request?.from === id;
    if (asks && person.root.userData.asked !== this.s.state.day) {
      person.root.userData.asked = this.s.state.day;
      person.once('waving', 1.8);
      return this.s.hud.talk(id, questAsk(this.s.state), () => id === 'bac-ba' && this.trade(), friendship(this.s.state, id));
    }
    if (id === 'bac-ba') return this.trade();
    if (id === 'ti') {
      person.once('thankful', 1.8);
      return this.s.hud.talk('ti', tiIdle(this.s.state, this.turns.ti++), undefined, friendship(this.s.state, 'ti'));
    }
    person.once('head_nod_yes', 1.8);
    this.talkToParent(id);
  }

  /** Mâm cơm chiều: picks a dish, then the whole family sits down to it. */
  private supper(): void {
    const { state } = this.s;
    if (!state.dishes.length) return this.s.hud.talk('ma', SUPPER_TEXT.bare, undefined, friendship(state, 'ma'));
    this.s.hud.supper(state, (id) => {
      this.s.hud.close();
      const eaten = state.dine(id);
      if (!eaten) return this.s.sound.no();
      this.s.busy = true;
      this.s.sound.eat();
      void this.s.hud.story([{ picture: `mam-com-${state.gender}`, words: SUPPER_TEXT.eaten(dishName(id), state.suppers) }], () => this.s.changed(), 4).then(() => {
        this.s.busy = false;
        this.s.sound.good();
        this.s.hud.notice(eaten.treat ? SUPPER_TEXT.treat : eaten.loved ? SUPPER_TEXT.loved : SUPPER_TEXT.gain, eaten.treat ? 'ca_phe' : 'suc');
        for (const { who, gift } of eaten.closer) this.befriended(who, gift);
      });
    });
  }

  /** A word with somebody of the hamlet, or a present when they have already talked today. */
  neighbour(id: NeighbourId): void {
    const { s } = this;
    const { state } = s;
    const actor = this.villagers.actor(id)!;
    s.input.release();
    s.sound.tap();
    s.face(actor.root.position);
    const gift = state.chatted.includes(id) ? state.present(id) : null;
    const closer = gift ? gift.closer : state.chat(id);
    actor.once(gift ? 'thankful' : closer ? 'waving' : 'head_nod_yes', 1.8);
    if (gift) s.sound.good();
    s.changed();
    const turn = (this.turns[id] = (this.turns[id] ?? -1) + 1);
    const say = (line: string, then?: () => void) => s.hud.talk(id, line, then, neighbourHearts(state, id));
    say(gift ? neighbourThanks(state, id) : neighbourLine(state, id, turn), () => {
      // Said once the talk no longer covers it.
      if (gift) s.hud.notice(`Đã biếu ${NEIGHBOURHOOD[id].name} 1 ${itemName(gift.want).toLowerCase()}`, gift.want);
      if (!closer) return;
      const { lines, help } = neighbourStep(state, id);
      const tell = (k: number): void => {
        if (lines[k]) return say(lines[k], () => setTimeout(() => tell(k + 1), 60));
        s.sound.good();
        s.hud.notice(help ? `♥ ${NEIGHBOURHOOD[id].name} giúp con: ${help.toLowerCase()}` : `♥ Thân với ${NEIGHBOURHOOD[id].name} hơn rồi`, `../portraits/${id}`);
      };
      setTimeout(() => tell(0), 60);
    });
  }

  buyTicket(): void {
    this.s.input.release();
    const full = this.s.state.goods.ve_so >= MOST_TICKETS;
    const bought = this.s.state.buyTicket();
    if (bought) { this.s.sound.coin(); this.s.hud.notice('+1 vé số', 've_so'); this.s.changed(); } else this.s.sound.tap();
    this.seller().actor.once(bought ? 'thankful' : 'head_nod_yes', 1.8);
    this.s.hud.talk('co-sau', bought ? CO_SAU.sold[this.s.state.day % CO_SAU.sold.length] : full ? CO_SAU.enough : CO_SAU.poor);
  }

  talkToParent(who: 'ma' | 'ba'): void {
    const line = parentLine(who, this.turns[who]++, this.s.state);
    if (who === 'ba' || !this.s.state.takeFromMa()) return this.s.hud.talk(who, line, undefined, friendship(this.s.state, who));
    this.s.changed();
    this.s.hud.talk(who, line, () => this.s.hud.notice(MA_GIVES, 'banh_it'), friendship(this.s.state, who));
  }

  /** Says that a friendship has grown, a moment after everything else has been said. */
  befriended(who: Friend, [thing, amount]: [GoodId, number]): void {
    // Old friends have told all their stories; they simply go on giving.
    if (giftsGiven(this.s.state.hearts[who]) > CLOSER.length) return void setTimeout(() => { this.s.sound.good(); this.s.hud.notice(`♥ ${SPEAKER[who]} cho quà: +${amount} ${itemName(thing).toLowerCase()}`, thing); }, 2600);
    // Each step brings a story of their own, told once the talk that led to it is over.
    const lines = story(this.s.state, who);
    const tell = (k: number): void => { if (lines[k]) this.s.hud.talk(who, lines[k], () => setTimeout(() => tell(k + 1), 60), friendship(this.s.state, who)); };
    const begin = (): void => { if (this.s.hud.busy || this.s.busy) return void setTimeout(begin, 500); this.s.input.release(); tell(0); };
    setTimeout(begin, 2700);
    setTimeout(() => { this.s.sound.good(); this.s.hud.notice(`♥ ${CLOSER_TEXT[who]}: +${amount} ${itemName(thing).toLowerCase()}, +1 sức mỗi ngày`, thing); }, 2600);
  }

  private handOver(id: Friend): void {
    const first = this.s.state.quest < QUESTS.length ? this.s.state.quest : null;
    const { request, closer } = this.s.state.deliver(id)!;
    const { money, gift } = request;
    this.s.people[id].once('cheering', 2.4);
    this.s.sound.coin();
    this.s.changed();
    this.s.hud.talk(id, questThanks(this.s.state, request, first), () => {
      this.s.hud.notice(`+${money} đồng${gift ? `, +${gift[1]} ${itemName(gift[0]).toLowerCase()}` : ''}`, 'tien');
      if (closer) this.befriended(id, closer);
    }, friendship(this.s.state, id));
  }

  /** Ba tells where the boat comes from while it is being mended. */
  mendBoat(): void {
    const { s } = this;
    if (!s.state.mendBoat()) return s.sound.no();
    s.sound.coin();
    s.sound.good();
    s.changed();
    const [first, second] = BOAT.mended(s.state);
    s.hud.talk('ba', first, () => setTimeout(() => s.hud.talk('ba', second, () => s.hud.notice(BOAT.tip, 'xuong')), 60));
  }

  /** Chợ nổi, from boat to boat. */
  floatingMarket(line = FLOAT.hello): void {
    const { s } = this;
    s.input.release();
    s.hud.floatingMarket(s.state, line, {
      sell: (id, amount) => {
        const made = s.state.sell(id, amount, 'float');
        if (!made) return s.sound.no();
        s.sound.coin();
        s.changed();
        this.floatingMarket(FLOAT.sold(made));
      },
      eat: () => {
        if (!s.state.eatNoodles()) { s.sound.no(); return s.hud.notice(FLOAT.full); }
        s.sound.eat();
        s.changed();
        s.hud.notice(FLOAT.noodles, 'suc');
        this.floatingMarket(line);
      },
    });
  }

  /** The morning market on the lane. */
  market(line = MARKET.hello(this.s.state)): void {
    const { state } = this.s;
    this.s.input.release();
    this.s.hud.market(state, line, {
      sell: (id, amount) => {
        const made = state.sell(id, amount, 'lane');
        if (!made) return this.s.sound.no();
        this.s.sound.coin();
        this.s.changed();
        this.market(MARKET.sold(made));
      },
      decor: (id) => {
        if (!state.buyDecor(id)) return this.s.sound.no();
        this.s.sound.good();
        this.s.hud.notice(`${DECOR[id].name} đã đem về sân nhà: +1 sức mỗi ngày`, id);
        this.s.changed();
        this.market(line);
      },
      ship: () => {
        const sent = state.ship();
        if (!sent) return this.s.sound.no();
        this.s.sound.coin();
        this.s.sound.good();
        this.s.changed();
        this.s.hud.notice(`+${sent.order.money} đồng`, 'tien');
        if (sent.closer) this.befriended('bac-ba', sent.closer);
        this.market(MARKET.shipped);
      },
      repair: () => {
        const id = state.repair();
        if (!id) return this.s.sound.no();
        this.s.sound.good();
        this.s.changed();
        this.s.hud.close();
        const [who, line] = REPAIR_THANKS[id];
        this.s.hud.talk(who, line, () => this.s.hud.notice(`${REPAIRS[id].name}: +${REPAIR_ENERGY} sức mỗi ngày`, 'suc'), friendship(state, who));
      },
    });
  }

  private trade(line = BAC_BA.hello): void {
    const { state } = this.s;
    if (state.isStuck()) {
      state.seeds.lua += 3;
      this.s.changed();
      line = BAC_BA.help;
    }
    const bought = (ok: boolean, words = line) => {
      if (!ok) return this.s.sound.no();
      this.s.sound.coin();
      this.s.changed();
      this.trade(words);
    };
    this.s.hud.shop(state, line, {
      seed: (id) => {
        if (!isCrop(this.s.held) || !state.seeds[this.s.held]) this.s.hold(id);
        bought(state.buySeed(id));
      },
      good: (id) => bought(state.buyGood(id)),
      tool: (id) => bought(state.buyTool(id), BAC_BA.tool),
      sell: (id, amount) => {
        const made = state.sell(id, amount);
        bought(made > 0, BAC_BA.sold(made));
      },
    });
  }

  private async sleep(): Promise<void> {
    this.s.busy = true;
    await this.s.hud.story([{ picture: 'dem', words: 'Đêm xuống, cả nhà đi ngủ.' }], () => {
      const night = this.s.state.sleep();
      this.s.changed();
      // Out at the foot of the steps: beside the bed, one tap too many would sleep the new day away.
      this.s.at = { x: SPOTS.home.x, z: SPOTS.home.z + 2.1 };
      this.s.facing = 0;
      return { picture: isWet(this.s.state.weather) ? 'sang-mua' : 'sang-nang', words: morning(this.s.state, night) };
    }, 2.4);
    this.s.sound.morning();
    this.s.busy = false;
  }
}

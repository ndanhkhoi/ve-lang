import {
  type Action, type Blocked, CROP_IDS, CROPS, type FarmState, type Gender, type GoodId, GOODS, type Held, isCrop, isWet, itemName, PESTS, type PestId, type Person, QUESTS, WEATHER, weatherOn,
} from './farm-state';
import type { SpotId } from './layout';
import { TICKET_PRICE } from './river';

/** Everything the game says. Southern Vietnamese, the way people talk in the Mekong Delta. */

export const ACTION_LABEL: Record<Action, string> = {
  till: 'Cuốc đất', plant: 'Gieo', feed: 'Bón phân', water: 'Tưới', harvest: 'Thu hoạch', catch: 'Bắt ốc', cure: 'Trị sâu rầy',
};
export const CURE_LABEL: Record<PestId, string> = { oc: 'Bắt ốc', ray: 'Xịt thuốc rầy', sau: 'Xịt thuốc sâu', chuot: 'Đặt bẫy' };
export const SPOT_LABEL: Record<SpotId, string> = { home: 'Đi ngủ', ma: 'Nói chuyện', ba: 'Nói chuyện', ti: 'Nói chuyện', 'bac-ba': 'Buôn bán' };
export const SPEAKER: Record<Person, string> = { ma: 'Má', ba: 'Ba', ti: 'Tí', 'bac-ba': 'Bác Ba', 'co-sau': 'Cô Sáu' };
/** What cô Sáu says while she sells her tickets. */
export const CO_SAU = {
  call: 'Cô Sáu đang rao vé số ngoài lộ',
  label: `Mua vé số, ${TICKET_PRICE} đồng`,
  sold: ['Cảm ơn con nghen. Chiều xổ, sáng mai dò coi có trúng hông.', 'Tờ này số đẹp lắm đó con. Chúc con hên.', 'Mua một tờ giúp cô là quý rồi.'],
  enough: 'Mua vậy được rồi con, để dành tiền mua giống nữa.',
  poor: 'Chưa có tiền thì thôi, bữa khác mua giúp cô cũng được.',
};
const low = (id: Parameters<typeof itemName>[0]) => itemName(id).toLowerCase();

export function blockedText(reason: Blocked, held: Held, pest: PestId | null): string {
  if (reason === 'pest') return `${PESTS[pest!].name} phá rồi! Ra bác Ba mua ${low(PESTS[pest!].cure!)}`;
  return {
    watered: 'Ướt rồi, chờ tới mai',
    tired: 'Mệt rồi, ăn gì đó hoặc vô nhà ngủ',
    'no-seed': `Hết giống ${low(held)}, ra bác Ba mua thêm`,
    'not-seed': 'Chọn giống để gieo đã',
    'no-feed': `Hết ${low(held)} rồi`,
    fed: 'Cây này bón rồi, chờ tới mai',
  }[reason];
}

export const intro = (name: string, gender: Gender): { picture: string; words: string }[] => [
  { picture: `sai-gon-${gender}`, words: 'Làm ở Sài Gòn riết, người cũng đuối.' },
  { picture: 'ba-ma', words: 'Ba má có tuổi rồi mà ngày nào cũng còn ra vườn.' },
  { picture: `ve-que-${gender}`, words: `Vậy là ${name} gói đồ về quê. Từ nay vườn để con lo, ba má nghỉ ngơi cho khỏe.` },
];

/** The screen between two days: date, weather, and what the night did. */
export function morning(state: FarmState, night: { eaten: string[]; pests: PestId[]; won: number | null }): string {
  const lines = [`Ngày ${state.day}. ${WEATHER[state.weather].name}.`];
  if (isWet(state.weather)) lines.push('Khỏi tưới cây.');
  if (state.weather === 'gat') lines.push('Nóng quá, mau mệt lắm.');
  if (night.eaten.length) lines.push(`Sâu rầy ăn hết ${night.eaten.length} ô rồi!`);
  else if (night.pests.length) lines.push(`${PESTS[night.pests[0]].name} mới tới phá vườn.`);
  if (night.won) lines.push(night.won >= 600 ? `Trời ơi, trúng độc đắc ${night.won} đồng!` : `Vé số trúng ${night.won} đồng!`);
  else if (night.won === 0) lines.push('Vé số trật lất.');
  if (state.traps.some(Boolean)) lines.push('Nhớ ra thăm câu, kéo lưới.');
  return lines.join(' ');
}

const forecast = (state: FarmState) => ({
  nang: 'Mai trời nắng đẹp, nhớ tưới cây.', mua: 'Kiến dọn ổ rồi kìa, mai mưa đó. Khỏi tưới, mà coi chừng ốc.',
  dong: 'Chưn ba nhức quá, mai thế nào cũng dông. Sáng ra lượm dừa rụng nghen.', gat: 'Ráng chiều đỏ au, mai nắng gắt lắm. Làm vừa vừa thôi.',
})[weatherOn(state.day + 1)];

const CHAT: Record<'ma' | 'ba', ((state: FarmState) => string)[]> = {
  ma: [
    (s) => `${s.playerName} đó hả con? Về là má mừng rồi. Má có gói mấy cái bánh, đói thì ăn nghen.`,
    () => 'Bữa giờ má ngủ được một giấc tới sáng. Có con lo vườn, má nhẹ cả người.',
    () => 'Bữa nào quên tưới là bữa đó cây đứng yên hà, đừng quên nghen con.',
    () => 'Trồng bụi sả kế bên đi con. Sâu rầy nó sợ mùi sả lắm.',
  ],
  ba: [
    forecast,
    (s) => `Ba tính ra cuốc mấy liếp mà ${s.playerName} giành làm hết trơn. Thôi ba ngồi uống trà vậy.`,
    forecast,
    () => 'Phân chuồng thì gặt gấp đôi, phân đạm thì mau lớn, phân kali thì cây cứng, sâu rầy chê. Mỗi cây bón một lần thôi.',
    forecast,
    () => 'Thấy ốc bươu thì bắt liền tay. Để ba đêm là nó ăn trụi.',
  ],
};
export const parentLine = (who: 'ma' | 'ba', turn: number, state: FarmState): string => CHAT[who][turn % CHAT[who].length](state);
export const MA_GIVES = 'Má cho một cái bánh ít';

/** The words that go with each request in QUESTS: asking, and getting it. */
const ASKING: [ask: (state: FarmState) => string, thanks: string][] = [
  [(s) => `Chị Hai ${s.playerName} về thiệt hả? Má em tính đổ bánh xèo mà thiếu gạo, chị cho em ba phần lúa nghen!`, 'Lúa thơm quá trời! Má em gửi tiền chị nè.'],
  [() => 'Má thèm canh chua bông điên điển quá. Con thấy ngoài bờ mương có thì hái cho má hai nắm nghen.', 'Bông tươi rói! Chiều nay cả nhà ăn canh chua. Má có gói bánh cho con nè.'],
  [() => 'Chiều chiều ba thèm khoai lùi tro. Con trồng cho ba ba củ khoai lang đi.', 'Khoai bùi dữ bây! Ba ủ được ít phân chuồng, con lấy mà bón.'],
  [() => 'Tụi em đá banh xong khát khô cổ. Chị Hai có dưa hấu hông, cho em xin hai trái!', 'Trời ơi ngọt lịm! Tụi bạn em hùn tiền gửi chị đó.'],
  [() => 'Có mối đặt bác năm phần ớt hiểm mà kiếm chưa ra. Con trồng được thì bác trả giá cao.', 'Ớt cay xé lưỡi, mối chịu lắm! Tiền đây, cà phê này uống cho tỉnh.'],
  [() => 'Sắp tới rằm rồi, má muốn cúng ba trái khóm vườn nhà mình. Con lo giùm má nghen.', 'Khóm vàng ươm, thơm nức nhà. Ông bà thấy chắc vui lắm. Má tự hào về con.'],
];
/** Tí calls a sister `chị Hai` and a brother `anh Hai`. */
const kin = (state: FarmState, line: string) => (state.gender === 'nam' ? line.replaceAll('chị', 'anh').replaceAll('Chị', 'Anh') : line);
export const questAsk = (state: FarmState) => `${kin(state, ASKING[state.quest][0](state))} (${Math.min(state.owned(QUESTS[state.quest].want), QUESTS[state.quest].amount)}/${QUESTS[state.quest].amount})`;
export const questThanks = (state: FarmState, quest: number) => kin(state, ASKING[quest][1]);

const TI_IDLE = ['Chị Hai coi chừng chuột đồng nghen, nó khoái khoai với bắp lắm!', 'Mai mốt em lớn em cũng làm vườn giống chị Hai.', 'Sau mưa ốc bươu bò đầy, bắt đem bán cũng được tiền đó chị!'];

export const tiIdle = (state: FarmState, turn: number) => kin(state, TI_IDLE[turn % TI_IDLE.length]);

export const BAC_BA = {
  hello: 'Ghé coi đi con. Có gì chín thì bác mua, cần gì thì bác bán.',
  sold: (made: number) => `Hàng ngon dữ bây! Của con ${made} đồng nè.`,
  help: 'Hết vốn rồi hả con? Cầm đỡ ba phần giống lúa về gieo đi, khi nào có thì tính.',
  tool: 'Đồ nghề này xài cả đời. Con biết lựa đó!',
};

export const GOOD_NOTE: Record<GoodId, string> = {
  phan: 'Bón một lần, gặt gấp đôi', dam: 'Bón một lần, lớn thêm một ngày liền', kali: 'Bón một lần, sâu rầy không bu',
  thuoc_sau: 'Trị sâu ăn lá', thuoc_ray: 'Trị rầy nâu', bay_chuot: 'Trị chuột đồng', oc: 'Bắt ngoài ruộng, đem bán cho bác Ba',
  dua_xiem: 'Uống mát, hồi 8 sức', chuoi: 'Ăn hồi 5 sức', dien_dien: 'Nấu canh chua, hoặc đem bán', ca_ro: 'Chiên giòn chấm mắm me, hoặc đem bán', ca_loc: 'Nướng trui là hết sảy, bán được giá', ca_tre: 'Kho gừng, hoặc đem bán', ca_linh: 'Mùa nước nổi nhiều lắm, đem bán', tom: 'Của hiếm, bác Ba mua giá cao',
  cau_cam: 'Cắm dưới mương, sáng mai thăm', luoi: 'Giăng ngang mương, sáng mai kéo. Nước rong thì đầy cá', ve_so: 'Chiều xổ, sáng mai biết',
  banh_it: 'Ăn hồi 10 sức', ca_phe: 'Uống tỉnh người, hồi 16 sức',
};
export function itemNote(id: Parameters<typeof itemName>[0], seed = false): string {
  if (!isCrop(id)) return GOOD_NOTE[id];
  const { days, again, sellPrice } = CROPS[id];
  if (!seed) return `Bán ${sellPrice} đồng`;
  return `${days} ngày, bán ${sellPrice} đồng${again ? `, hái lại sau ${again} ngày` : ''}${id === 'sa' ? ', đuổi sâu rầy' : ''}`;
}

/** What to do next, worked out from the farm itself. */
/** What to do next, and where: a person or place, or the plots it can be done on. */
export type Goal = { text: string; at?: SpotId; plots?: number[] };
export const hint = (state: FarmState): string => goal(state).text;
export function goal(state: FarmState): Goal {
  const { plots } = state;
  const quest = QUESTS[state.quest];
  const which = (test: (i: number) => boolean) => plots.flatMap((_, i) => (test(i) ? [i] : []));
  if (quest && state.canDeliver(quest.from)) return { text: `Đem ${low(quest.want)} cho ${SPEAKER[quest.from]}`, at: quest.from };
  const sick = which((i) => plots[i].pest !== null && !state.isRipe(i));
  if (sick.length) return { text: `${PESTS[plots[sick[0]].pest!].name} đang phá vườn!`, plots: sick };
  const ripe = which((i) => state.isRipe(i));
  if (ripe.length) return { text: 'Có cây chín rồi, ra liếp thu hoạch', plots: ripe };
  if (state.energy <= 1) return { text: 'Hết sức rồi, ăn gì đó hoặc vô nhà ngủ', at: 'home' };
  const thirsty = which((i) => plots[i].crop !== null && !plots[i].watered);
  if (thirsty.length) return { text: 'Tưới nước cho cây đang lớn', plots: thirsty };
  const bare = which((i) => plots[i].tilled && !plots[i].crop);
  const seeds = CROP_IDS.some((id) => state.seeds[id] > 0);
  if (plots.some((p) => p.crop !== null)) return bare.length && seeds ? { text: 'Gieo thêm giống, hoặc ngủ cho cây lớn', plots: bare } : { text: 'Cuốc thêm đất, hoặc ngủ cho cây lớn', at: 'home' };
  if (!seeds) return { text: 'Ra bến gặp bác Ba mua giống', at: 'bac-ba' };
  if (bare.length) return { text: 'Gieo giống xuống ô đất đã cuốc', plots: bare };
  return { text: 'Qua cầu ván, lại gần một ô đất rồi cuốc', plots: which((i) => !plots[i].tilled) };
}

/** Fishing. */
export const ANGLE = { cast: 'Thả câu', lift: 'Giật cần', early: 'Giật sớm quá, cá chưa ăn', late: 'Chậm mất, cá rỉa hết mồi', tired: 'Mệt rồi, ngồi câu cũng hổng nổi' };
export const TRAP_LABEL = { cau_cam: 'Cắm câu', luoi: 'Giăng lưới', lift: 'Kéo lên', wait: 'Chờ sáng mai', set: 'Xong. Sáng mai ra thăm nghen', empty: 'Trống trơn. Con nước này cá ít đi' };

/** Said to oneself where the way ends. */
export const STOPPED = { deep: 'Sông sâu lắm, lội ra là hụt chân', edge: 'Hết xóm mình rồi, quay lại thôi' };
export const WADING = 'Lội nước mau mệt nghen, đi cầu cho khỏe';

export const FORAGE_LABEL: Partial<Record<GoodId, string>> = { dua_xiem: 'Lượm dừa', chuoi: 'Hái chuối', dien_dien: 'Hái bông' };
export const foodText = (id: GoodId) => `${GOODS[id].name}: +${GOODS[id].energy} sức`;

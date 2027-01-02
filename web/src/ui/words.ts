import { LEASE, type Shut } from '../rules/land';
import { type BigOrder, closeness, type DecorId, type Friend, hotGoods, marketOpen, rankOf, type RepairId, type Request, shipIsIn, weekday } from '../rules/hamlet';
import { BUFFALO_CARE, EGGS, RECIPE_IDS, type RecipeId } from '../rules/homestead';
import { BOAT_PRICE, floatOpen, TICKET_PRICE, wildOn } from '../rules/river';
import type { SpotId } from '../world/layout';
import { type Action, type Blocked, FarmState, type Gender, type Held, type Person, QUESTS, type SeasonEnd } from '../rules/farm-state';
import { CROP_IDS, CROPS, GOOD_IDS, type GoodId, GOODS, inSeason, isCrop, itemName, type PestId, PESTS, TOOLS, type Wanted } from '../rules/goods';
import { isWet, SEASON_DAYS, seasonOn, WEATHER, weatherOn } from '../rules/weather';

/** Everything the game says. Southern Vietnamese, the way people talk in the Mekong Delta. */

export const ACTION_LABEL: Record<Action, string> = {
  till: 'Cuốc đất', plant: 'Gieo', feed: 'Bón phân', water: 'Tưới', harvest: 'Thu hoạch', catch: 'Bắt ốc', cure: 'Trị sâu rầy',
};
/** The big button when the job here takes something that is not in the hand yet. */
export const takeLabel = (id: Held): string => (isCrop(id) ? 'Cầm hột giống' : `Cầm ${itemName(id).toLowerCase()}`);
export const CURE_LABEL: Record<PestId, string> = { oc: 'Bắt ốc', ray: 'Xịt thuốc rầy', sau: 'Xịt thuốc sâu', chuot: 'Đặt bẫy' };
/** What bác Ba says when it is the player who has something to sell. */
export const SELLING = 'Đồ nhà mình trồng hả con? Đưa bác coi, bác trả giá đàng hoàng.';
export const SPOT_LABEL: Record<SpotId, string> = { home: 'Đi ngủ', ma: 'Nói chuyện', ba: 'Nói chuyện', ti: 'Nói chuyện', 'bac-ba': 'Buôn bán' };
export const SPEAKER: Record<Person, string> = { ma: 'Má', ba: 'Ba', ti: 'Tí', 'bac-ba': 'Bác Ba', 'co-sau': 'Cô Sáu' };
/** What cô Sáu says while she sells her tickets. */
export const CO_SAU = {
  call: 'Cô Sáu đang rao vé số ngoài lộ',
  label: `Mua vé số, ${TICKET_PRICE} đồng`,
  sold: ['Cảm ơn con nghen. Bốn giờ rưỡi chiều xổ, nhớ dò coi có trúng hông.', 'Tờ này số đẹp lắm đó con. Chúc con hên.', 'Mua một tờ giúp cô là quý rồi.'],
  enough: 'Mua vậy được rồi con, để dành tiền mua giống nữa.',
  poor: 'Chưa có tiền thì thôi, bữa khác mua giúp cô cũng được.',
};
const low = (id: Held | Wanted) => itemName(id).toLowerCase();

export function blockedText(reason: Blocked, held: Held, pest: PestId | null): string {
  if (reason === 'pest') return `${PESTS[pest!].name} phá rồi! Ra bác Ba mua ${low(PESTS[pest!].cure!)}`;
  return {
    wild: 'Đất này chưa mở, chưa trồng được',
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
  { picture: `ve-que-${gender}`, words: `${name} gói đồ về quê, sáng sớm đã ngồi xuồng vô xóm.` },
];

/** The screen between two days: date, weather, and what the night did. */
export const SEASON_NAME = { nang: 'mùa nắng', mua: 'mùa mưa' } as const;
export function morning(state: FarmState, night: { eaten: string[]; pests: PestId[]; won: number | null; season: SeasonEnd | null }): string {
  const lines = [`Ngày ${state.day}, ${SEASON_NAME[seasonOn(state.day)]}. ${WEATHER[state.weather].name}.`];
  if (state.day > 1 && (state.day - 1) % SEASON_DAYS === 0) lines.push(`Sang mùa rồi, trồng ${CROP_IDS.filter((id) => state.isOpen(id) && inSeason(id, state.day)).map(low).slice(0, 3).join(', ')} là được giá.`);
  if (night.season) lines.push(`Mùa rồi bán được ${night.season.earned.toLocaleString('vi')} đồng, ăn ${night.season.suppers} bữa cơm với ba má: ${night.season.rank}! Thưởng ${night.season.reward} đồng.`);
  if (isWet(state.weather)) lines.push('Khỏi tưới cây.');
  if (state.weather === 'gat') lines.push('Nóng quá, mau mệt lắm.');
  if (night.eaten.length) lines.push(`Sâu rầy ăn hết ${night.eaten.length} ô rồi!`);
  else if (night.pests.length) lines.push(`${PESTS[night.pests[0]].name} mới tới phá vườn.`);
  if (night.won) lines.push(night.won >= 600 ? `Trời ơi, trúng độc đắc ${night.won} đồng!` : `Vé số trúng ${night.won} đồng!`);
  else if (night.won === 0) lines.push('Vé số trật lất.');
  if (state.day > 2) lines.push(MARKET.hello(state));
  if (state.traps.some(Boolean)) lines.push('Nhớ ra thăm câu, kéo lưới.');
  if (state.order && weekday(state.day) === 3) lines.push(`Cuối tuần có ghe lớn ghé bến gom hàng, trả gấp ${TIMES[rankOf(state.deliveries)]}.`);
  else if (state.order && shipIsIn(state.day)) lines.push('Ghe lớn ghé bến rồi, giao hàng trước khi chợ tan nghen.');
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
    () => 'Thấy ốc bươu thì bắt liền tay. Để năm đêm là nó ăn trụi.',
  ],
};
export const parentLine = (who: 'ma' | 'ba', turn: number, state: FarmState): string => CHAT[who][turn % CHAT[who].length](state);
export const MA_GIVES = 'Má cho một cái bánh ít';

/** The words that go with each request in QUESTS: asking, and getting it. */
const ASKING: [ask: (state: FarmState) => string, thanks: string][] = [
  [(s) => `Chị Hai ${s.playerName} về thiệt hả? Ngoại em tính đổ bánh xèo mà thiếu gạo, chị cho em ba phần lúa nghen!`, 'Lúa thơm quá trời! Ngoại em gửi tiền chị nè.'],
  [() => 'Má thèm canh chua bông điên điển quá. Con thấy ngoài bờ mương có thì hái cho má hai nắm nghen.', 'Bông tươi rói! Chiều nay cả nhà ăn canh chua. Má có gói bánh cho con nè.'],
  [() => 'Chiều chiều ba thèm khoai lùi tro. Con trồng cho ba ba củ khoai lang đi.', 'Khoai bùi dữ bây! Ba ủ được ít phân chuồng, con lấy mà bón.'],
  [() => 'Tụi em đá banh xong khát khô cổ. Chị Hai có dưa hấu hông, cho em xin hai trái!', 'Trời ơi ngọt lịm! Tụi bạn em hùn tiền gửi chị đó.'],
  [() => 'Có mối đặt bác năm phần ớt hiểm mà kiếm chưa ra. Con trồng được thì bác trả giá cao.', 'Ớt cay xé lưỡi, mối chịu lắm! Tiền đây, cà phê này uống cho tỉnh.'],
  [() => 'Sắp tới rằm rồi, má muốn cúng ba trái khóm vườn nhà mình. Con lo giùm má nghen.', 'Khóm vàng ươm, thơm nức nhà. Ông bà thấy chắc vui lắm. Má tự hào về con.'],
];
/** Tí calls a sister `chị Hai` and a brother `anh Hai`. */
const kin = (state: FarmState, line: string) => (state.gender === 'nam' ? line.replace(/(?<!\p{L})chị(?!\p{L})/gu, 'anh').replace(/(?<!\p{L})Chị(?!\p{L})/gu, 'Anh') : line);
const COUNT = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu'];
/** How they ask once the first six wishes are done. {n} is how many, {x} what. */
const WISHES: Record<Friend, [ask: string, thanks: string][]> = {
  ti: [
    ['Chị Hai ơi, ngoại em sai qua xin {n} phần {x} nè, chị có hông?', 'Chị Hai số một! Ngoại em gửi tiền chị.'],
    ['Mấy đứa bạn tới nhà em chơi, chị cho em {n} phần {x} đãi tụi nó nghen!', 'Tụi nó khen quá trời luôn đó chị!'],
  ],
  ma: [
    ['Nhà hết {x} rồi con. Con đem vô cho má {n} phần nấu bữa chiều nghen.', 'Đồ vườn nhà ăn khác liền. Để má nấu cho con ăn.'],
    ['Dì Tư ngoài quán gửi lời hỏi {n} phần {x}. Con kiếm được thì má đem qua cho dì.', 'Dì Tư cảm ơn con đó. Dì nói con giỏi hết xóm.'],
  ],
  ba: [
    ['Bữa nay ba thèm {x}. Con có dư thì để ba {n} phần.', 'Ngon dữ! Ngồi hiên nhà ăn món này là hết biết.'],
    ['Mai nhà mình có giỗ, con lo giùm ba {n} phần {x} nghen.', 'Vậy là đủ mâm rồi. Ông bà mà thấy chắc ưng bụng lắm.'],
  ],
  'bac-ba': [
    ['Mối trên chợ nổi hỏi {x} hoài. Con gom cho bác {n} phần, bác trả hơn giá thường.', 'Hàng đẹp quá! Mối này ruột rồi đó con.'],
    ['Ghe bác chiều nay nhổ neo mà còn thiếu {n} phần {x}. Con giúp bác một tay nghen.', 'Kịp con nước rồi! Cảm ơn con nhiều.'],
  ],
};
const wish = (state: FarmState, { from }: Request) => WISHES[from][state.day % WISHES[from].length];
export function questAsk(state: FarmState): string {
  const request = state.request!;
  const line = state.quest < QUESTS.length ? ASKING[state.quest][0](state) : wish(state, request)[0].replace('{n}', COUNT[request.amount] ?? String(request.amount)).replace('{x}', low(request.want));
  return `${kin(state, line)} (${Math.min(state.owned(request.want), request.amount)}/${request.amount})`;
}
/** `quest` is the place among the first wishes, or null for one of the daily ones. */
export const questThanks = (state: FarmState, request: Request, quest: number | null) => kin(state, quest === null ? wish(state, request)[1] : ASKING[quest][1]);
/** The step in a friendship, said when it grows. */
export const CLOSER_TEXT: Record<Friend, string> = { ma: 'Má thương con hơn mỗi ngày', ba: 'Ba tự hào về con lắm', ti: 'Tí coi bạn như ruột thịt', 'bac-ba': 'Bác Ba coi con như người nhà' };
export const friendship = (state: FarmState, who: Friend): string => '♥'.repeat(closeness(state.hearts[who]));

/** The morning market. */
/** How much more the big boat pays, as people say it, by rank. */
export const TIMES = ['đôi', 'hơn hai lần', 'hai lần rưỡi', 'ba'] as const;
/** Chiếc xuồng ông nội để lại. */
export const BOAT = {
  board: 'Lên xuồng', ashore: 'Lên bờ', mend: `Sửa xuồng, ${BOAT_PRICE} đồng`,
  mended: (state: FarmState) => [
    'Chiếc xuồng này ông nội con đóng hồi ba mới mười tuổi. Ông chở lúa, chở ba đi học, chở cả má con về làm dâu.',
    `Trét chai lại chắc ăn rồi đó. ${state.playerName} chèo cẩn thận nghen, ông nội thấy chắc ổng vui lắm.`,
  ],
  tip: 'Chèo ra sông cái: có chợ nổi, rừng tràm',
};
/** Said when the boat gets no further, by what is in the way. */
export const SNAGGED = {
  bank: 'Cạn rồi, sát bờ rồi. Lui ra một chút', boat: 'Coi chừng đụng ghe, chèo vòng qua', trunk: 'Vướng gốc tràm, né qua một bên', log: 'Cầu khỉ thấp quá, xuồng chui hổng lọt',
  edge: 'Ngoài kia sóng lớn lắm, xuồng nhỏ đừng ra nữa. Quay lại thôi',
};
export const FLOAT = {
  label: 'Ghé chợ nổi', title: 'Chợ nổi',
  hello: 'Bà Chín Khóm: Chèo sớm dữ hông con! Mật ong, gương sen, đồ đồng là bà mua giá cao nhứt sông này.',
  sold: (made: number) => `Bà Chín Khóm: Của con ${made} đồng nè. Nước còn xuôi, ghé hoài nghen!`,
  noodles: 'Tô hủ tiếu nóng hổi, húp giữa sông. Khỏe re!', full: 'Còn no lắm, để bữa khác',
};
/** Hens, buffalo and kitchen. */
export const HOME = {
  feed: 'Rải lúa cho gà', eggs: 'Lượm trứng', hensFed: 'Gà ăn no rồi, sáng mai ra ổ lượm trứng', hensFull: 'Bữa nay gà ăn rồi, sáng mai có trứng', noFood: 'Hổng dư lúa, dư rau cho gà',
  grass: 'Cắt cỏ cho trâu', buffaloFed: `Trâu ăn ngon lành. +${BUFFALO_CARE.dung} phân chuồng`, buffaloFull: 'Trâu no rồi, để nó nằm nhai', tired: 'Mệt rồi, cắt cỏ hổng nổi',
  cook: 'Vô bếp', ready: 'Giở khạp', title: 'Chái bếp', kitchen: 'Má: Đồ vườn để dành được lâu, đem bán lại có giá. Con muốn làm món gì?',
  cooking: (id: RecipeId, nights: number) => `Má: ${itemName(id)} vô khạp rồi đó. ${nights === 1 ? 'Sáng mai' : `${COUNT[nights][0].toUpperCase()}${COUNT[nights].slice(1)} đêm nữa`} là được.`,
  opened: 'Má: Thơm nức mũi! Khéo tay giống má hồi trẻ.', crock: 'Sắm thêm một khạp', crockNote: 'Ủ được thêm một món cùng lúc', bought: 'Má: Có khạp mới rồi, để má rửa phơi cho ráo.',
};
export const DRAW = { won: (money: number) => (money >= 600 ? `Trời ơi, trúng độc đắc ${money} đồng!` : `Chiều xổ số: vé trúng ${money} đồng!`), lost: 'Chiều xổ số rồi, vé trật lất' };
export const WILD_LABEL = { mat_ong: 'Lấy mật ong', guong_sen: 'Hái gương sen' } as const;
export const MARKET = {
  label: 'Ghé chợ', closed: 'Chợ tan rồi',
  hello: (state: FarmState) => `Sáng nay chợ hút hàng: ${hotGoods(state.day, state.earned).map(low).join(', ')}.`,
  sold: (made: number) => `Bán được ${made} đồng. Mai ghé nữa nghen!`,
  decor: 'Chị Bảy Hường: Đem về chưng trước sân, nhà cửa ấm cúng hẳn.',
  order: (order: BigOrder, here: boolean, gender: Gender, rank = 0) => here ? `Anh Tư Lắm: ${rank ? 'Mối ruột tới rồi! ' : ''}Ghe anh đậu đây tới hết sáng chủ nhật. Đủ ${order.items.length === 4 ? 'bốn' : 'ba'} món là anh trả ${order.money} đồng, tiền trao liền tay.` : `Anh Tư Lắm: Thứ bảy ghe lớn ghé bến, anh gom ${order.items.length === 4 ? 'bốn' : 'ba'} món này. ${gender === 'nam' ? 'Chú em' : 'Cô em'} lo giùm anh nghen, trả gấp ${TIMES[rank]} đó.`,
  shipped: 'Anh Tư Lắm: Hàng đẹp hết sảy! Tuần sau ghe ghé nữa, nhớ để dành cho anh.',
};
export const DECOR_NOTE: Record<DecorId, string> = {
  'd-sen': 'Bông nở hồng bên hiên', 'd-long-den': 'Tối lên đèn cho vui cửa vui nhà', 'd-bong-giay': 'Trổ bông đỏ rực quanh năm',
  'd-ban-da': 'Chiều mát cả nhà ra ngồi uống trà', mai: 'Tết vàng cả góc sân', 'd-non-bo': 'Ba mê món này từ hồi trẻ',
};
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
  dua_xiem: 'Uống mát, hồi 8 sức', chuoi: 'Ăn hồi 5 sức', dien_dien: 'Nấu canh chua, hoặc đem bán', bong_sung: 'Nở buổi sáng ngoài ruộng. Nấu lẩu mắm là hết biết', cua: 'Sau mưa bò lên bờ ruộng. Nấu riêu, bán được giá', nam_rom: 'Mọc bên cây rơm sau mưa. Kho tiêu ăn với cơm nóng', ca_ro: 'Chiên giòn chấm mắm me, hoặc đem bán', ca_loc: 'Nướng trui là hết sảy, bán được giá', ca_tre: 'Kho gừng, hoặc đem bán', ca_linh: 'Mùa nước nổi nhiều lắm, đem bán', tom: 'Của hiếm, bác Ba mua giá cao',
  cau_cam: 'Cắm dưới mương, sáng mai thăm', luoi: 'Giăng ngang mương, sáng mai kéo. Nước rong thì đầy cá', ve_so: 'Bốn giờ rưỡi chiều xổ',
  mat_ong: 'Ong rừng tràm làm, chợ nổi mua giá cao', guong_sen: 'Ngọt bùi, ăn hồi 6 sức hay đem bán chợ nổi',
  trung: `Cho gà ăn, sáng mai được ${EGGS.each} trứng`, trung_muoi: 'Lòng đỏ cam au, ăn với cháo trắng', kho_ca_loc: 'Phơi một nắng, nướng lên thơm cả xóm', mam_ca_linh: 'Nấu lẩu mắm là hết sảy', banh_tet: 'Nhân chuối, ăn hồi 18 sức hay đem bán', mut_khom: 'Ngọt thanh, bán được giá lắm',
  banh_it: 'Ăn hồi 10 sức', ca_phe: 'Uống tỉnh người, hồi 16 sức',
};
export function itemNote(id: Wanted, seed = false): string {
  if (!isCrop(id)) return GOOD_NOTE[id];
  const { days, again, sellPrice } = CROPS[id];
  if (!seed) return `Bán ${sellPrice} đồng`;
  return `${days} ngày, bán ${sellPrice} đồng${again ? `, hái lại sau ${again} ngày` : ''}${id === 'sa' ? ', đuổi sâu rầy' : ''}`;
}

/** Land that is not open yet: the button, its picture, what is said when it is, and the hint towards it. */
export const LAND: Record<Shut['kind'], { label: string; picture: string; done: string; hint: string }> = {
  wild: { label: 'Dọn liếp hoang', picture: 'sickle', done: 'Sạch cỏ rồi, liếp ba trồng được rồi đó', hint: 'Liếp ba còn rậm, dọn ra mà trồng' },
  poor: { label: 'Cải tạo đất', picture: 'hoe', done: 'Đất tơi rồi, trồng được thêm hai ô', hint: 'Đầu liếp còn hai ô đất xấu, cải tạo lại đi con' },
  lease: { label: `Thuê ${LEASE.days} ngày`, picture: 'tien', done: `Bà Bảy: Con cứ trồng đi, ${LEASE.days} ngày nữa bà cháu mình tính tiếp`, hint: 'Đất bà Bảy bên kia lộ đang cho thuê' },
};

/** What to do next, worked out from the farm itself. */
/** What to do next, and where: a person or place, or the plots it can be done on. */
export type Goal = { text: string; at?: SpotId | 'market' | 'boat' | 'nest' | 'kitchen'; plots?: number[] };
export const hint = (state: FarmState): string => goal(state).text;
export function goal(state: FarmState): Goal {
  const { plots } = state;
  if (state.afloat) return { text: floatOpen(state.hour) ? 'Chợ nổi đang họp ngoài sông cái' : wildOn(state.day).some((id, i) => id && !state.gathered.includes(i)) ? 'Rừng tràm bên kia sông có mật ong, gương sen' : 'Chèo về bến nhà nghỉ ngơi đi con' };
  // Supper waits for nobody: it comes before everything else while it lasts.
  if (state.canDine && state.dishes.length) return { text: `Dọn cơm chiều, ba má thèm ${low(state.craving)}`, at: 'ma' };
  const quest = state.request;
  const which = (test: (i: number) => boolean) => plots.flatMap((_, i) => (!state.shut(i) && test(i) ? [i] : []));
  if (quest && state.canDeliver(quest.from)) return { text: `Đem ${low(quest.want)} cho ${SPEAKER[quest.from]}`, at: quest.from };
  const sick = which((i) => plots[i].pest !== null && !state.isRipe(i));
  if (sick.length) return { text: `${PESTS[plots[sick[0]].pest!].name} đang phá vườn!`, plots: sick };
  const ripe = which((i) => state.isRipe(i));
  if (ripe.length) return { text: 'Có cây chín rồi, ra liếp thu hoạch', plots: ripe };
  if (state.energy <= 1) return { text: 'Hết sức rồi, ăn gì đó hoặc vô nhà ngủ', at: 'home' };
  const thirsty = which((i) => plots[i].crop !== null && !plots[i].watered);
  if (thirsty.length) return { text: 'Tưới nước cho cây đang lớn', plots: thirsty };
  if (state.canShip() && marketOpen(state.hour)) return { text: 'Đủ hàng rồi, giao cho ghe anh Tư Lắm', at: 'market' };
  // With the garden looked after there is time for the market and for the neighbours.
  if (state.boat && floatOpen(state.hour) && [...CROP_IDS, ...GOOD_IDS].filter((id) => state.sellable(id) > 0).length > 2) return { text: 'Chợ nổi đang họp, chở hàng ra bán', at: 'boat' };
  const wanted = state.day > 2 && marketOpen(state.hour) ? hotGoods(state.day, state.earned).find((id) => state.sellable(id) > 1) : undefined;
  if (wanted) return { text: `Chợ sáng đang hút ${low(wanted)}, đem ra bán đi`, at: 'market' };
  if (state.hour >= 17 && plots.some((p) => p.crop !== null)) return { text: 'Chiều tối rồi, vô nhà ngủ cho cây lớn', at: 'home' };
  if (state.crocks.some((c) => c && !state.nightsLeft(c))) return { text: 'Khạp trong bếp tới ngày rồi, giở ra coi', at: 'kitchen' };
  if (state.eggs) return { text: 'Gà đẻ rồi, ra ổ lượm trứng', at: 'nest' };
  const news = untried(state);
  if (news) return news;
  if (quest && state.day > 1 && plots.some((p) => p.crop !== null)) return { text: `${SPEAKER[quest.from]} đang cần ${low(quest.want)} (${Math.min(state.owned(quest.want), quest.amount)}/${quest.amount})`, at: quest.from };
  const bare = which((i) => plots[i].tilled && !plots[i].crop);
  if (!state.boat && state.money >= BOAT_PRICE * 1.3 && state.day > 4) return { text: 'Xuồng ông nội còn dưới bến, sửa lại đi con', at: 'boat' };
  // Most of the open land in use and money in hand: time for more.
  const expired = plots.findIndex((p, i) => p.crop && state.shut(i)?.kind === 'lease');
  if (expired >= 0 && state.money >= state.rent) return { text: 'Đất thuê hết hạn, trả thêm để cây lớn tiếp', plots: [expired] };
  const open = plots.filter((_, i) => !state.shut(i));
  const offer = open.filter((p) => p.tilled).length >= open.length * 0.65 ? plots.findIndex((_, i) => { const shut = state.shut(i); return shut && state.money >= state.priceOf(shut) * 1.5; }) : -1;
  if (offer >= 0) return { text: LAND[state.shut(offer)!.kind].hint, plots: [offer] };
  const seeds = CROP_IDS.some((id) => state.seeds[id] > 0);
  if (plots.some((p) => p.crop !== null)) return bare.length && seeds ? { text: 'Gieo thêm giống, hoặc ngủ cho cây lớn', plots: bare } : { text: 'Cuốc thêm đất, hoặc ngủ cho cây lớn', at: 'home' };
  if (!seeds) return { text: 'Ra chợ gặp bác Ba mua giống', at: 'bac-ba' };
  if (bare.length) return { text: 'Gieo giống xuống ô đất đã cuốc', plots: bare };
  return { text: 'Qua cầu ván, lại gần một ô đất rồi cuốc', plots: which((i) => !plots[i].tilled) };
}

/** Something the hamlet has to offer that this player has never done, one thing at a time. */
function untried(state: FarmState): Goal | null {
  const { day, seen, money } = state;
  if (day < 2) return null;
  if (!state.hensFed && state.henFood) return { text: 'Cho gà ăn đi con, sáng mai có trứng', at: 'nest' };
  const dish = RECIPE_IDS.find((id) => state.canCook(id));
  if (dish && !RECIPE_IDS.some((id) => seen.includes(id)) && !state.crocks.some(Boolean)) return { text: `Đủ đồ làm ${low(dish)} rồi, vô chái bếp nghen`, at: 'kitchen' };
  if (!state.tools.can_cau && money >= TOOLS.can_cau.price * 1.5) return { text: 'Mua cần câu ở ghe bác Ba, rảnh ra bến câu cá', at: 'bac-ba' };
  if (!state.boat && day > 3 && money >= BOAT_PRICE * 1.1) return { text: 'Xuồng ông nội còn dưới bến, sửa lại đi con', at: 'boat' };
  if (state.boat && !seen.includes('mat_ong') && !seen.includes('guong_sen')) return { text: 'Chèo xuồng qua rừng tràm lấy mật ong', at: 'boat' };
  return null;
}

/** Fishing. */
export const ANGLE = { cast: 'Thả câu', lift: 'Giật cần', early: 'Giật sớm quá, cá chưa ăn', late: 'Chậm mất, cá rỉa hết mồi', tired: 'Mệt rồi, ngồi câu cũng hổng nổi' };
export const TRAP_LABEL = { cau_cam: 'Cắm câu', luoi: 'Giăng lưới', lift: 'Kéo lên', wait: 'Chờ sáng mai', set: 'Xong. Sáng mai ra thăm nghen', empty: 'Trống trơn. Con nước này cá ít đi' };

/** Said to oneself where the way ends. */
export const STOPPED = { deep: 'Sông sâu lắm, lội ra là hụt chân', edge: 'Hết xóm mình rồi, quay lại thôi' };
export const WADING = 'Lội nước mau mệt nghen, đi cầu cho khỏe';

export const FORAGE_LABEL: Partial<Record<GoodId, string>> = { dua_xiem: 'Lượm dừa', chuoi: 'Hái chuối', dien_dien: 'Hái bông', bong_sung: 'Hái bông súng', cua: 'Bắt cua', nam_rom: 'Hái nấm' };
export const foodText = (id: GoodId) => `${GOODS[id].name}: +${GOODS[id].energy} sức`;

/** Mâm cơm chiều: what má makes of whatever is brought in. */
const DISHES: Partial<Record<Wanted, string>> = {
  muong: 'Rau muống xào tỏi', lua: 'Cơm gạo mới, kho quẹt', cai: 'Canh cải nấu gừng', sa: 'Gà xào sả ớt', khoai: 'Khoai lang luộc, mắm đường', dua: 'Dưa hấu ướp lạnh tráng miệng', dua_leo: 'Dưa leo bóp giấm',
  ot: 'Cá kho ớt cay xè', ca_chua: 'Trứng chưng cà chua', dau_bap: 'Đậu bắp luộc chấm chao', bap: 'Canh bắp nấu tôm khô', khom: 'Khóm xào lòng', bi: 'Canh bí đỏ đậu phộng', ca: 'Cà tím nướng mỡ hành',
  oc: 'Ốc luộc lá ổi', dua_xiem: 'Thịt kho nước dừa', chuoi: 'Chuối chưng nước cốt dừa', dien_dien: 'Canh chua bông điên điển', bong_sung: 'Lẩu mắm bông súng', cua: 'Canh riêu cua đồng', nam_rom: 'Nấm rơm kho tiêu',
  ca_ro: 'Cá rô kho tộ', ca_loc: 'Cá lóc nướng trui', ca_tre: 'Cá trê chiên, mắm gừng', ca_linh: 'Cá linh kho lạt', tom: 'Tôm càng kho tàu',
  trung: 'Trứng chiên củ hành', trung_muoi: 'Cháo trắng trứng muối', kho_ca_loc: 'Khô cá lóc trộn xoài', mam_ca_linh: 'Lẩu mắm cá linh', banh_tet: 'Bánh tét nhân chuối', mut_khom: 'Mứt khóm uống trà',
};
export const dishName = (id: Wanted): string => DISHES[id] ?? itemName(id);
export const SUPPER_TEXT = {
  label: 'Dọn cơm', title: 'Mâm cơm chiều', ask: (dish: string) => `Má: Chiều nay ba má thèm ${low2(dish)} quá. Mà con muốn ăn gì cứ chọn, má nấu cho.`, loved: 'Trúng món ba má thèm! Cả nhà vui quá trời',
  bare: 'Nhà hổng còn gì nấu con ơi. Kiếm mớ rau hay con cá về đây, má làm bữa cơm cho cả nhà.',
  eaten: (dish: string, turn: number): string => [
    `Má dọn ${low2(dish)}, cơm còn bốc khói. Ba xới cho con chén đầu.`, `Ba gắp cho con miếng ngon nhất. ${dish} hết trước nồi cơm.`, `${dish} vừa dọn ra là thơm nức hiên nhà. Má cười hoài.`, `Đèn vừa lên. Cả nhà ngồi ăn ${low2(dish)}, ba kể chuyện hồi xưa.`,
  ][turn % 4],
  gain: '+10 sức, sáng mai khỏe thêm 5', treat: 'Má pha sẵn ly cà phê sữa đá cho con',
};
function low2(text: string): string { return text[0].toLowerCase() + text.slice(1); }

/** Sửa nhà cho ba má. */
export const REPAIR_NOTE: Record<RepairId, string> = {
  san: 'Trời mưa má đi khỏi trơn trợt', cong: 'Trụ dừa, mái lá, lu nước mời khách đi đường', ngoi: 'Khỏi lo dột mỗi mùa mưa dầm', den: 'Tối tối cả xóm qua chơi cho vui',
};
export const REPAIR_THANKS: Record<RepairId, [Friend, string]> = {
  san: ['ma', 'Trời đất, lối đi sạch trơn vầy nè! Má đi tới đi lui nãy giờ hổng biết mỏi.'],
  cong: ['ba', 'Cổng lá dừa giống y cổng ông nội dựng hồi xưa. Để ba đổ nước vô lu, ai đi đường khát thì ghé uống.'],
  ngoi: ['ma', 'Hồi đó mưa là má phải hứng mấy cái thau. Giờ nằm nghe mưa trên mái ngói, má ngủ ngon ơ.'],
  den: ['ba', 'Nhà mình sáng nhất xóm rồi đó con. Con đi xa bao lâu, giờ về làm được vầy, ba má hổng mong gì hơn.'],
};

/** What each of them tells once a friendship has grown a step: theirs alone, and told only once. */
const STORIES: Record<Friend, string[][]> = {
  ma: [
    ['Hồi con mới lên Sài Gòn, chiều nào má cũng ra đầu cầu ngó.', 'Má biết con chưa về đâu. Mà ngó vậy cho đỡ nhớ.'],
    ['Cái khăn rằn này của bà ngoại con đó. Bà đội nó đi cấy từ hồi mười sáu tuổi.', 'Mai mốt má để lại cho con. Cũ chớ bền lắm.'],
    ['Má nói thiệt, hồi con gọi về nói mệt, má thức trắng đêm.', 'Má đâu cần con giàu. Con ăn ngủ được là má mừng rồi.'],
    ['Bữa nay má đi chợ, ai cũng hỏi thăm con.', 'Má nói con má về rồi, hổng đi nữa. Nói xong tự nhiên má cười hoài.'],
  ],
  ba: [
    ['Ba liếp vườn này hồi xưa là bãi lau. Ba với ông nội đắp từng xuồng đất.', 'Đắp ba mùa nước mới nên hình đó con.'],
    ['Con nhớ cây cầu ván hông? Con té xuống mương năm sáu tuổi, ba nhảy theo mất chiếc dép.', 'Chiếc còn lại ba để hoài, má con la quá mới bỏ.'],
    ['Năm đó mất mùa, ba tính bán đất cho con đi học.', 'May bác Ba cho mượn tiền. Ơn đó nhà mình nhớ suốt đời nghen.'],
    ['Ba ít nói. Mà bữa nay ba nói một lần.', 'Con làm vườn khéo hơn ba hồi đó. Ba yên tâm rồi.'],
  ],
  ti: [
    ['Chị Hai biết hông, em có chỗ bí mật đó. Sau mưa, bên cây rơm mọc nấm quá trời.', 'Em chỉ mình chị thôi nghen, đừng nói ai!'],
    ['Cô giáo biểu tả người em thương. Em tả chị đó.', 'Được tám điểm. Cô nói tả cái nón lá giống quá.'],
    ['Ba má em đi làm trên Bình Dương, Tết mới về. Em ở với ngoại.', 'Từ hồi có chị, chiều em đỡ buồn hẳn.'],
    ['Em tính rồi. Lớn lên em học làm kỹ sư nông nghiệp.', 'Em sẽ làm cái máy tưới cho chị khỏi xách thùng. Chị chờ em nghen!'],
  ],
  'bac-ba': [
    ['Chiếc ghe này theo bác ba mươi năm. Con mắt trước mũi là bác tự vẽ.', 'Có mắt thì ghe mới biết đường về nhà, người xưa nói vậy.'],
    ['Hồi trẻ bác chạy ghe lên tới Nam Vang. Gạo, khóm, chiếu, chở đủ thứ.', 'Đi đâu thì đi, tới con nước rong là bác nhớ cái bến này.'],
    ['Vợ bác mất mười hai năm rồi. Chậu bông trên mui ghe là bả trồng.', 'Bác tưới hoài, mùa nào cũng trổ. Chắc bả còn theo ghe.'],
    ['Bác hổng có con. Mai mốt bác già, chạy ghe hết nổi...', 'Con chịu thì bác chỉ con coi con nước, coi mối hàng. Nghề này phải có người nối.'],
  ],
};
/** The story that goes with the step a friendship has just reached. */
export const story = (state: FarmState, who: Friend): string[] => {
  const told = STORIES[who][closeness(state.hearts[who]) - 1] ?? [];
  return who === 'ti' ? told.map((line) => kin(state, line)) : told;
};

/** How to play, in the menu: for fingers, and for a keyboard with a mouse. */
export const HELP: { image: string; name: string; touch: string; keys: string }[] = [
  { image: 'd-non-bo', name: 'Đi đứng, ngó quanh', touch: 'Kéo ngón trái để đi, kéo bên phải để xoay. Chụm hai ngón để gần, xa.', keys: 'W A S D để đi, giữ Shift để chạy. Kéo chuột để xoay, lăn chuột để gần, xa.' },
  { image: 'hoe', name: 'Làm vườn', touch: 'Chọn đồ ở hàng dưới, lại gần liếp, bấm nút lớn: cuốc, gieo, tưới, chờ chín rồi cắt. Bấm lại món đang cầm là cất.', keys: 'Chọn đồ bằng phím số, lại gần liếp, bấm E: cuốc, gieo, tưới, chờ chín rồi cắt. Bấm lại số đó là cất.' },
  { image: 'tien', name: 'Mua bán', touch: 'Ghe bác Ba đậu ngoài chợ, mua bán suốt ngày. Sạp chợ họp từ 6 tới 11 giờ sáng, có món được giá hơn.', keys: 'Ghe bác Ba đậu ngoài chợ, mua bán suốt ngày. Sạp chợ họp từ 6 tới 11 giờ sáng, có món được giá hơn.' },
  { image: 'xuong', name: 'Còn gì chơi nữa', touch: 'Câu cá ở bến nhà, làm bánh làm mắm ở chái bếp, sửa xuồng chèo qua rừng tràm lấy mật ong.', keys: 'Câu cá ở bến nhà, làm bánh làm mắm ở chái bếp, sửa xuồng chèo qua rừng tràm lấy mật ong.' },
  { image: 'suc', name: 'Giữ sức', touch: 'Hết sức thì ăn bánh trong giỏ, chiều ăn cơm với ba má, tối vô nhà ngủ.', keys: 'Hết sức thì ăn bánh trong giỏ (phím B), chiều ăn cơm với ba má, tối vô nhà ngủ.' },
];

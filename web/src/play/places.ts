import { CROP_IDS, inSeason, itemName, TOOLS } from '../rules/goods';
import { FLOAT_HOURS, BOAT_PRICE, wildOn, floatOpen } from '../rules/river';
import { MARKET_HOURS, marketOpen } from '../rules/hamlet';
import { RECIPE_IDS } from '../rules/homestead';
import { LEASE } from '../rules/land';
import type { FarmState } from '../rules/farm-state';
import type { MapPlace } from '../ui/hud';
import { ANGLING, BUFFALO, CAFE, COOKING, GOODS_BOAT, NEST, PLOTS, type Point, SPOTS } from '../world/layout';
import { BERTH, FLOAT_SELLER } from '../world/waterways';

/** One place on the map of the hamlet: where it is painted, where to run, and what can be done there. */
export type Place = MapPlace & { /** Where to run, and what to face there. */ to: Point; look: Point };

const hours = ({ from, to }: { from: number; to: number }) => `${clock(from)} tới ${clock(to)} sáng`;
const clock = (hour: number) => (hour % 1 ? `${Math.floor(hour)} giờ rưỡi` : `${hour} giờ`);
const low = (text: string) => text[0].toLowerCase() + text.slice(1);
const LANDING = ANGLING[0];
const wild = (state: FarmState) => wildOn(state.day).filter((id, i) => id && !state.gathered.includes(i));

export const PLACES: Place[] = [
  {
    id: 'nha', name: 'Nhà', picture: 'suc', at: [56, 55], to: { x: 3.2, z: 10.9 }, look: SPOTS.ma,
    what: () => ['Nói chuyện với ba má', 'Chiều dọn cơm cho cả nhà', 'Tối vô ngủ cho cây lớn'],
    now: (state) => state.canDine && state.dishes.length > 0,
  },
  {
    id: 'bep', name: 'Chái bếp', picture: 'banh_tet', at: [70, 57], to: { x: COOKING.x, z: COOKING.z + 0.6 }, look: COOKING,
    what: (state) => { const ready = RECIPE_IDS.filter((id) => state.canCook(id)); return ['Gói bánh tét, làm khô, làm mắm, muối trứng', ready.length ? `Đủ đồ làm ${ready.map((id) => low(itemName(id))).join(', ')}` : 'Chưa đủ đồ làm món nào']; },
    now: (state) => RECIPE_IDS.some((id) => state.canCook(id)) || state.crocks.some((crock) => crock && !state.nightsLeft(crock)),
  },
  {
    id: 'vuon', name: 'Vườn', picture: 'hoe', at: [65, 33], to: { x: PLOTS[0].x - 1.3, z: PLOTS[0].z }, look: PLOTS[0],
    what: (state) => ['Cuốc, gieo, tưới, hái', `Mùa này hợp ${CROP_IDS.filter((id) => state.isOpen(id) && inSeason(id, state.day)).slice(0, 3).map((id) => low(itemName(id))).join(', ')}`],
    now: (state) => state.plots.some((_, i) => state.thirsty(i) || (!state.shut(i) && (state.isRipe(i) || state.plots[i].pest !== null))),
  },
  {
    id: 'ga', name: 'Ổ gà', picture: 'trung', at: [56, 71], to: { x: NEST.x + 0.9, z: NEST.z }, look: NEST,
    what: (state) => [state.eggs ? `Có ${state.eggs} trứng chờ lượm` : 'Cho gà ăn, sáng mai có trứng'],
    now: (state) => state.eggs > 0 || (state.hensFed !== state.day && state.henFood !== null),
  },
  {
    id: 'ben', name: 'Bến nhà', picture: 'can_cau', at: [45, 57], to: { x: LANDING.x, z: LANDING.z - 0.5 }, look: BERTH,
    what: (state) => [
      state.tools.can_cau ? 'Ngồi câu cá, cầm cần câu ra mé nước' : `Câu cá. Chưa có cần, ghe bác Ba bán ${TOOLS.can_cau.price} đồng`,
      state.boat ? 'Xuống xuồng chèo ra sông cái' : `Xuồng ba lá của ông nội, sửa lại hết ${BOAT_PRICE} đồng`,
    ],
    now: (state) => state.tools.can_cau || (!state.boat && state.money >= BOAT_PRICE),
  },
  {
    id: 'tram', name: 'Rừng tràm', picture: 'mat_ong', at: [13, 24], to: LANDING, look: BERTH,
    what: (state) => ['Lấy mật ong, hái gương sen', state.boat ? `Bữa nay còn ${wild(state).length} chỗ chưa lấy` : 'Phải sửa xuồng mới qua tới'],
    now: (state) => state.boat && wild(state).length > 0,
  },
  {
    id: 'cho-noi', name: 'Chợ nổi', picture: 'xuong', at: [25, 42], to: LANDING, look: BERTH,
    what: (state) => [`Họp từ ${hours(FLOAT_HOURS)}`, 'Mua giá cao mật ong, gương sen, đồ đồng', state.boat ? 'Ăn tô hủ tiếu trên ghe' : 'Phải có xuồng mới ra được'],
    now: (state) => state.boat && floatOpen(state.hour),
  },
  {
    id: 'cho', name: 'Chợ trên bến', picture: 'tien', at: [27, 64], to: { x: SPOTS['bac-ba'].x, z: SPOTS['bac-ba'].z + 0.5 }, look: GOODS_BOAT,
    what: () => ['Ghe bác Ba bán giống, đồ nghề, mua nông sản suốt ngày', `Sạp chợ họp từ ${hours(MARKET_HOURS)}, có món được giá hơn`],
    now: (state) => marketOpen(state.hour) && CROP_IDS.some((id) => state.sellable(id) > 0),
  },
  {
    id: 'ca-phe', name: 'Quán dì Tư', picture: 'ca_phe', at: [35, 83], to: { x: CAFE.x - 0.6, z: 20.2 }, look: CAFE,
    what: () => ['Ghé chơi với dì Tư, thầy Sáu, ông Năm', 'Nói chuyện hoài thì thân, rồi người ta giúp vườn'],
    now: () => false,
  },
  {
    id: 'dat-thue', name: 'Đất bà Bảy', picture: 'giong-bap', at: [61, 88], to: { x: PLOTS[LEASE.from + 2].x, z: PLOTS[LEASE.from].z - 1.2 }, look: PLOTS[LEASE.from + 2],
    what: (state) => [`Thuê ${LEASE.days} ngày ${state.rent} đồng, trồng thêm ${LEASE.rows * 6} ô`],
    now: () => false,
  },
  {
    id: 'trau', name: 'Ruộng, con trâu', picture: 'phan', at: [88, 47], to: { x: BUFFALO.x - 1.7, z: BUFFALO.z + 1.3 }, look: BUFFALO,
    what: (state) => ['Cắt cỏ cho trâu, được phân chuồng', 'Sáng có bông súng, mưa xong có cua, có nấm', ...(state.buffaloFed === state.day ? ['Bữa nay trâu ăn no rồi'] : [])],
    now: (state) => state.buffaloFed !== state.day,
  },
];

/** Known points of the painted map, which is not to scale: our yard is drawn larger than it is. */
const ANCHORS: { on: Point; at: [number, number] }[] = [
  ...PLACES.filter(({ to }) => to !== LANDING).map(({ to, at }) => ({ on: to, at })),
  { on: { x: -65, z: -46 }, at: [13, 24] }, { on: FLOAT_SELLER, at: [25, 42] }, { on: { x: -70, z: 17.5 }, at: [4, 78] }, { on: { x: 70, z: 17.5 }, at: [96, 78] }, { on: { x: 20, z: 17.5 }, at: [76, 78] },
];

/** Where somebody stands on the painted map: between the points that are known, the nearest counting most. */
export function onMap(p: Point): [number, number] {
  let [sum, x, y] = [0, 0, 0];
  for (const { on, at } of ANCHORS) {
    const weight = 1 / ((on.x - p.x) ** 2 + (on.z - p.z) ** 2 + 0.2) ** 1.5;
    sum += weight;
    x += at[0] * weight;
    y += at[1] * weight;
  }
  return [x / sum, y / sum];
}

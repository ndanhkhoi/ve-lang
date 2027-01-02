import { FarmState } from '../rules/farm-state';
import { itemName, type Wanted } from '../rules/goods';
import { isWet } from '../rules/weather';
import { bond, BONDS, type NeighbourId } from '../rules/neighbours';

/** What the rest of the hamlet says. `chat` goes round; `steps` are told one after another as a friendship grows, the second with an offer of help. */
type Talk = { chat: readonly string[]; rain: string; thanks: readonly string[]; steps: readonly [string[], string[], string[]]; help: string };
const TALK: Record<NeighbourId, Talk> = {
  'di-tu': {
    chat: [
      'Con nhà chị Hai đó hả? Lớn dữ! Ghé võng dì nằm một chút cho mát.', 'Cà phê dì pha bằng vợt, bỏ miếng bơ. Uống một lần là nhớ.',
      'Sáng nào mấy ông cũng ngồi đây nói chuyện con nước. Muốn biết chuyện xóm, cứ hỏi dì.', 'Bé Mén hay chạy qua đây xin đá cục. Con nhỏ lanh hết biết.',
    ],
    rain: 'Mưa vầy quán vắng hoe. Vô đây trú đi con, dì có bánh.',
    thanks: ['Trời đất, cho dì hả? Con khéo nhớ quá!', 'Cái này để dì chưng đãi khách. Cảm ơn con nghen.'],
    steps: [
      ['Cái quán này hồi đầu có đúng hai cái võng với ấm nước mưa.', 'Vậy mà nuôi được hai đứa con dì ăn học đó.'],
      ['Từ mai, sáng nào dì cũng gói sẵn ly cà phê cho con đem ra vườn.', 'Đừng có trả tiền. Trả là dì giận á!'],
      ['Con gái dì lấy chồng xa, lâu lâu mới gọi về.', 'Có con ghé hoài, dì thấy nhà cửa đỡ trống. Con cứ coi đây như nhà nghen.'],
    ],
    help: 'Mỗi sáng có sẵn một ly cà phê',
  },
  'co-thao': {
    chat: [
      'Chào bạn! Mình dạy lớp ghép, đứa lớp một ngồi kế đứa lớp bốn.', 'Tí với Mén học giỏi lắm. Chỉ tội đứa nào cũng mê bắn thun.',
      'Mình từng tính xin về phố. Mà thương tụi nhỏ quá, đi hổng đành.', 'Bữa nào bạn rảnh, qua kể cho lớp nghe chuyện Sài Gòn nghen.',
    ],
    rain: 'Mưa lớn là mấy em bên kia sông nghỉ học hết. Mình lo cái đò quá.',
    thanks: ['Ôi, quý quá! Để mình chia cho tụi nhỏ.', 'Cảm ơn bạn nghen. Cả lớp chắc reo lên luôn đó.'],
    steps: [
      ['Lớp mình có mười bốn đứa, mười một đôi dép.', 'Vậy mà chưa bữa nào thiếu tiếng cười.'],
      ['Mình nói với bà con rồi: hàng vườn bạn sạch, đáng đồng tiền.', 'Từ giờ ai nhờ việc gì cũng trả bạn khá hơn.'],
      ['Mình trồng cây phượng trước lớp hồi mới về đây. Nay nó cao hơn mái rồi.', 'Người cũng vậy bạn ha. Chịu ở lại thì có ngày bén rễ.'],
    ],
    help: 'Việc nhờ được trả thêm một phần năm',
  },
  'ong-nam': {
    chat: [
      'Chiếc xuồng ba lá nhà bây, ông nội bây với ông xẻ gỗ chung đó.', 'Đóng ghe phải nghe tiếng gỗ. Gõ mà nó kêu đanh là chắc.',
      'Giờ người ta chạy vỏ lãi hết trơn. Ông thì còn cái búa là còn đóng xuồng.', 'Coi chừng con nước ròng nghen, mắc cạn là ngồi chờ tới chiều.',
    ],
    rain: 'Mưa thì gỗ nở, khỏi trét chai. Ngồi uống trà thôi con.',
    thanks: ['Món này nhắm với rượu đế là hết sảy!', 'Bây còn nhớ tới ông già này, quý lắm.'],
    steps: [
      ['Hồi đó lụt lớn, ông với ba bây chèo xuồng đi rước từng nhà.', 'Ba bây lì lắm. Bơi ra cột nhà người ta mà cột dây.'],
      ['Đem xuồng qua đây, ông bào lại cái đáy cho nó trơn.', 'Chèo nhẹ tay mà lướt như vịt. Coi chừng qua mặt ghe máy!'],
      ['Ông có hai thằng con, đứa nào cũng lên thành phố.', 'Cái bộ đục này ông để dành. Bữa nào bây muốn học, ông dạy.'],
    ],
    help: 'Xuồng chèo nhanh hơn một phần tư',
  },
  'ba-bay': {
    chat: [
      'Bánh bà gói lá chuối hột, lá đó mới thơm. Lá già gói là rách.', 'Hồi xưa Tết bà gói một trăm đòn. Giờ tay yếu, gói chừng ba chục thôi.',
      'Nước cốt dừa phải vắt tay nghen con. Máy vắt nó lạt nhách.', 'Má con hồi con gái qua đây học gói bánh. Gói méo xẹo!',
    ],
    rain: 'Mưa củi ướt, nhóm lửa cực quá. Mà bánh nấu bữa mưa ăn mới ngon.',
    thanks: ['Cho bà hả? Trời ơi thương quá thương!', 'Để bà làm mẻ bánh, chiều chạy qua ăn nghen con.'],
    steps: [
      ['Bà góa hồi ba mươi, một nách bốn đứa. Nhờ nồi bánh mà qua hết.', 'Khổ thì khổ, chưa bữa nào bà để lửa tắt.'],
      ['Ủ mắm, muối trứng mà lâu là tại con chưa biết mẹo.', 'Lại đây bà chỉ. Bớt được một đêm mà còn ngon hơn.'],
      ['Mấy đứa cháu bà giờ ăn bánh kem không hà.', 'Có con chịu học, nghề này chắc còn. Bà mừng hết lớn.'],
    ],
    help: 'Món ủ nhiều đêm bớt được một đêm',
  },
  'be-men': {
    chat: [
      'Em tên Mén! Tại hồi nhỏ em nhỏ xíu hà. Giờ em lớn rồi đó!', 'Em biết chỗ nào có ổ chim nè. Mà em hổng chỉ đâu, chỉ là nó sợ.',
      'Anh Tí chạy chậm rì. Em thắng hoài luôn!', 'Con chó vàng nhà mình thương em nhứt. Nó liếm mặt em.',
    ],
    rain: 'Mưa tắm sướng lắm! Mà ngoại la, tắm hổng cho ăn kẹo.',
    thanks: ['Woa! Của em hả? Em ăn liền luôn nghen!', 'Ngon quá trời quá đất! Để em chừa cho ngoại một miếng.'],
    steps: [
      ['Em có cái hộp bí mật. Trong đó có vỏ ốc, hột me với cái nút áo của má.', 'Cho coi thôi nghen. Hổng cho đâu.'],
      ['Sáng nào em cũng dậy sớm hơn gà. Em sẽ lượm trái rụng để trước cửa!', 'Bí mật nghen. Coi như ông địa cho.'],
      ['Má em làm trong xưởng may. Má nói Tết má về.', 'Chừng đó em dắt má qua đây. Em khoe em có bạn lớn!'],
    ],
    help: 'Mỗi sáng có trái cây để sẵn trước cửa',
  },
  'chu-hau': {
    chat: [
      'Bầy vịt này chạy đồng hơn trăm cây số rồi đó. Nó đi trước, tui đi sau.', 'Gặt xong là thả vịt. Nó ăn lúa rụng, trứng đỏ au.',
      'Ngủ ngoài đồng quen rồi. Vô nhà nghe im quá, ngủ hổng được.', 'Con nào đầu đàn là tui biết liền. Nó hỗn nhứt bầy!',
    ],
    rain: 'Mưa vịt khoái, người rầu. Ướt tới cái gói thuốc luôn.',
    thanks: ['Ngon lành! Tối nay có mồi rồi.', 'Chơi được! Người vầy mới là hàng xóm chớ.'],
    steps: [
      ['Tui theo vịt từ hồi mười hai tuổi, với ông già.', 'Ổng nói: coi đường nước chảy mà dắt, đừng có dắt theo ý mình.'],
      ['Gà nhà bạn đẻ ít là tại thiếu chất. Trộn thêm đầu tép vô.', 'Từ mai tui đem qua cho. Bảo đảm ổ nào cũng đầy!'],
      ['Mùa tới chắc tui hổng đi xa nữa.', 'Đi hoài, tự nhiên thấy có chỗ muốn ghé về. Kỳ ghê.'],
    ],
    help: 'Gà đẻ thêm hai trứng mỗi lần ăn',
  },
  'anh-lua': {
    chat: [
      'Lúa nhìn màu là biết đói hay no. Vàng chanh là nó đòi ăn đó.', 'Năm nay nước về trễ. Mà trễ thì trễ, cứ cấy.',
      'Làm ruộng mà than hoài thì lúa nó buồn.', 'Bữa nào tui chỉ cho coi con nước rươi. Đỏ cả mặt ruộng!',
    ],
    rain: 'Mưa này quý nghen! Một đám mưa bằng mười gàu nước.',
    thanks: ['Trời, chu đáo dữ! Cảm ơn nghen.', 'Ăn cái này là đi cày tới chiều luôn.'],
    steps: [
      ['Đất này ông cố tui khai. Có năm mất trắng, cả nhà ăn củ co.', 'Vậy mà ổng hổng bán một công nào.'],
      ['Sáng nào tui cũng đi thăm nước sớm. Tiện tay tưới luôn liếp đầu cho bạn.', 'Đừng ngại! Hàng xóm với nhau mà.'],
      ['Tui tính hỏi cưới người ta. Mà miệng tui vụng quá.', 'Người ta dạy học, chữ nghĩa đầy mình. Bạn nói vô giùm tui một tiếng nghen...'],
    ],
    help: 'Mỗi sáng tưới giùm liếp đầu',
  },
  'thay-sau': {
    chat: [
      'Cây đờn kìm này ba mươi tuổi, còn giữ giọng hơn tui.', 'Vọng cổ sáu câu, mà câu nào cũng có sông trong đó.',
      'Cháu nghe gió qua hàng dừa không? Nó đang rao dây đó.', 'Tối mát trời, tui ngồi đầu lộ đờn vài bản. Cháu rảnh thì ra nghe.',
    ],
    rain: 'Mưa xuống dây đờn nó chùng. Người cũng vậy, cháu à.',
    thanks: ['Quý hóa quá. Bữa nay có hứng đờn rồi.', 'Cảm ơn cháu. Của ngon ở cái tình.'],
    steps: [
      ['Hồi trẻ tui theo gánh hát, đi khắp lục tỉnh.', 'Đêm diễn cuối, người ta thắp đèn dầu đầy bến sông. Tui nhớ hoài.'],
      ['Chiều chiều nhà cháu ăn cơm, tui đờn một bản cho hai bác nghe.', 'Ngủ ngon một giấc, sáng ra khỏe liền.'],
      ['Tui có bài vọng cổ viết dở hai mươi năm, thiếu câu chót.', 'Từ hồi cháu về quê, tự nhiên tui viết xong.'],
    ],
    help: 'Ăn cơm chiều xong, sáng mai thêm 3 sức',
  },
};

export const neighbourLine = (state: FarmState, id: NeighbourId, turn: number): string => (isWet(state.weather) && turn % 2 === 0 ? TALK[id].rain : TALK[id].chat[turn % TALK[id].chat.length]);
export const neighbourThanks = (state: FarmState, id: NeighbourId): string => TALK[id].thanks[state.day % TALK[id].thanks.length];
/** What they tell at the step just reached, and the help that comes with the second. */
export const neighbourStep = (state: FarmState, id: NeighbourId): { lines: readonly string[]; help: string | null } => {
  const step = bond(state.bonds[id]);
  return { lines: TALK[id].steps[step - 1] ?? [], help: step === 2 ? TALK[id].help : null };
};
export const neighbourHearts = (state: FarmState, id: NeighbourId): string => '♥'.repeat(bond(state.bonds[id])) + '♡'.repeat(BONDS.length - bond(state.bonds[id]));
export const presentLabel = (want: Wanted): string => `Biếu ${itemName(want).toLowerCase()}`;

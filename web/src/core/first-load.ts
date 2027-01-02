/** Models of things out of sight from the garden, and of what has to be bought or come by first. They are downloaded while the player is at the title. */
export const LATE_MODELS = ['sap-bat', 'xe-dap', 'thau-ca', 'pots', 'd-bong-giay', 'haystack', 'd-sen', 'd-non-bo', 'd-ban-da', 'd-long-den', 'mai', 'cong-la', 'melon-boat', 'cua', 'nam-rom', 'bong-sung', 'wicker_basket_01'];

const PATH = /^(\w+)[\w-]*\/([^/.]+)/;
/** What can follow once the garden is up: sounds, paintings, small pictures, far things, and everybody who does not live in the house; `cast` are those who do. */
export function canWait(path: string, cast: readonly string[]): boolean {
  const [, folder, name] = PATH.exec(path)!;
  if (['sound', 'portraits', 'story', 'items'].includes(folder)) return true;
  return folder === 'models' ? LATE_MODELS.includes(name) : folder === 'characters' && ![...cast, 'moves'].includes(name);
}

/** Private windows can refuse storage; the game still has to run there. */
export const store = {
  get(key: string): string | null { try { return localStorage.getItem(key); } catch { return null; } },
  set(key: string, value: string): boolean { try { localStorage.setItem(key, value); return true; } catch { return false; } },
  /** A switch that is off until somebody turns it on. */
  isOn: (key: string): boolean => store.get(key) === '1',
  turn(key: string, on: boolean): void { store.set(key, on ? '1' : '0'); },
};

export const KEY = {
  save: 've-lang/save', muted: 've-lang/muted', guide: 've-lang/guide', music: 've-lang/music',
  /** '1' once the player asked for light graphics. */
  plain: 've-lang/plain',
  /** How far this device had to be relieved last time (see quality.ts). */
  sharp: 've-lang/sharpness',
  /** How far the picture was turned down after the device ran out of graphics memory (0, 1 or 2), and when that was. */
  ease: 've-lang/eased',
} as const;

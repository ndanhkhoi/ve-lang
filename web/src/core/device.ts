/** Makes the page behave like a game on a phone: landscape only, full screen, no zooming or text selection. */

const touch = () => matchMedia('(pointer: coarse)').matches;
/**
 * The size every menu and button is drawn for; the whole set is then enlarged or shrunk to the screen. For fingers that is what
 * an iPhone leaves between its notch and its home bar, so that there a button keeps its true size. A mouse needs less.
 */
const DESIGN = { touch: { width: 720, height: 372, most: 1.4 }, mouse: { width: 844, height: 420, most: 2 } };
const SMALLEST_WINDOW = { width: 640, height: 360 };

/**
 * The size of the screen as it is laid out. An iPhone that is turned announces the change while it still gives the old numbers,
 * and says nothing when the new ones arrive; so the page is measured again and again instead of trusting the announcement.
 */
export const view = { width: innerWidth, height: innerHeight };
const followers: (() => void)[] = [];
let whole: HTMLElement | null = null;
let safe: HTMLElement;
let seen = '';
function measure(): void {
  const room = safe.getBoundingClientRect();
  const [width, height] = [whole!.offsetWidth, whole!.offsetHeight];
  const now = [width, height, room.left, room.top, room.width, room.height].join();
  if (now === seen || !width || !height) return;
  seen = now;
  Object.assign(view, { width, height });
  // Turning a phone can leave the page scrolled by the height of a bar that is no longer there.
  scrollTo(0, 0);
  for (const follow of followers) follow();
}
/** Calls back now, and whenever the screen has really changed. */
export function followScreen(follow: () => void): void {
  if (!whole) {
    whole = document.createElement('div');
    whole.style.cssText = 'position:fixed;inset:0;visibility:hidden;pointer-events:none;z-index:-1';
    safe = document.createElement('div');
    safe.style.cssText = 'position:absolute;inset:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
    whole.append(safe);
    document.body.append(whole);
    for (const type of ['resize', 'orientationchange', 'pageshow', 'focus']) addEventListener(type, measure);
    document.addEventListener('visibilitychange', measure);
    visualViewport?.addEventListener('resize', measure);
    setInterval(measure, 250);
    measure();
  }
  followers.push(follow);
  follow();
}

export type Blocked = 'rotate' | 'resize' | null;
export function blocked(): Blocked {
  if (touch()) return view.height > view.width ? 'rotate' : null;
  return view.width < SMALLEST_WINDOW.width || view.height < SMALLEST_WINDOW.height ? 'resize' : null;
}

/** Shows the "turn your phone" or "window too small" sheet, and tells the game when it has to wait. */
export function guardViewport(onBlocked: () => void): void {
  let last: Blocked = null;
  followScreen(() => {
    const now = blocked();
    document.body.dataset.blocked = now ?? '';
    if (now && now !== last) onBlocked();
    last = now;
  });
}

/** Scales the interface as one piece inside the safe area; the 3D view always fills the whole screen. */
export function scaleInterface(): void {
  const ui = document.querySelector<HTMLElement>('#ui')!;
  followScreen(() => {
    const room = safe.getBoundingClientRect();
    if (!room.width || !room.height) return;
    const design = DESIGN[touch() ? 'touch' : 'mouse'];
    const scale = Math.min(design.most, room.width / design.width, room.height / design.height);
    Object.assign(ui.style, {
      left: `${room.left}px`, top: `${room.top}px`, width: `${room.width / scale}px`, height: `${room.height / scale}px`, transform: `scale(${scale})`,
    });
    // How far the screen goes on beyond the safe area, for pictures that have to reach its very edge.
    const beyond = { left: room.left, top: room.top, right: view.width - room.right, bottom: view.height - room.bottom };
    for (const [side, gap] of Object.entries(beyond)) ui.style.setProperty(`--beyond-${side}`, `${-Math.ceil(gap / scale) - 1}px`);
    ui.dataset.scale = String(scale);
  });
}

export function feelNative(): void {
  const typing = (event: Event) => event.target instanceof HTMLInputElement;
  const stop = (event: Event) => event.preventDefault();
  for (const type of ['contextmenu', 'dragstart', 'gesturestart', 'gesturechange']) document.addEventListener(type, stop);
  document.addEventListener('selectstart', (event) => typing(event) || event.preventDefault());
  // iOS ignores user-scalable=no, so pinching and double tapping are stopped by hand.
  document.addEventListener('touchmove', (event) => {
    if (event.touches.length > 1 || !(event.target as Element).closest?.('.scrolls')) event.preventDefault();
  }, { passive: false });
  let last = 0;
  document.addEventListener('touchend', (event) => {
    const now = performance.now();
    if (now - last < 320 && !typing(event) && !(event.target as Element).closest?.('button')) event.preventDefault();
    last = now;
  }, { passive: false });
}

/** Full screen and locked sideways, where the browser allows it. Must be called from a tap. */
export async function enterFullscreen(): Promise<void> {
  if (!touch() || navigator.webdriver) return;
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
    await (screen.orientation as ScreenOrientation & { lock?: (way: string) => Promise<void> }).lock?.('landscape');
  } catch {
    // iPhones allow neither; the "turn your phone" sheet does the job there.
  }
}

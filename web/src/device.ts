/** Makes the page behave like a game on a phone: landscape only, full screen, no zooming or text selection. */

const touch = () => matchMedia('(pointer: coarse)').matches;
/** The size every menu and button is drawn for; the whole set is then enlarged or shrunk to the screen. */
const DESIGN = { width: 844, height: 420 };
const MAX_SCALE = 2;
const SMALLEST_WINDOW = { width: 640, height: 360 };

export type Blocked = 'rotate' | 'resize' | null;
export function blocked(): Blocked {
  if (touch()) return innerHeight > innerWidth ? 'rotate' : null;
  return innerWidth < SMALLEST_WINDOW.width || innerHeight < SMALLEST_WINDOW.height ? 'resize' : null;
}

/** Shows the "turn your phone" or "window too small" sheet, and tells the game when it has to wait. */
export function guardViewport(onBlocked: () => void): void {
  let last: Blocked = null;
  const check = () => {
    const now = blocked();
    document.body.dataset.blocked = now ?? '';
    if (now && now !== last) onBlocked();
    last = now;
  };
  addEventListener('resize', check);
  addEventListener('orientationchange', check);
  check();
}

/** Scales the interface as one piece inside the safe area; the 3D view always fills the whole screen. */
export function scaleInterface(): void {
  const ui = document.querySelector<HTMLElement>('#ui')!;
  const safe = document.createElement('div');
  safe.style.cssText = 'position:fixed;inset:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);visibility:hidden;pointer-events:none';
  document.body.append(safe);
  const apply = () => {
    const room = safe.getBoundingClientRect();
    if (!room.width || !room.height) return;
    const scale = Math.min(MAX_SCALE, room.width / DESIGN.width, room.height / DESIGN.height);
    Object.assign(ui.style, {
      left: `${room.left}px`, top: `${room.top}px`, width: `${room.width / scale}px`, height: `${room.height / scale}px`, transform: `scale(${scale})`,
    });
    ui.dataset.scale = String(scale);
  };
  new ResizeObserver(apply).observe(safe);
  addEventListener('resize', apply);
  visualViewport?.addEventListener('resize', apply);
  apply();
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

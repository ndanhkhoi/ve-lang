/** How far a finger may slip, in pixels, and still have meant the button it came down on. */
const SLIP = 26;
/** How long the browser's own click may trail behind the finger. */
const ECHO = 500;

/**
 * Presses buttons the moment a finger lifts. Left to the browser, a phone gives no click at all to a second finger while
 * the first one is steering, and drops the click when a thumb slips a little.
 */
export function pressWithAnyFinger(): void {
  const down = new Map<number, { button: HTMLButtonElement; x: number; y: number }>();
  let pressed = { at: -ECHO, x: 0, y: 0 };
  addEventListener('pointerdown', (event) => {
    const button = (event.target as Element).closest?.('button');
    if (event.pointerType !== 'mouse' && button) down.set(event.pointerId, { button, x: event.clientX, y: event.clientY });
  }, true);
  addEventListener('pointerup', (event) => {
    const start = down.get(event.pointerId);
    down.delete(event.pointerId);
    if (!start || start.button.disabled || !start.button.isConnected || Math.hypot(event.clientX - start.x, event.clientY - start.y) > SLIP) return;
    pressed = { at: performance.now(), x: start.x, y: start.y };
    start.button.click();
  }, true);
  // The list began to scroll: the finger was not pressing.
  addEventListener('pointercancel', (event) => down.delete(event.pointerId), true);
  // The browser's click for the same touch comes later, and would land on whatever has opened under the finger since.
  addEventListener('click', (event) => {
    if (!event.isTrusted || performance.now() - pressed.at > ECHO || Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > SLIP * 1.5) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
}

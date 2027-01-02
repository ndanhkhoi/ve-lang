import { view } from './device';
/** Keyboard, mouse and touch, turned into "walk this way", "look around" and single commands. */
export class Input {
  /** -1..1 on each axis; y is away from the camera. */
  move = { x: 0, y: 0 };
  running = false;
  private keys = new Set<string>();
  private stick: { id: number; x: number; y: number } | null = null;
  private look: { id: number; x: number; y: number } | null = null;
  enabled = false;

  constructor(canvas: HTMLElement, private on: {
    act(): void; pick(index: number): void; bag(): void; map(): void; close(): void; look(dx: number, dy: number): void; zoom(amount: number): void;
    stick(at: { x: number; y: number; dx: number; dy: number } | null): void;
  }) {
    addEventListener('keydown', (event) => {
      if (!this.enabled || event.ctrlKey || event.metaKey || event.altKey || event.target instanceof HTMLInputElement) return;
      if (event.code.startsWith('Arrow') || event.code === 'Space') event.preventDefault();
      if (event.repeat) return;
      this.keys.add(event.code);
      // On a focused button, Enter and Space already press that button.
      if (event.code === 'KeyE' || (event.code === 'Space' && !(event.target instanceof HTMLButtonElement))) on.act();
      if (event.code === 'KeyB') on.bag();
      if (event.code === 'KeyM') on.map();
      if (event.code === 'Escape') on.close();
      const digit = /^(?:Digit|Numpad)([1-9])$/.exec(event.code);
      if (digit) on.pick(Number(digit[1]) - 1);
      this.readKeys();
    });
    addEventListener('keyup', (event) => { this.keys.delete(event.code); if (!this.stick) this.readKeys(); });
    addEventListener('blur', () => this.release());
    canvas.addEventListener('pointerdown', (event) => {
      if (!this.enabled) return;
      canvas.setPointerCapture(event.pointerId);
      const at = { id: event.pointerId, x: event.clientX, y: event.clientY };
      if (event.pointerType !== 'mouse' && !this.stick && event.clientX < view.width * 0.5) {
        this.stick = at;
        on.stick({ ...at, dx: 0, dy: 0 });
      } else this.look ??= at;
    });
    canvas.addEventListener('pointermove', (event) => {
      if (this.stick?.id === event.pointerId) {
        const dx = (event.clientX - this.stick.x) / 52;
        const dy = (event.clientY - this.stick.y) / 52;
        const far = Math.max(1, Math.hypot(dx, dy));
        const size = Math.hypot(dx, dy) / far;
        this.move = size < 0.18 ? { x: 0, y: 0 } : { x: dx / far, y: -dy / far };
        this.running = size > 0.92;
        on.stick({ ...this.stick, dx: dx / far, dy: dy / far });
      } else if (this.look?.id === event.pointerId) {
        on.look(event.clientX - this.look.x, event.clientY - this.look.y);
        this.look.x = event.clientX;
        this.look.y = event.clientY;
      }
    });
    for (const type of ['pointerup', 'pointercancel'] as const) {
      canvas.addEventListener(type, (event) => {
        if (this.look?.id === event.pointerId) this.look = null;
        if (this.stick?.id === event.pointerId) this.dropStick();
      });
    }
    canvas.addEventListener('wheel', (event) => { event.preventDefault(); on.zoom(event.deltaY); }, { passive: false });
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  /** Lets go of everything, so nobody keeps walking while a talk is open. */
  /** The key that does the work is held down. */
  get working(): boolean { return this.keys.has('KeyE'); }

  release(): void {
    this.keys.clear();
    this.look = null;
    this.dropStick();
  }

  private dropStick(): void {
    this.stick = null;
    this.on.stick(null);
    this.readKeys();
  }

  private readKeys(): void {
    const down = (...codes: string[]) => (codes.some((code) => this.keys.has(code)) ? 1 : 0);
    this.move = { x: down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft'), y: down('KeyW', 'ArrowUp') - down('KeyS', 'ArrowDown') };
    this.running = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }
}

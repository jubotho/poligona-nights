export type Action =
  | 'up' | 'down' | 'left' | 'right' | 'action' | 'interact' | 'reload'
  | 'map' | 'time' | 'mute' | 'pause' | 'confirm' | 'horn';

/** Rebindable: change the key codes here. */
export const KEY_BINDINGS: Record<Action, string[]> = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  action: ['Space'],
  interact: ['KeyF', 'KeyE'],
  reload: ['KeyR'],
  map: ['Tab'],
  time: ['KeyT'],
  mute: ['KeyM'],
  pause: ['Escape', 'KeyP'],
  confirm: ['Enter', 'NumpadEnter'],
  horn: ['KeyH'],
};

const PREVENT = new Set(['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Escape']);

/**
 * Keyboard + mouse state. "Held" state is read by the fixed-step simulation;
 * "pressed" edges are consumed once per rendered frame (see Game.frameInput).
 */
export class InputManager {
  readonly mouse = { x: 0, y: 0, down: false, pressed: false, released: false, rightDown: false, wheel: 0, moved: false, dx: 0, dy: 0 };
  /** The pointer was locked and got released (Esc, alt-tab): once, until `endFrame`. */
  lockLost = false;
  private held = new Set<string>();
  private edges = new Set<string>();
  private gestureCbs: (() => void)[] = [];
  private gestured = false;

  constructor(private readonly target: HTMLCanvasElement) {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    target.addEventListener('mousemove', this.onMouseMove);
    target.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    target.addEventListener('wheel', this.onWheel, { passive: false });
    target.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      if (!this.pointerLocked) this.lockLost = true;
    });
  }

  /** The mouse is captured: it turns the view instead of moving a cursor. */
  get pointerLocked(): boolean {
    return typeof document !== 'undefined' && document.pointerLockElement === this.target;
  }
  lockPointer(): void {
    if (this.pointerLocked || !this.target.requestPointerLock) return;
    try {
      // a promise in newer browsers: a refusal (no user gesture, headless) is not an error here
      const r = this.target.requestPointerLock() as unknown;
      if (r instanceof Promise) r.catch(() => {});
    } catch {
      /* not allowed right now */
    }
  }
  unlockPointer(): void {
    if (this.pointerLocked) document.exitPointerLock();
  }

  /** Runs once, on the first key press or click (used to unlock Web Audio). */
  onFirstGesture(cb: () => void): void {
    if (this.gestured) cb();
    else this.gestureCbs.push(cb);
  }
  private gesture(): void {
    if (this.gestured) return;
    this.gestured = true;
    for (const cb of this.gestureCbs) cb();
    this.gestureCbs.length = 0;
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (PREVENT.has(e.code)) e.preventDefault();
    this.gesture();
    if (!e.repeat) this.edges.add(e.code);
    this.held.add(e.code);
  };
  private onKeyUp = (e: KeyboardEvent): void => {
    this.held.delete(e.code);
  };
  private onBlur = (): void => {
    this.held.clear();
    this.mouse.down = false;
    this.mouse.rightDown = false;
  };
  private updateMouse(e: MouseEvent): void {
    const r = this.target.getBoundingClientRect();
    this.mouse.x = e.clientX - r.left;
    this.mouse.y = e.clientY - r.top;
  }
  private onMouseMove = (e: MouseEvent): void => {
    if (this.pointerLocked) {
      this.mouse.dx += e.movementX;
      this.mouse.dy += e.movementY;
    } else this.updateMouse(e);
    this.mouse.moved = true;
  };
  private onMouseDown = (e: MouseEvent): void => {
    if (!this.pointerLocked) this.updateMouse(e);
    this.gesture();
    if (e.button === 0) {
      this.mouse.down = true;
      this.mouse.pressed = true;
    } else if (e.button === 2) this.mouse.rightDown = true;
  };
  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.mouse.down = false;
      this.mouse.released = true;
    } else if (e.button === 2) this.mouse.rightDown = false;
  };
  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.mouse.wheel += Math.sign(e.deltaY);
  };

  isDown(action: Action): boolean {
    for (const code of KEY_BINDINGS[action]) if (this.held.has(code)) return true;
    return false;
  }
  /** True once per key press (until `endFrame`). */
  pressed(action: Action): boolean {
    for (const code of KEY_BINDINGS[action]) if (this.edges.has(code)) return true;
    return false;
  }
  codePressed(code: string): boolean {
    return this.edges.has(code);
  }
  /** Number row / numpad digit pressed this frame (1–9), or 0. */
  digitPressed(): number {
    for (let d = 1; d <= 9; d++) if (this.edges.has(`Digit${d}`) || this.edges.has(`Numpad${d}`)) return d;
    return 0;
  }
  anyPressed(): boolean {
    return this.edges.size > 0 || this.mouse.pressed;
  }
  /** A UI element handled the click: do not let it also fire the weapon. */
  consumeClick(): void {
    this.mouse.pressed = false;
    this.mouse.down = false;
  }
  endFrame(): void {
    this.edges.clear();
    this.mouse.pressed = false;
    this.mouse.released = false;
    this.mouse.wheel = 0;
    this.mouse.moved = false;
    this.mouse.dx = 0;
    this.mouse.dy = 0;
    this.lockLost = false;
  }
}

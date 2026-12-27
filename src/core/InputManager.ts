import { LOOK_SENSITIVITY } from '../data/views';
import { TOUCH_FIRST, enterFullscreen, screenOn } from './Device';
import { TouchInput } from './TouchInput';

export type Action =
  | 'up' | 'down' | 'left' | 'right' | 'action' | 'interact' | 'run'
  | 'map' | 'time' | 'mute' | 'pause' | 'confirm' | 'horn' | 'photo' | 'shutter' | 'spray' | 'fire' | 'arm' | 'warm' | 'radio' | 'diag' | 'help'
  | 'inventory' | 'eat';

/** Rebindable: change the key codes here. */
export const KEY_BINDINGS: Record<Action, string[]> = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  action: ['Space'],
  run: ['ShiftLeft', 'ShiftRight'],
  interact: ['KeyF', 'KeyE'],
  map: ['Tab'],
  time: ['KeyT'],
  mute: ['KeyM'],
  pause: ['Escape', 'KeyP'],
  confirm: ['Enter', 'NumpadEnter'],
  horn: ['KeyH'],
  /** Photo mode, in and out. */
  photo: ['KeyC'],
  /** In photo mode: take the picture. */
  shutter: ['Space', 'Enter', 'NumpadEnter'],
  /** A fire engine's water cannon, held (`Mouse0`: the left button, while the mouse is captured). */
  spray: ['Mouse0', 'KeyR'],
  /** On foot: throw a snowball, fire the frost blaster in hand (held; the same buttons as the cannon). */
  fire: ['Mouse0', 'KeyR'],
  /** On foot: the next thrower of frost in hand. */
  arm: ['KeyQ'],
  /** At the wheel: the radio's next station (on foot the same key is `arm`). */
  radio: ['KeyQ'],
  /** A cup of hot cocoa: thaws you at once. */
  warm: ['KeyG'],
  /** Eat what helps now of what they carry (`game/Eating.ts`). */
  eat: ['KeyX'],
  /** The diagnostics panel, on and off (a phone: pause → ДАННИ). */
  diag: ['F3'],
  /** The hints: every key, the main ones, none (`HINT_LEVELS`; a phone: pause → ПОДСКАЗКИ). */
  help: ['KeyK', 'F1'],
  /** The inventory, open and shut (a phone: the bag under ❚❚). */
  inventory: ['KeyI'],
};

/** The mouse's capture is not asked for again this long (ms) after it was, unless the browser has answered. */
const LOCK_ASK_MS = 1000;

const PREVENT = new Set(['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Escape', 'F1', 'F3']);

/**
 * The player's commands, from whatever device gives them. The keyboard and the mouse
 * are read here; other sources (the on-screen controls of a phone, later a pad or a
 * network peer) feed the same commands through `hold`, `tap`, `stick`, `turn` and
 * `zoom`, so the game never asks which device it was. "Held" state is read by the
 * fixed-step simulation; "pressed" edges and the per-frame amounts (`turn`, `zoom`)
 * are consumed once per rendered frame and cleared by `endFrame`.
 */
export class InputManager {
  readonly mouse = { x: 0, y: 0, down: false, pressed: false, released: false, rightDown: false, wheel: 0, moved: false };
  /** A finger is the main pointer (src/core/Device.ts): on-screen controls, the phone view. A server's player: as their browser said. */
  readonly touch: boolean;
  /** The fingers on the screen (made into commands by game/TouchControls.ts); null on a computer. */
  readonly touches: TouchInput | null;
  /** A stick, -1..1 (x to the right, y towards the player): walking, and x steers a car; zero when unused. */
  readonly stick = { x: 0, y: 0 };
  /** How far the view was turned this frame, radians (the captured mouse, a finger's drag). */
  readonly turn = { yaw: 0, pitch: 0 };
  /** The map was zoomed by this factor this frame (the wheel, a pinch); 1 = not at all. */
  zoom = 1;
  /** The pointer was locked and got released (Esc, alt-tab): once, until `endFrame`. */
  lockLost = false;
  /** When the capture was last asked for (`performance.now()`), until the browser answers. */
  private lockAsked = -Infinity;
  private held = new Set<string>();
  private edges = new Set<string>();
  private virtualHeld = new Set<Action>();
  private virtualEdges = new Set<Action>();
  private gestureCbs: (() => void)[] = [];
  private gestured = false;
  /**
   * Playing on a phone: fill the screen at every lifted finger while the page does not
   * (browsers allow it only right after a gesture; swiping out of it lets the bar back).
   */
  private fullscreenWanted = false;
  /** Playing on a phone: the screen must not dim (taken at the next lifted finger). */
  private awake = false;

  /**
   * `target` is the canvas the keyboard, mouse and fingers are read from; null for an
   * input with no device of its own (a server's player, a network peer, a test), fed
   * only through `hold`, `tap`, `stick`, `turn` and `zoom`; `touch`, whether that player
   * plays by fingers (the words they are told name buttons, not keys).
   */
  constructor(
    private readonly target: HTMLCanvasElement | null,
    touch = TOUCH_FIRST,
  ) {
    this.touch = target ? TOUCH_FIRST : touch;
    if (!target) {
      this.touches = null;
      return;
    }
    this.touches = this.touch
      ? new TouchInput(target, () => {
          this.gesture();
          if (this.awake) screenOn(true);
          if (this.fullscreenWanted) enterFullscreen();
        })
      : null;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    // a hidden or covered page gets no key-up and no lifted finger: nothing stays held
    window.addEventListener('pagehide', this.onBlur);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.onBlur();
    });
    target.addEventListener('mousemove', this.onMouseMove);
    target.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    target.addEventListener('wheel', this.onWheel, { passive: false });
    target.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => {
      this.lockAsked = -Infinity;
      if (!this.pointerLocked) this.lockLost = true;
    });
    document.addEventListener('pointerlockerror', () => {
      this.lockAsked = -Infinity;
    });
  }

  /** The mouse is captured: it turns the view instead of moving a cursor. */
  get pointerLocked(): boolean {
    return this.target !== null && typeof document !== 'undefined' && document.pointerLockElement === this.target;
  }
  /** Play starts: capture the mouse, or on a phone fill the screen. */
  lockPointer(): void {
    if (this.touch) {
      this.fullscreenWanted = true;
      return;
    }
    if (!this.target || this.pointerLocked || !this.target.requestPointerLock) return;
    // asked once: a second request while the first is on its way makes the browser drop both,
    // which is told here as the capture lost, and the game would pause as on Esc
    const now = performance.now();
    if (now - this.lockAsked < LOCK_ASK_MS) return;
    this.lockAsked = now;
    try {
      // a promise in newer browsers: a refusal (no user gesture, headless) is not an error here
      const r = this.target.requestPointerLock() as unknown;
      if (r instanceof Promise) r.catch(() => {});
    } catch {
      /* not allowed right now */
    }
  }
  /** On a phone, fill the screen now: call it only while handling a tap (a gesture). */
  fillScreen(): void {
    if (this.touch && this.target) enterFullscreen();
  }
  /** While playing on a phone the screen stays on; in menus and paused it may dim again. */
  keepAwake(on: boolean): void {
    if (on === this.awake) return;
    this.awake = on;
    if (!on) screenOn(false);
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
    // macOS gives no key-up for a key let go while Cmd is down: W would drive on by itself
    if (e.key === 'Meta') this.held.clear();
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
    this.touches?.liftAll();
  };
  private updateMouse(e: MouseEvent): void {
    const r = this.target!.getBoundingClientRect();
    this.mouse.x = e.clientX - r.left;
    this.mouse.y = e.clientY - r.top;
  }
  private onMouseMove = (e: MouseEvent): void => {
    if (this.pointerLocked) {
      this.turn.yaw += e.movementX * LOOK_SENSITIVITY;
      this.turn.pitch -= e.movementY * LOOK_SENSITIVITY;
    } else this.updateMouse(e);
    this.mouse.moved = true;
  };
  private onMouseDown = (e: MouseEvent): void => {
    if (!this.pointerLocked) this.updateMouse(e);
    this.gesture();
    if (e.button === 0) {
      this.mouse.down = true;
      this.mouse.pressed = true;
      // the captured mouse's button is held like a key
      if (this.pointerLocked) this.held.add('Mouse0');
    } else if (e.button === 2) this.mouse.rightDown = true;
  };
  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.mouse.down = false;
      this.mouse.released = true;
      this.held.delete('Mouse0');
    } else if (e.button === 2) this.mouse.rightDown = false;
  };
  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.mouse.wheel += Math.sign(e.deltaY);
    this.zoom = e.deltaY < 0 ? 1.2 : 1 / 1.2;
  };

  /** Another source holds an action down (or lets it go), like a key. */
  hold(action: Action, on = true): void {
    if (on) this.virtualHeld.add(action);
    else this.virtualHeld.delete(action);
  }
  /** Another source presses an action once, like a key press. */
  tap(action: Action): void {
    this.virtualEdges.add(action);
  }
  /** Let go of everything other sources hold (they hold again what is still pressed). */
  releaseHeld(): void {
    this.virtualHeld.clear();
  }

  isDown(action: Action): boolean {
    if (this.virtualHeld.has(action)) return true;
    for (const code of KEY_BINDINGS[action]) if (this.held.has(code)) return true;
    return false;
  }
  /** True once per key press (until `endFrame`). */
  pressed(action: Action): boolean {
    if (this.virtualEdges.has(action)) return true;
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
    return this.edges.size > 0 || this.virtualEdges.size > 0 || this.mouse.pressed;
  }
  /** A UI element handled the click: do not let the game see it too. */
  consumeClick(): void {
    this.mouse.pressed = false;
    this.mouse.down = false;
  }
  endFrame(): void {
    this.edges.clear();
    this.virtualEdges.clear();
    this.touches?.endFrame();
    this.turn.yaw = this.turn.pitch = 0;
    this.zoom = 1;
    this.mouse.pressed = false;
    this.mouse.released = false;
    this.mouse.wheel = 0;
    this.mouse.moved = false;
    this.lockLost = false;
  }
}

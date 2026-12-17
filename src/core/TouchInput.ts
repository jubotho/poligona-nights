/**
 * The fingers on the screen, as they are: where each one landed, where it is now and
 * where it was last frame. What a finger means (a button, the stick, turning the view)
 * is decided by `game/TouchControls.ts`, which writes it into `owner`. Only created on
 * a touch device; the page itself never scrolls or zooms under a finger.
 */
export interface Finger {
  id: number;
  /** Now, CSS pixels. */
  x: number;
  y: number;
  /** Where it landed. */
  x0: number;
  y0: number;
  /** Where it was at the end of the last frame. */
  px: number;
  py: number;
  /** Landed since the last frame. */
  isNew: boolean;
  /** Lifted since the last frame (dropped at `endFrame`). */
  up: boolean;
  /** What the game made of it (set by TouchControls). */
  owner: string;
  /**
   * Run as it lifts, while the browser still counts the lift as the player's gesture (what
   * may only be asked for from one: a sensor, the full screen).
   */
  lifted?: () => void;
}

export class TouchInput {
  readonly fingers = new Map<number, Finger>();

  constructor(
    target: HTMLElement,
    /** Runs on every lifted finger: browsers count that as a user gesture (sound, full screen). */
    private readonly onLift: () => void,
  ) {
    const opts = { passive: false };
    target.addEventListener('touchstart', this.onStart, opts);
    target.addEventListener('touchmove', this.onMove, opts);
    target.addEventListener('touchend', this.onEnd, opts);
    target.addEventListener('touchcancel', this.onEnd, opts);
  }

  private pos(t: Touch): { x: number; y: number } {
    const r = (t.target as HTMLElement).getBoundingClientRect?.() ?? { left: 0, top: 0 };
    return { x: t.clientX - r.left, y: t.clientY - r.top };
  }

  private onStart = (e: TouchEvent): void => {
    if (e.cancelable) e.preventDefault();
    // a finger the browser no longer lists was lifted without telling (a system gesture
    // took it, the page was covered): it would hold its button down for good
    const live = new Set(Array.from(e.touches, (t) => t.identifier));
    for (const f of this.fingers.values()) if (!live.has(f.id)) f.up = true;
    for (const t of Array.from(e.changedTouches)) {
      const { x, y } = this.pos(t);
      this.fingers.set(t.identifier, { id: t.identifier, x, y, x0: x, y0: y, px: x, py: y, isNew: true, up: false, owner: '' });
    }
  };
  private onMove = (e: TouchEvent): void => {
    if (e.cancelable) e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      const f = this.fingers.get(t.identifier);
      if (!f) continue;
      const { x, y } = this.pos(t);
      f.x = x;
      f.y = y;
    }
  };
  private onEnd = (e: TouchEvent): void => {
    if (e.cancelable) e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      const f = this.fingers.get(t.identifier);
      if (!f) continue;
      f.up = true;
      if (e.type === 'touchend') f.lifted?.();
    }
    this.onLift();
  };

  /** Every finger counts as lifted (the page was hidden or covered: no lift will come). */
  liftAll(): void {
    for (const f of this.fingers.values()) f.up = true;
  }

  /** Lifted fingers go; the rest remember where they are. */
  endFrame(): void {
    for (const f of this.fingers.values()) {
      if (f.up) this.fingers.delete(f.id);
      else {
        f.isNew = false;
        f.px = f.x;
        f.py = f.y;
      }
    }
  }
}

import { TOUCH_TILT } from '../data/phone';

const RAD = Math.PI / 180;

/**
 * How far a phone is turned like a steering wheel (radians, to the right positive), from
 * what its orientation sensor says: `beta` and `gamma` (degrees, the browser's
 * `deviceorientation`) and how the page is turned on the screen (`screenAngle`, degrees).
 * It is the angle between "up" in the world and "up" on the screen, measured in the
 * screen's plane; null when the phone lies too flat for that to mean anything.
 */
export function rollOf(beta: number, gamma: number, screenAngle: number): number | null {
  const b = beta * RAD,
    g = gamma * RAD,
    a = screenAngle * RAD;
  // which way is up, in the device's own frame (x to its right edge, y to its top edge)
  const ux = -Math.sin(g) * Math.cos(b),
    uy = Math.sin(b);
  // the same, across and up the screen as the page is turned on it
  const right = ux * Math.cos(a) - uy * Math.sin(a),
    up = ux * Math.sin(a) + uy * Math.cos(a);
  if (Math.hypot(right, up) < TOUCH_TILT.flat) return null;
  return -Math.atan2(right, up);
}

/** A roll as steering, -1..1: nothing inside the dead zone, full lock at `TOUCH_TILT.lock`. */
export function steerOf(roll: number): number {
  const deg = roll / RAD;
  const past = Math.max(0, Math.abs(deg) - TOUCH_TILT.dead) / (TOUCH_TILT.lock - TOUCH_TILT.dead);
  return Math.sign(deg) * Math.min(1, past);
}

const KEY = 'poligona.tilt';

/**
 * Steering by turning the phone like a wheel (the player's choice, kept in the browser).
 * The sensor may only be asked for from a gesture (an iPhone asks the player), so
 * `gesture()` is called at every lifted finger and starts listening when it is wanted.
 */
export class Tilt {
  /** The browser has the sensor's events at all. */
  readonly available = typeof window !== 'undefined' && 'DeviceOrientationEvent' in window;
  /** The player wants it. */
  on = false;
  /** The steering it gives now, -1..1 (0 with no reading). */
  steer = 0;
  private state: 'off' | 'asking' | 'waiting' | 'live' | 'failed' = 'off';
  private since = 0;

  constructor() {
    try {
      this.on = this.available && localStorage.getItem(KEY) === '1';
    } catch {
      /* storage is off: the buttons steer */
    }
  }

  set(on: boolean): void {
    this.on = on && this.available;
    try {
      localStorage.setItem(KEY, this.on ? '1' : '0');
    } catch {
      /* not kept */
    }
    if (this.on) {
      // where nobody has to be asked (Android), it listens at once; an iPhone waits for `gesture`
      if (this.state === 'off' && !this.mustAsk()) this.listen();
      return;
    }
    if (this.state !== 'off') window.removeEventListener('deviceorientation', this.onTilt);
    this.state = 'off';
    this.steer = 0;
  }

  /** Call while a gesture is being handled. */
  gesture(): void {
    if (!this.on || this.state !== 'off') return;
    const ask = this.mustAsk();
    if (!ask) {
      this.listen();
      return;
    }
    this.state = 'asking';
    ask.call(DeviceOrientationEvent).then(
      (answer) => {
        if (!this.on) this.state = 'off';
        else if (answer === 'granted') this.listen();
        else this.state = 'failed';
      },
      () => (this.state = this.on ? 'failed' : 'off'),
    );
  }

  /** It was wanted and cannot be had: the player said no, or the sensor stays silent. */
  failed(): boolean {
    if (this.state === 'waiting' && performance.now() - this.since > TOUCH_TILT.silentAfter * 1000) this.state = 'failed';
    return this.state === 'failed';
  }

  /** An iPhone's way to ask its player for the sensor; nothing elsewhere. */
  private mustAsk(): (() => Promise<string>) | null {
    const ask = (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }).requestPermission;
    return typeof ask === 'function' ? ask : null;
  }

  private listen(): void {
    this.state = 'waiting';
    this.since = performance.now();
    window.addEventListener('deviceorientation', this.onTilt);
  }

  private onTilt = (e: DeviceOrientationEvent): void => {
    if (e.beta === null || e.gamma === null) return;
    this.state = 'live';
    const o = window as Window & { orientation?: number };
    const roll = rollOf(e.beta, e.gamma, screen.orientation?.angle ?? o.orientation ?? 0);
    const want = roll === null ? 0 : steerOf(roll);
    this.steer += (want - this.steer) * TOUCH_TILT.smooth;
  };
}

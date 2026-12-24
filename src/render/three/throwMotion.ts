import { clamp01 } from '../../core/math';

/**
 * How a person holds and throws what is in their hand: numbers only, in the body's own
 * frame (forward, up from the feet, to the right; metres of a life-size person). The arm
 * is carried half bent with the thing in the palm; for a throw it swings down and back,
 * cocks behind the head with the chest turned away and the other arm out in front, then
 * the front foot steps, the hips and the chest come round, the elbow leads and the hand
 * whips over, lets go in front of the head and falls across the body. `throwBody.ts` puts
 * it on a real body, `personModel.ts` on the boxes. View only: when a shot is fired is the
 * simulation's (`game/Arsenal.ts`).
 */

type V3 = readonly [number, number, number];

/** One moment of a movement; left out: as in `REST`. */
interface Key {
  /** The throwing hand: where its wrist is, the way its fingers point, the way its palm faces, the way the elbow bends. */
  hand: V3;
  fingers: V3;
  palm: V3;
  elbow: V3;
  /** How much of it is ours (0: the arm hangs and swings as the clip has it). */
  hold: number;
  /** The other hand, and how much of it is ours. */
  other: V3;
  otherHold: number;
  /** The chest turned to the right and bent forward (radians), over the hips. */
  twist: number;
  lean: number;
  /** The hips moved forward and up; the front (left) foot stepped forward and lifted. Only of someone standing. */
  hips: number;
  sink: number;
  step: number;
  lift: number;
}

const REST: Key = {
  hand: [0.3, 1.04, 0.33], fingers: [0.95, 0.12, -0.15], palm: [-0.1, 1, -0.25], elbow: [-0.5, -0.7, 0.35], hold: 1,
  other: [0.15, 0.95, -0.3], otherHold: 0, twist: 0, lean: 0, hips: 0, sink: 0, step: 0, lift: 0,
};
/** Nothing in the hand: the arm is the clip's. */
const EMPTY: Key = { ...REST, hold: 0 };
/** A blaster held out where they look. */
const LEVEL: Key = { ...REST, hand: [0.46, 1.36, 0.17], fingers: [1, 0, 0], palm: [0, 0.05, -1], elbow: [-0.2, -0.9, 0.35], twist: 0.12 };
/** Through the hero's own eyes the hand is carried higher, or it would never be seen. */
const EYES = { carry: { ...REST, hand: [0.46, 1.4, 0.3] as V3 }, level: { ...LEVEL, hand: [0.46, 1.36, 0.27] as V3, twist: 0 } };

const COCKED: Key = {
  hand: [-0.24, 1.66, 0.4], fingers: [-0.75, 0.65, 0.1], palm: [0.5, 0.8, 0], elbow: [-0.35, -0.15, 1], hold: 1,
  other: [0.62, 1.4, -0.1], otherHold: 0.95, twist: 0.75, lean: -0.14, hips: -0.09, sink: -0.02, step: 0.1, lift: 0.12,
};
/** The arm going back: 0 as it is carried, 1 cocked. */
const WIND: [number, Key][] = [
  [0, REST],
  [0.34, { ...REST, hand: [0.02, 0.92, 0.42], fingers: [0.2, -0.9, 0.2], palm: [0.5, 0.2, -0.8], elbow: [-0.9, 0, 0.4], other: [0.38, 1.16, -0.2], otherHold: 0.7, twist: 0.35, lean: 0.03, hips: -0.04, lift: 0.04 }],
  [0.68, { ...COCKED, hand: [-0.36, 1.28, 0.5], fingers: [-0.8, 0.1, 0.3], palm: [0.1, 0.9, -0.2], elbow: [-0.4, 0.1, 1], twist: 0.65, lean: -0.08, step: 0.04 }],
  [1, COCKED],
];
/** Seconds from the arm coming forward until the ball leaves the hand. */
export const LETS_GO = 0.085;
/** The arm coming forward and through (seconds). */
const THROW: [number, Key][] = [
  [0, COCKED],
  [0.045, { ...COCKED, hand: [-0.06, 1.8, 0.36], fingers: [-0.55, 0.8, 0], palm: [0.75, 0.6, 0], elbow: [0.6, 0.15, 0.8], other: [0.4, 1.18, -0.3], twist: 0.1, lean: 0.06, hips: 0.03, sink: -0.04, step: 0.3, lift: 0.03 }],
  [LETS_GO, { ...COCKED, hand: [0.42, 1.74, 0.16], fingers: [0.4, 0.9, 0], palm: [0.95, -0.35, 0], elbow: [0.1, -0.5, 0.85], other: [0.1, 1.02, -0.36], twist: -0.35, lean: 0.24, hips: 0.12, sink: -0.06, step: 0.32, lift: 0 }],
  [0.15, { ...COCKED, hand: [0.54, 1.3, -0.04], fingers: [0.75, -0.6, -0.2], palm: [-0.1, -0.8, -0.5], elbow: [0, -0.4, 0.9], other: [-0.06, 0.98, -0.38], twist: -0.6, lean: 0.36, hips: 0.15, sink: -0.08, step: 0.32, lift: 0 }],
  [0.27, { ...COCKED, hand: [0.32, 0.88, -0.14], fingers: [0.45, -0.85, -0.3], palm: [-0.6, -0.3, -0.7], elbow: [0.1, 0, 1], other: [-0.1, 0.98, -0.36], otherHold: 0.6, twist: -0.62, lean: 0.38, hips: 0.14, sink: -0.07, step: 0.32, lift: 0 }],
  [0.5, { ...REST, hand: [0.24, 0.84, 0.2], fingers: [0.6, -0.7, 0], palm: [0.2, 0.3, -0.9], elbow: [-0.4, -0.3, 0.8], otherHold: 0.2, twist: -0.15, lean: 0.14, hips: 0.05, sink: -0.02, step: 0.16, lift: 0.06 }],
  [0.72, REST],
];
/** The throw is over, and when in it the next ball may show in the hand (seconds). */
const OVER = 0.72;
const NEXT_BALL = 0.42;

/** A pose as one row of numbers, so poses blend. */
type Row = number[];
const row = (k: Key): Row => [...k.hand, ...k.fingers, ...k.palm, ...k.elbow, k.hold, ...k.other, k.otherHold, k.twist, k.lean, k.hips, k.sink, k.step, k.lift];
/** Where each number of a pose is. */
export const AT = { hand: 0, fingers: 3, palm: 6, elbow: 9, hold: 12, other: 13, otherHold: 16, twist: 17, lean: 18, hips: 19, sink: 20, step: 21, lift: 22 } as const;

interface Track {
  t: number[];
  rows: Row[];
}
const track = (keys: [number, Key][]): Track => ({ t: keys.map((k) => k[0]), rows: keys.map((k) => row(k[1])) });
const TRACKS = { wind: track(WIND), throw: track(THROW) };
const STILL = { empty: row(EMPTY), carry: row(REST), level: row(LEVEL), carryEyes: row(EYES.carry), levelEyes: row(EYES.level) };

/** A movement at `t`, smooth through its keys (each key's speed is the slope between its neighbours). */
function sample({ t: ts, rows }: Track, t: number, out: Row): void {
  let i = 0;
  while (i < ts.length - 2 && t > ts[i + 1]!) i++;
  const t0 = ts[i]!,
    h = ts[i + 1]! - t0;
  const u = clamp01((t - t0) / h),
    a = rows[i]!,
    b = rows[i + 1]!;
  const before = rows[i - 1],
    after = rows[i + 2];
  const u2 = u * u,
    u3 = u2 * u;
  for (let k = 0; k < a.length; k++) {
    const ma = before ? ((b[k]! - before[k]!) / (ts[i + 1]! - ts[i - 1]!)) * h : 0,
      mb = after ? ((after[k]! - a[k]!) / (ts[i + 2]! - t0)) * h : 0;
    out[k] = (2 * u3 - 3 * u2 + 1) * a[k]! + (u3 - 2 * u2 + u) * ma + (3 * u2 - 2 * u3) * b[k]! + (u3 - u2) * mb;
  }
}

/** What someone's hand is asked this frame. */
export interface Asked {
  /** `throw`: a ball is thrown by the arm; `blast`: a blaster is held out; `none`: what was held is put away. */
  kind: 'throw' | 'blast' | 'none';
  /** There is one in the hand to throw. */
  loaded: boolean;
  /** They want to throw now (the trigger), and whether holding it keeps throwing (else once a press). */
  fire: boolean;
  auto: boolean;
  /** A shot of theirs was just fired. */
  shot: boolean;
  /** Seconds the arm has to go back (`ThrowerDef.windup`). */
  windup: number;
  /** Seconds after a shot in which the arm does not go back: a throw asked for then would never come. */
  pause: number;
  /** Seen through their own eyes. */
  eyes: boolean;
}

/** A trigger held this long with the arm back and nothing thrown is let go of (the server had its reasons). */
const GIVE_UP = 0.7;

/** One person's arm: what it is doing and its pose now. */
export class ThrowMotion {
  /** The pose now (`AT` says what is where). */
  readonly pose: Row = [...STILL.empty];
  /** How large the ball in the hand is, 0..1 (0: none; thrown, it is the shot itself until it leaves the hand). */
  ball = 0;
  /** A blaster's kick, 1 just after a shot. */
  kick = 0;
  private act: 'still' | 'wind' | 'throw' = 'still';
  private t = 0;
  private from: Row = [...STILL.empty];
  private readonly to: Row = [...STILL.empty];
  /** Seconds the pose takes to go from what it was to the movement it is in now. */
  private blend = 0.2;
  private held: Row = STILL.empty;
  private wasFiring = false;
  /** Seconds since their last shot. */
  private since = Infinity;

  /** The arm holds something up (not hanging, nor nearly so). */
  get up(): boolean {
    return this.pose[AT.hold]! > 0.3;
  }

  /** Seconds till the ball leaves the hand; 0 once it has (or nothing is being thrown). */
  get letsGoIn(): number {
    return this.act === 'throw' ? Math.max(0, LETS_GO - this.t) : 0;
  }

  update(dt: number, a: Asked): void {
    this.t += dt;
    this.since = a.shot ? 0 : this.since + dt;
    const go = a.fire && a.loaded && this.since > a.pause && (a.auto || !this.wasFiring);
    this.kick = Math.max(0, this.kick - dt * 6);
    if (a.kind === 'none') {
      this.rest(STILL.empty);
      this.ball = 0;
    } else if (a.kind === 'blast') {
      if (a.shot) this.kick = 1;
      this.rest(a.eyes ? STILL.levelEyes : STILL.level);
      this.ball = 0;
    } else {
      if (a.shot) this.go('throw', this.act === 'wind' ? 0.02 : 0.07);
      else if (this.act === 'throw') {
        if (go) this.go('wind', 0.1);
        else if (this.t > OVER) this.rest(this.stillFor(a));
      } else if (this.act === 'wind') {
        if (!a.loaded || this.t > a.windup + GIVE_UP) this.rest(this.stillFor(a));
      } else if (go) this.go('wind', 0.06);
      else this.rest(this.stillFor(a));
      const shows = a.loaded && (this.act !== 'throw' || this.t > NEXT_BALL);
      this.ball = this.act === 'throw' && !shows ? 0 : clamp01(this.ball + (shows ? dt : -dt) * 7);
    }
    this.wasFiring = a.fire;
    if (this.act === 'wind') sample(TRACKS.wind, clamp01(this.t / Math.max(0.01, a.windup)), this.to);
    else if (this.act === 'throw') {
      // back to how it is carried in this view
      sample(TRACKS.throw, this.t, this.to);
      const k = clamp01((this.t - LETS_GO * 2) / (OVER - LETS_GO * 2));
      const end = this.stillFor(a);
      for (let i = 0; i < end.length; i++) this.to[i]! += (end[i]! - STILL.carry[i]!) * k;
    } else for (let i = 0; i < this.held.length; i++) this.to[i] = this.held[i]!;
    const u = clamp01(this.t / this.blend),
      k = u * u * (3 - 2 * u);
    for (let i = 0; i < this.to.length; i++) this.pose[i] = this.from[i]! + (this.to[i]! - this.from[i]!) * k;
  }

  private stillFor(a: Asked): Row {
    return !a.loaded ? STILL.empty : a.eyes ? STILL.carryEyes : STILL.carry;
  }

  private go(act: 'wind' | 'throw', blend: number): void {
    this.act = act;
    this.start(blend);
  }

  private rest(held: Row): void {
    if (this.act === 'still' && this.held === held) return;
    this.act = 'still';
    this.held = held;
    this.start(0.25);
  }

  private start(blend: number): void {
    this.t = 0;
    this.blend = blend;
    this.from = [...this.pose];
  }
}

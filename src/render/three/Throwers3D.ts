import * as THREE from 'three';
import { clamp01, lerp } from '../../core/math';
import type { ThrowerDef } from '../../data/frost';
import { PRESS_KEPT } from '../../game/Arsenal';
import type { Slot } from '../../game/Slot';
import type { Shot } from '../../systems/Shots';
import type { Frame } from './throwBody';
import { AT, ThrowMotion } from './throwMotion';

/** How high a body's eyes are (m, life-size): seen through them, the arms hang from there. */
const EYES_AT = 1.7;
/** A shot starts in the hand it left and is on its true way so many seconds later. */
const CATCH_UP = 0.2;
/** A shot fired longer ago than this when first seen is on its way already (s). */
const LATE = 0.35;

/** What a player on foot has in their hand this frame, and how their arms are. */
export interface Held {
  def: ThrowerDef;
  motion: ThrowMotion;
  /** The body the arms are on: standing where its hero stands, or (`eyes`) hanging from the camera. */
  frame: Frame;
  eyes: boolean;
  /** Last frame it was asked for. */
  seen: number;
  /** The newest shot of theirs seen. */
  last: number;
}

/** A shot on its way out of a hand. */
interface Leaving {
  by: Slot;
  /** Seconds since it let go; under 0, still in the hand. */
  t: number;
  /** How far from its true place the hand let go of it. */
  off: THREE.Vector3 | null;
}

/**
 * What players hold and how they throw it, as the view shows it: an arm each
 * (`throwMotion.ts`), driven by what they hold, by the viewer's own trigger (so the arm
 * goes back at once, before the server has answered) and by the shots seen fired. A shot
 * is drawn in the hand until the hand lets go, then on to where it truly flies.
 */
export class Throwers3D {
  private readonly held = new Map<Slot, Held>();
  private readonly leaving = new Map<number, Leaving>();
  private frame = 0;
  private dt = 0;

  /** A new frame of the view, `dt` after the last. */
  begin(me: Slot, dt: number): void {
    this.frame++;
    this.dt = dt;
    for (const [s, h] of this.held) if (this.frame - h.seen > 60) this.held.delete(s);
    if (!this.leaving.size) return;
    const live = new Set(me.g.shots.list.map((o) => o.id));
    for (const [id, l] of this.leaving) {
      if (live.has(id)) l.t += dt;
      else this.leaving.delete(id);
    }
  }

  /**
   * The arms of `s`, on foot, this frame. `feet` (scene metres), facing `yaw`; through the
   * viewer's own eyes, on the camera `eyes` instead.
   */
  arms(s: Slot, me: Slot, feet: THREE.Vector3, yaw: number, size: number, eyes: THREE.Camera | null): Held {
    const a = s.arsenal,
      def = a.def;
    let h = this.held.get(s);
    if (!h) {
      const v = (): THREE.Vector3 => new THREE.Vector3();
      this.held.set(s, (h = { def, motion: new ThrowMotion(), frame: { fwd: v(), up: v(), right: v(), feet: v(), size }, eyes: false, seen: 0, last: 0 }));
    }
    h.def = def;
    h.eyes = eyes !== null;
    const f = h.frame;
    f.size = size;
    if (eyes) {
      eyes.matrixWorld.extractBasis(f.right, f.up, f.fwd);
      f.fwd.negate();
      f.feet.setFromMatrixPosition(eyes.matrixWorld).addScaledVector(f.up, -EYES_AT * size);
    } else {
      f.fwd.set(Math.cos(yaw), 0, Math.sin(yaw));
      f.up.set(0, 1, 0);
      f.right.set(-Math.sin(yaw), 0, Math.cos(yaw));
      f.feet.copy(feet);
    }
    let shot = false;
    for (const o of s.g.shots.list) {
      if (o.by !== s.id || o.id <= h.last) continue;
      h.last = o.id;
      if (s.g.time - o.born > LATE) continue;
      shot = true;
      this.leaving.set(o.id, { by: s, t: 0, off: null });
    }
    // frozen, the arm stays as it was
    const p = s.player;
    if (h.seen !== this.frame && p.frost.frozen <= 0) {
      const mine = s === me && a.ready;
      h.motion.update(this.dt, {
        kind: def.kind, loaded: a.load >= 1, fire: mine && (p.wantFire || a.winding > 0), auto: def.auto, shot, windup: def.windup, eyes: h.eyes,
        pause: Math.max(0, 1 / def.rate - def.windup - (def.auto ? 0 : PRESS_KEPT)),
      });
    }
    h.seen = this.frame;
    // the ball goes when the hand lets go of it
    if (shot && def.kind === 'throw') for (const l of this.leaving.values()) if (l.by === s && l.t === 0) l.t = -h.motion.letsGoIn;
    return h;
  }

  /** Everyone whose arms were asked for this frame. */
  *now(): Iterable<[Slot, Held]> {
    for (const e of this.held) if (e[1].seen === this.frame) yield e;
  }

  /** About where the hand is when no real body is drawn (into `out`). */
  static hand(h: Held, out: THREE.Vector3): THREE.Vector3 {
    const p = h.motion.pose,
      f = h.frame;
    // the ball lies past the wrist, along the fingers
    const at = (k: number): number => p[AT.hand + k]! + p[AT.fingers + k]! * 0.09;
    return out.copy(f.feet).addScaledVector(f.fwd, at(0) * f.size).addScaledVector(f.up, at(1) * f.size).addScaledVector(f.right, at(2) * f.size);
  }

  /** Where to draw a shot whose true place is `at`: in or just out of the hand that threw it (`hand` answers where that is), else there. Answers how large it is drawn against its size in flight. */
  place(shot: Shot, at: THREE.Vector3, hand: (h: Held, by: Slot, out: THREE.Vector3) => THREE.Vector3): number {
    const l = this.leaving.get(shot.id);
    if (!l) return 1;
    const h = this.held.get(l.by);
    if (!l.off || l.t < 0) {
      if (!h || h.seen !== this.frame) {
        this.leaving.delete(shot.id);
        return 1;
      }
      l.off = hand(h, l.by, l.off ?? new THREE.Vector3()).sub(at);
    }
    const k = clamp01(l.t / CATCH_UP);
    if (k >= 1) this.leaving.delete(shot.id);
    else at.addScaledVector(l.off, 1 - k * k * (3 - 2 * k));
    return shot.def.blaster || !h ? 1 : lerp(inHand(h), 1, k);
  }
}

/** A ball in the hand is drawn so large against the same ball in flight (it is seen from closer). */
export const inHand = (h: Held): number => (h.eyes ? 0.5 : 0.72);

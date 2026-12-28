import type * as THREE from 'three';
import { hash32 } from '../../core/math';
import { AIR, floats } from '../../entities/balloon';
import type { Slot } from '../../game/Slot';
import { S } from './util';
import type { LevelGround } from './util';

const PINK = '#ff7ab8';
/** The mouth over the feet, and the bubble's radius (m): as it starts, grown, strained. */
const MOUTH = 1.62;
const SIZE = { start: 0.1, full: 0.48, strained: 0.66 };
/** Seconds it takes to grow. */
const GROWS = 0.6;
/** Before the viewer's own eyes it hangs at the top of the picture: ahead, over the eyes, so much of its size. */
const EYES = { ahead: 0.95, up: 0.62, size: 0.7 };
/** The burst: so many bits of gum, for so long (s), thrown so fast (m/s). */
const BITS = { n: 12, time: 0.55, speed: 3.2 };

/** What was last seen of a player's bubble: when it began, when it burst, how big it was. */
interface Seen {
  since: number;
  burst: number;
  r: number;
}

/**
 * The bubbles of gum players fly under (`entities/balloon.ts`), and the bits of one that
 * bursts. It draws nothing itself: it gives balls to whoever has them in one draw call (`Frost3D`).
 */
export class Bubbles3D {
  private readonly seen = new WeakMap<Slot, Seen>();

  /** Calls `ball(radius, colour)` for each, with its middle in `at`. `eyes`: the camera is in the viewer's own. */
  sync(me: Slot, eyes: boolean, alpha: number, time: number, on: LevelGround, space: string, at: THREE.Vector3, ball: (r: number, color: string) => void): void {
    for (const o of me.g.slots) {
      const p = o.player;
      let b = this.seen.get(o);
      if (floats(p)) {
        if (!b || b.burst >= 0) this.seen.set(o, (b = { since: time, burst: -1, r: SIZE.start }));
      } else if (b && b.burst < 0) {
        // landed with it whole: it is only gone; else it burst just now
        if (p.air === AIR.burst) b.burst = time;
        else this.seen.delete(o);
      }
      if (!b || p.dead || p.vehicle || p.indoor !== space || (b.burst >= 0 && time - b.burst > BITS.time)) continue;
      const own = eyes && o === me;
      const x = p.rx(alpha) * S,
        z = p.ry(alpha) * S;
      const a = own ? p.lookYaw : p.rangle(alpha);
      if (b.burst < 0) {
        const grown = Math.min(1, (time - b.since) / GROWS);
        const strain = p.air === AIR.strain;
        const want = strain ? SIZE.strained : SIZE.start + (SIZE.full - SIZE.start) * grown;
        b.r += (want - b.r) * 0.2;
        if (strain) b.r += Math.sin(time * 70) * 0.012;
      }
      const r = own ? b.r * EYES.size : b.r;
      const ahead = own ? EYES.ahead : r + 0.1,
        up = own ? EYES.up : r * 0.45;
      const cx = x + Math.cos(a) * ahead,
        cy = on(p.level)(x, z) + p.rz(alpha) * S + MOUTH + up,
        cz = z + Math.sin(a) * ahead;
      if (b.burst < 0) {
        at.set(cx, cy, cz);
        ball(r, PINK);
        continue;
      }
      const t = time - b.burst;
      for (let i = 0; i < BITS.n; i++) {
        const turn = (i / BITS.n) * Math.PI * 2;
        const rise = ((hash32(i * 7 + o.id) % 200) / 100 - 1) * 0.9;
        const d = r * 0.6 + BITS.speed * t;
        at.set(cx + Math.cos(turn) * d, cy + rise * d - 3 * t * t, cz + Math.sin(turn) * d);
        ball(0.07 * (1 - t / BITS.time), PINK);
      }
    }
  }
}

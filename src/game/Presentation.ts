import { M, clamp01, dist } from '../core/math';
import type { Slot } from './Slot';

/**
 * Camera shake and what this player's audio mix plays, derived from the
 * game state each step. Nothing here changes the simulation.
 */
export class Presentation {
  constructor(private readonly s: Slot) {}

  update(dt: number): void {
    this.s.camera.update(dt);
    this.audio();
  }

  private audio(): void {
    const s = this.s;
    const a = s.audio;
    if (!a.ready) return;
    const f = s.focus();
    a.setListener(f.x, f.y);
    const v = s.player.vehicle;
    if (s.state !== 'playing') {
      a.quiet();
      return;
    }
    if (v && !v.wreck) {
      a.setEngine(true, v.rpm, Math.abs(v.input.throttle), v.def.engine, v.gear);
      a.setSkid(v.skid * clamp01(Math.hypot(v.vx, v.vy) / (8 * M)));
    } else {
      a.setEngine(false);
      a.setSkid(0);
    }
    let ring = 0;
    if (!s.dialog.active) for (const ph of s.g.payphones) if (s.interaction.rings.has(ph.id)) ring = Math.max(ring, clamp01(1 - dist(ph.x, ph.y, f.x, f.y) / (42 * M)));
    a.setPhoneRing(ring * ring);
  }
}

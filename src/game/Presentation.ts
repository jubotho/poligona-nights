import { M, clamp01, dist } from '../core/math';
import type { Game } from '../Game';

/**
 * Camera shake and what the audio mix plays, derived from the game
 * state each step. Nothing here changes the simulation.
 */
export class Presentation {
  constructor(private readonly g: Game) {}

  update(dt: number): void {
    this.g.camera.update(dt);
    this.audio();
  }

  private audio(): void {
    const g = this.g;
    const a = g.audio;
    if (!a.ready) return;
    const f = g.focus();
    a.setListener(f.x, f.y);
    const v = g.player.vehicle;
    if (g.state !== 'playing') {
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
    if (!g.dialog.active) for (const ph of g.payphones) if (ph.ringing) ring = Math.max(ring, clamp01(1 - dist(ph.x, ph.y, f.x, f.y) / (42 * M)));
    a.setPhoneRing(ring * ring);
  }
}

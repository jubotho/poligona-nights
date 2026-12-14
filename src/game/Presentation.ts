import { M, clamp01, dist, lerp } from '../core/math';
import type { Game } from '../Game';

/**
 * Where the camera looks and what the audio mix plays, derived from the game
 * state each step. Nothing here changes the simulation.
 */
export class Presentation {
  private menuAngle = 0;

  constructor(private readonly g: Game) {}

  update(dt: number): void {
    this.camera(dt);
    this.audio();
  }

  private camera(dt: number): void {
    const g = this.g;
    const p = g.player;
    const cam = g.camera;
    if (g.state === 'menu') {
      // slow orbit over the neighbourhood behind the title
      this.menuAngle += dt * 0.07;
      cam.update(dt, p.x + Math.cos(this.menuAngle) * 26 * M, p.y + Math.sin(this.menuAngle) * 18 * M, 0, 0, 0.72);
      return;
    }
    const v = p.vehicle;
    if (v) {
      const sp = clamp01(Math.abs(v.speed) / (40 * M));
      cam.update(dt, v.x, v.y, v.vx, v.vy, lerp(1.12, 0.66, Math.pow(sp, 0.8)));
      return;
    }
    // on foot: peek toward the crosshair
    let lx = (p.aimX - p.x) * 0.16,
      ly = (p.aimY - p.y) * 0.16;
    const l = Math.hypot(lx, ly),
      max = 5 * M;
    if (l > max) {
      lx *= max / l;
      ly *= max / l;
    }
    const still = g.dialog.active || p.dead;
    const zoom = p.dead ? 2.0 : g.dialog.active ? 1.85 : 1.6;
    cam.update(dt, p.x, p.y, p.vx * 0.5, p.vy * 0.5, zoom, still ? 0 : lx, still ? 0 : ly);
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
      a.setEngine(true, v.rpm, Math.abs(v.input.throttle), v.def.engine);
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

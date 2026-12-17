import { M, clamp01, dist } from '../core/math';
import { CITY_SOUND } from '../data/citySounds';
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
    a.setCity({
      hour: s.g.clock.hour,
      traffic: s.g.clock.traffic,
      people: this.people(f.x, f.y),
      indoors: s.player.indoor !== '',
      inCar: !!v,
      steps: !v && !s.player.dead && s.player.moving && !s.player.airborne ? (s.player.wantRun ? 2 : 1) : 0,
    });
    let ring = 0;
    if (!s.dialog.active) for (const ph of s.g.payphones) if (s.interaction.rings.has(ph.id)) ring = Math.max(ring, clamp01(1 - dist(ph.x, ph.y, f.x, f.y) / (42 * M)));
    a.setPhoneRing(ring * ring);
    a.setSiren(this.siren(f.x, f.y));
  }

  /**
   * How loud a siren is here: the nearest car with its siren on, as this page sees the
   * world (alone or in the shared world, where the server tells each car's siren).
   */
  private siren(x: number, y: number): number {
    const { reach, own } = CITY_SOUND.sirenHeard;
    if (this.s.player.vehicle?.sirenOn) return own;
    const r = reach * M;
    let d = Infinity;
    for (const v of this.s.g.vehicles) if (v.alive && v.sirenOn && !v.wreck && Math.abs(v.x - x) < r && Math.abs(v.y - y) < r) d = Math.min(d, dist(v.x, v.y, x, y));
    return d < r ? 0.2 + 0.8 * (1 - d / r) : 0;
  }

  /** How many people are near the player, as a share of a crowd (`CITY_SOUND.people`). */
  private people(x: number, y: number): number {
    const near = CITY_SOUND.people.near * M;
    const here = this.s.player.indoor;
    let n = 0;
    for (const p of this.s.g.npcs) if (!p.vehicle && p.indoor === here && Math.abs(p.x - x) < near && Math.abs(p.y - y) < near && dist(p.x, p.y, x, y) < near) n++;
    return clamp01(n / CITY_SOUND.people.crowd);
  }
}

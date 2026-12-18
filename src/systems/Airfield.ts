import { M, dist } from '../core/math';
import { AIRPORTS } from '../data/airports';
import { PLANES } from '../data/planes';
import type { Vehicle } from '../entities/Vehicle';
import type { Game } from '../Game';
import { project } from '../world/GeoProjection';

interface Stand {
  x: number;
  y: number;
  angle: number;
  plane: string;
  v: Vehicle | null;
}

/** How often the stands are looked at (s). */
const EVERY = 1;

/**
 * The airports' stands (`src/data/airports.ts`), each kept with its plane: one flown off
 * and left somewhere, unseen for `PLANES.back` seconds, goes back to its stand, and a
 * stand whose plane burnt out or went gets a new one, once nobody sees the stand. Only a
 * world that holds the whole map keeps them (the game server, a game alone), and only the
 * stands on its map; a browser of the shared world is told of the planes like any car.
 */
export class Airfield {
  private readonly stands: Stand[] = [];
  private wait = 0;

  constructor(private readonly g: Game) {
    const w = g.world;
    if (w.partial) return;
    const b = w.bounds;
    for (const a of AIRPORTS) {
      for (const s of a.stands) {
        const p = project(s.at[0], s.at[1]);
        if (p.x < b.minX || p.x > b.maxX || p.y < b.minY || p.y > b.maxY || w.isInsideBuilding(p.x, p.y)) continue;
        // degrees clockwise from north, as the world's angle (x east, y south)
        const h = (s.heading * Math.PI) / 180;
        this.stands.push({ x: p.x, y: p.y, angle: Math.atan2(-Math.cos(h), Math.sin(h)), plane: s.plane, v: null });
      }
    }
  }

  /** How many stands this world keeps (none on the district alone). */
  get count(): number {
    return this.stands.length;
  }

  update(dt: number): void {
    if (!this.stands.length || (this.wait -= dt) > 0) return;
    this.wait = EVERY;
    const g = this.g;
    for (const s of this.stands) {
      const v = s.v;
      if (v?.alive) {
        // left away from its stand: back to it once nobody has used it for a while, nor sees it
        const away = dist(v.x, v.y, s.x, s.y) > 20 * M;
        if (away && v.driver === 'none' && !g.inCar(v).length && g.time - v.lastUsed > PLANES.back && !g.anyoneSees(v.x, v.y, v.radius)) v.alive = false;
        continue;
      }
      s.v = null;
      if (g.anyoneSees(s.x, s.y, 40 * M)) continue;
      const p = g.spawnVehicle(s.plane, s.x, s.y, s.angle);
      // kept by the stand, never by the street's traffic
      p.persistent = true;
      s.v = p;
    }
  }
}

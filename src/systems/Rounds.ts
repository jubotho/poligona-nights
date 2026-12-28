import type { Game } from '../Game';
import { M, dist } from '../core/math';
import type { Vec2 } from '../core/math';
import type { RoundDef } from '../data/vehicles';
import type { Vehicle } from '../entities/Vehicle';
import { served } from '../game/Vendors';
import type { NavEdge } from '../world/NavGraph';

/**
 * A working vehicle on its rounds (`round` in its data) in traffic: a bus sees the stop ahead
 * on its own side of the street, a dustcart stops every so many metres; it pulls over to the
 * kerb, stands there, and goes on. Everything else (lanes, gaps, junctions, sirens) is
 * `driveTraffic`'s, and how many there are `TrafficSystem.sendRound`'s.
 */

/**
 * How far ahead a bus stop is seen (m), and how far to the side of the carriageway its sign may
 * stand; the signs of one stop are often several: none within `apart` metres of the last one
 * served counts again. `pull`: how fast it moves over to the kerb (share a second).
 */
export const STOPS = { look: 45, aside: 5, apart: 45, pull: 0.5 };

const near: Vec2[] = [];

/** How far over to the kerb it is for its stop (px); 0 for everything else. */
export const kerbOver = (v: Vehicle): number => (v.brain?.round && v.def.round ? v.brain.round.over * v.def.round.over * M : 0);

/** The nearest bus stop ahead on the right of edge `e`, but none of the signs of the one just served. */
function stopAhead(v: Vehicle, g: Game, e: NavEdge, served: Vec2 | null, brake: number): Vec2 | null {
  const door = v.halfL * 0.8;
  const look = STOPS.look * M;
  const c = Math.cos(v.angle),
    s = Math.sin(v.angle);
  let best: Vec2 | null = null,
    first = look;
  near.length = 0;
  for (const p of g.traffic.stopsNear(v.x + c * look * 0.5, v.y + s * look * 0.5, look * 0.5 + door, near)) {
    if (served && dist(p.x, p.y, served.x, served.y) < STOPS.apart * M) continue;
    const ahead = (p.x - v.x) * c + (p.y - v.y) * s - door;
    // one too near to brake for is let go by
    if (ahead >= first || ahead < (v.speed * v.speed) / (2.6 * brake * M)) continue;
    // beside this street, on the side it drives on
    const across = -(p.x - e.from.x) * e.dirY + (p.y - e.from.y) * e.dirX;
    if (across < 0 || across > e.road.width / 2 + STOPS.aside * M) continue;
    first = ahead;
    best = p;
  }
  return best;
}

/** A place to stop just ahead on the straight of edge `e`; null while a junction is too near. */
function hereAhead(v: Vehicle, e: NavEdge, brake: number): Vec2 | null {
  const ahead = v.halfL * 0.8 + (v.speed * v.speed) / (2 * brake * M) + 2 * M;
  const s = (v.x - e.from.x) * e.dirX + (v.y - e.from.y) * e.dirY;
  if (s < v.halfL + 4 * M || s + ahead > e.length - 6 * M || Math.cos(v.angle) * e.dirX + Math.sin(v.angle) * e.dirY < 0.95) return null;
  return { x: v.x + e.dirX * ahead, y: v.y + e.dirY * ahead };
}

/** The next stop, when it is time to look for one. */
function nextStop(v: Vehicle, g: Game, e: NavEdge, def: RoundDef, dt: number): Vec2 | null {
  const r = v.brain!.round!;
  if (def.stops !== 'bus') {
    r.left -= Math.max(0, v.speed) * dt;
    return r.left > 0 && !r.hailed ? null : hereAhead(v, e, def.brake);
  }
  // a bridge has no stops: those the map has there are on the street under it
  r.look -= dt;
  if (r.look > 0 || v.level !== 0) return null;
  r.look = 0.25;
  return stopAhead(v, g, e, r.served, def.brake);
}

/** The fastest it may go for the stop ahead (px/s; Infinity: none), standing its time at it. */
export function atStops(v: Vehicle, g: Game, e: NavEdge, dt: number): number {
  const def = v.def.round!;
  const r = (v.brain!.round ??= { stop: null, served: null, wait: 0, look: 0, left: 10 * M, over: 0, hailed: false });
  r.over = Math.min(1, Math.max(0, r.over + (r.stop ? dt : -dt) * STOPS.pull));
  if (r.wait > 0) {
    r.wait -= dt;
    if (v.def.vendor && r.wait < 1 && served(v, g.slots)) r.wait = 1;
    if (r.wait > 0) return 0;
    r.served = r.stop;
    r.stop = null;
    if (def.stops !== 'bus') r.left = g.rng.range(def.stops[0], def.stops[1]) * M;
  }
  r.stop ??= nextStop(v, g, e, def, dt);
  if (!r.stop) return Infinity;
  const ahead = (r.stop.x - v.x) * Math.cos(v.angle) + (r.stop.y - v.y) * Math.sin(v.angle) - v.halfL * 0.8;
  // it turned off, or was carried past
  if (ahead < -3 * M || dist(r.stop.x, r.stop.y, v.x, v.y) > (STOPS.look + 15) * M) {
    r.stop = null;
    return Infinity;
  }
  if (ahead < 1.2 * M && Math.abs(v.speed) < 0.4 * M) {
    r.hailed = false;
    r.wait = g.rng.range(def.wait[0], def.wait[1]);
    return 0;
  }
  return Math.sqrt(2 * def.brake * M * Math.max(0, ahead - 0.3 * M));
}

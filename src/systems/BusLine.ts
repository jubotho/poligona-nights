import type { Game } from '../Game';
import { M, dist } from '../core/math';
import type { Vec2 } from '../core/math';
import { BUS_LINE } from '../data/buses';
import type { Vehicle, VehicleBrain } from '../entities/Vehicle';
import type { NavEdge } from '../world/NavGraph';

/**
 * A bus of a line (`line` in its data) in traffic: it sees the stop ahead on its own side of
 * the street, pulls over to the kerb, stands there with its front door by the sign, and goes
 * on. Everything else (lanes, gaps, junctions, sirens) is `driveTraffic`'s.
 */

const near: Vec2[] = [];

/** How far over to the kerb a bus is for its stop (px); 0 for everything else. */
export const kerbOver = (b: VehicleBrain): number => (b.line ? b.line.over * BUS_LINE.over * M : 0);

/** The nearest stop ahead on the right of edge `e`, but none of the signs of the one just served. */
function stopAhead(v: Vehicle, g: Game, e: NavEdge, served: Vec2 | null): Vec2 | null {
  const door = v.halfL * 0.8;
  const look = BUS_LINE.look * M;
  const c = Math.cos(v.angle),
    s = Math.sin(v.angle);
  let best: Vec2 | null = null,
    first = look;
  near.length = 0;
  for (const p of g.traffic.stopsNear(v.x + c * look * 0.5, v.y + s * look * 0.5, look * 0.5 + door, near)) {
    if (served && dist(p.x, p.y, served.x, served.y) < BUS_LINE.apart * M) continue;
    const ahead = (p.x - v.x) * c + (p.y - v.y) * s - door;
    // one too near to brake for is let go by
    if (ahead >= first || ahead < (v.speed * v.speed) / (2.6 * BUS_LINE.brake * M)) continue;
    // beside this street, on the side it drives on
    const across = -(p.x - e.from.x) * e.dirY + (p.y - e.from.y) * e.dirX;
    if (across < 0 || across > e.road.width / 2 + BUS_LINE.aside * M) continue;
    first = ahead;
    best = p;
  }
  return best;
}

/** The fastest a bus may go for the stop ahead (px/s; Infinity: none), standing its time at it. */
export function atStops(v: Vehicle, g: Game, e: NavEdge, dt: number): number {
  const l = (v.brain!.line ??= { stop: null, served: null, wait: 0, look: 0, over: 0 });
  l.over = Math.min(1, Math.max(0, l.over + (l.stop ? dt : -dt) * BUS_LINE.pull));
  if (l.wait > 0) {
    l.wait -= dt;
    if (l.wait > 0) return 0;
    l.served = l.stop;
    l.stop = null;
  }
  if (!l.stop) {
    // a bridge has no stops: those the map has there are on the street under it
    l.look -= dt;
    if (l.look > 0 || v.level !== 0) return Infinity;
    l.look = 0.25;
    l.stop = stopAhead(v, g, e, l.served);
    if (!l.stop) return Infinity;
  }
  const ahead = (l.stop.x - v.x) * Math.cos(v.angle) + (l.stop.y - v.y) * Math.sin(v.angle) - v.halfL * 0.8;
  // it turned off, or was carried past
  if (ahead < -3 * M || dist(l.stop.x, l.stop.y, v.x, v.y) > (BUS_LINE.look + 15) * M) {
    l.stop = null;
    return Infinity;
  }
  if (ahead < 1.2 * M && Math.abs(v.speed) < 0.4 * M) {
    l.wait = g.rng.range(BUS_LINE.wait[0], BUS_LINE.wait[1]);
    return 0;
  }
  return Math.sqrt(2 * BUS_LINE.brake * M * Math.max(0, ahead - 0.3 * M));
}

import type { Game } from '../Game';
import { M, TAU, dist } from '../core/math';
import { makeBrain } from '../entities/Vehicle';
import type { Vehicle, VehicleBrain } from '../entities/Vehicle';

/**
 * A service vehicle (a fire engine, a tow truck) sets off towards a point (world px) from a
 * street `from` metres away, out of everyone's sight, already rolling, with a brain of `kind`.
 * Null when no such street was found this time: the caller asks again later.
 */
export function dispatch(g: Game, vehicle: string, kind: VehicleBrain['kind'], toX: number, toY: number, from: readonly [number, number]): Vehicle | null {
  const nav = g.world.nav;
  for (let tries = 0; tries < 30; tries++) {
    const a = g.rng.range(0, TAU),
      r = g.rng.range(from[0], from[1]) * M;
    const hit = nav.nearestEdge(toX + Math.cos(a) * r, toY + Math.sin(a) * r, 30 * M, (e) => e.road.cls !== 'service' && e.road.cls !== 'track' && e.from.core && e.to.core);
    if (!hit || g.anyoneSees(hit.x, hit.y, 9 * M) || dist(hit.x, hit.y, toX, toY) < from[0] * 0.6 * M) continue;
    let clear = true;
    for (const o of g.vehicleGrid.queryRadius(hit.x, hit.y, 10 * M)) if (o.alive && dist(o.x, o.y, hit.x, hit.y) < 8 * M) clear = false;
    if (!clear) continue;
    const e = hit.edge;
    // away from it on a one-way road (a boulevard's far side) it may be a kilometre to the next turn back: only if nothing else is found
    const away = (toX - hit.x) * e.dirX + (toY - hit.y) * e.dirY < 0;
    if (away && e.road.oneway && tries < 20) continue;
    const toward = away && !e.road.oneway ? Math.PI : 0;
    const v = g.spawnVehicle(vehicle, hit.x, hit.y, Math.atan2(e.dirY, e.dirX) + toward, { level: e.road.level });
    v.driver = 'ai';
    v.driverType = v.def.driver;
    v.brain = makeBrain(kind);
    v.vx = Math.cos(v.angle) * 7 * M;
    v.vy = Math.sin(v.angle) * 7 * M;
    return v;
  }
  return null;
}

/** Its work done, a service vehicle drives off with the traffic. */
export function backToTraffic(v: Vehicle): void {
  const b = v.brain!;
  b.kind = 'traffic';
  b.state = 'drive';
  b.edge = null;
  b.next = null;
  b.path.length = 0;
}

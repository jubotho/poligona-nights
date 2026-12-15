import { M } from '../core/math';
import type { Vec2 } from '../core/math';
import { WORLD_CONFIG } from '../data/world';
import type { Road } from './OsmParser';
import { SpatialHashGrid } from './SpatialHashGrid';

/** A street lamp: where its pole stands (world px) and which way its arm reaches (radians, toward the road). */
export interface StreetLamp extends Vec2 {
  angle: number;
}

/**
 * Street lamps along the drivable roads (`WORLD_CONFIG.streetLights`): every `spacing`
 * metres on the right kerb (both kerbs on a wide road), none inside a building, none
 * on any road (a lamp that would stand on another road at a junction moves back off it
 * or is left out) and none right beside another. The same map always gives the same lamps.
 *
 * @param roadClearance how far a point is from the nearest drivable road's surface (px, negative on it)
 */
export function buildStreetLamps(
  roads: readonly Road[],
  insideBuilding: (x: number, y: number) => boolean,
  roadClearance: (x: number, y: number) => number,
): StreetLamp[] {
  const cfg = WORLD_CONFIG.streetLights;
  const lamps: StreetLamp[] = [];
  const grid = new SpatialHashGrid<StreetLamp>(30 * M);
  const near = (x: number, y: number, r: number): boolean => grid.queryRadius(x, y, r).some((l) => Math.hypot(l.x - x, l.y - y) < r);
  for (const road of roads) {
    const spacing = cfg.spacing[road.cls];
    if (!spacing || !road.drivable || road.pts.length < 2) continue;
    const step = spacing * M;
    const sides = road.width / M >= cfg.bothSidesFrom ? [1, -1] : [1];
    const off = road.width / 2 + cfg.kerb * M;
    // walk the road, dropping a lamp every `step` (half a step in from its start)
    let carry = step / 2;
    for (let i = 1; i < road.pts.length; i++) {
      const a = road.pts[i - 1]!,
        b = road.pts[i]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 1e-3) continue;
      const dx = (b.x - a.x) / len,
        dy = (b.y - a.y) / len;
      let t = carry;
      for (; t < len; t += step) {
        for (const side of sides) {
          // the right of the direction of travel is (-dy, dx) with y pointing south
          let x = 0,
            y = 0,
            clear = false;
          for (let back = 0; back <= cfg.moveBack && !clear; back++) {
            x = a.x + dx * t - dy * (off + back * M) * side;
            y = a.y + dy * t + dx * (off + back * M) * side;
            clear = roadClearance(x, y) >= cfg.clearance * M;
          }
          if (!clear || insideBuilding(x, y) || near(x, y, step * 0.55)) continue;
          const lamp = { x, y, angle: Math.atan2(-dx * side, dy * side) };
          lamps.push(lamp);
          grid.insert(lamp, x, y, x, y);
        }
      }
      carry = t - len;
    }
  }
  return lamps;
}

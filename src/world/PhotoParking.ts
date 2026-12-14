import { hash32, M, Rng } from '../core/math';
import type { WorldMap } from './WorldMap';

/** Two detections closer than this are the same car. */
const SAME_CAR = 2.1 * M;
/** How far a parked car's centre may stand inside a real street's carriageway (kerb parking). */
const INTO_STREET = 0.5 * M;

/**
 * Parking spots where the aerial photos show a parked car (`public/imagery/cars.json`,
 * found by `scripts/imagery/detectCars.mjs`). They replace the spots laid out over OSM
 * car parks, so the game's parked cars stand where real ones do. A detection is dropped
 * when it is inside a building, out in a traffic lane (a car caught driving), or a
 * repeat of one already kept.
 */
export function buildPhotoParking(w: WorldMap, cars: { x: number; y: number; angle: number }[]): void {
  const taken = new Map<number, { x: number; y: number }[]>();
  const cellKey = (cx: number, cy: number): number => (cx + 32768) * 65536 + (cy + 32768);
  const near = (x: number, y: number): boolean => {
    const cx = Math.floor(x / SAME_CAR),
      cy = Math.floor(y / SAME_CAR);
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (const p of taken.get(cellKey(cx + dx, cy + dy)) ?? []) if (Math.hypot(p.x - x, p.y - y) < SAME_CAR) return true;
    return false;
  };
  for (const c of cars) {
    if (!w.inBounds(c.x, c.y)) continue;
    const fx = Math.cos(c.angle) * 2 * M,
      fy = Math.sin(c.angle) * 2 * M;
    if (w.isInsideBuilding(c.x, c.y) || w.isInsideBuilding(c.x + fx, c.y + fy) || w.isInsideBuilding(c.x - fx, c.y - fy)) continue;
    if (w.roadClearance(c.x, c.y, 14 * M, (r) => r.drivable && r.rank >= 4) < -INTO_STREET) continue;
    if (near(c.x, c.y)) continue;
    const k = cellKey(Math.floor(c.x / SAME_CAR), Math.floor(c.y / SAME_CAR));
    let list = taken.get(k);
    if (!list) taken.set(k, (list = []));
    list.push(c);
    // the photo cannot tell nose from tail
    const rng = new Rng(hash32(Math.round(c.x) * 73856093 ^ Math.round(c.y) * 19349663));
    w.parkingSpots.push({ x: c.x, y: c.y, angle: c.angle + (rng.chance(0.5) ? Math.PI : 0), area: -1, used: false, photo: true });
  }
}

import { M } from '../core/math';
import type { Rng, Vec2 } from '../core/math';
import { OPEN_SPOT } from '../data/world';
import type { Road } from './OsmParser';
import type { AnchorSpec, Contact, WorldMap } from './WorldMap';

/**
 * WHERE A PLAYER IS SENT ON FOOT. One rule for everyone and everything a quest, a job or the
 * daily paper puts in the world to be found: in the open and easily come to, never in a tree,
 * bushes or a wood, never behind them. What the map knows of that is the crowns seen in the
 * aerial photos, the mapped land, the walls and the ways people walk on. The numbers are
 * `OPEN_SPOT` in `src/data/world.ts`.
 */

/** A street with a pavement, or a path: where people walk. */
const walked = (r: Road): boolean => !r.bridge && !r.construction && (r.foot || (r.drivable && r.cls !== 'trunk' && r.cls !== 'link'));
const drivable = (r: Road): boolean => r.drivable;
const footpath = (r: Road): boolean => r.foot && !r.bridge;

/** Nobody could stand or be found there: in a wall, a tree's crown, bushes, a wood or water. */
export function isHidden(w: WorldMap, x: number, y: number): boolean {
  return w.isInsideBuilding(x, y) || w.nearCrown(x, y, 0) || OPEN_SPOT.wild.includes(w.groundAt(x, y));
}

/** Somewhere to stand and be seen: off the carriageway, out of walls, clear of tree crowns, bushes and lawns. */
export function isOpen(w: WorldMap, x: number, y: number): boolean {
  if (w.isInsideBuilding(x, y) || w.roadClearance(x, y, 10 * M, drivable) <= 0.3 * M) return false;
  const ground = w.groundAt(x, y);
  if (OPEN_SPOT.wild.includes(ground)) return false;
  // a path across a lawn is walked on, the lawn is not
  if (OPEN_SPOT.lawn.includes(ground) && w.roadClearance(x, y, 3 * M, footpath) > 0) return false;
  return !w.nearCrown(x, y, OPEN_SPOT.crown * M);
}

const touch: Contact = { nx: 0, ny: 0, depth: 0, building: null };
/** In the open, a step from a pavement or a path, well clear of trees and not squeezed against a wall. */
export function isEasy(w: WorldMap, x: number, y: number): boolean {
  if (!w.inBounds(x, y) || w.roadClearance(x, y, (OPEN_SPOT.way + 1) * M, walked) > OPEN_SPOT.way * M) return false;
  return isOpen(w, x, y) && !w.nearCrown(x, y, OPEN_SPOT.clear * M) && !w.circleVsBuildings(x, y, OPEN_SPOT.wall * M, touch);
}

/** The spots of a grid round (x, y) within `reach` (world px). */
function gridRound(x: number, y: number, reach: number): Vec2[] {
  const step = OPEN_SPOT.grid * M;
  const n = Math.floor(reach / step);
  const out: Vec2[] = [];
  for (let i = -n; i <= n; i++) {
    for (let j = -n; j <= n; j++) if (Math.hypot(i, j) * step <= reach) out.push({ x: x + i * step, y: y + j * step });
  }
  return out;
}

/** An easy spot with room round it: not in a narrow yard between a block and its trees, which Google's city closes up. */
export function isRoomy(w: WorldMap, x: number, y: number): boolean {
  const { wall, crown } = OPEN_SPOT.room;
  return isEasy(w, x, y) && !w.nearCrown(x, y, crown * M) && !w.circleVsBuildings(x, y, wall * M, touch);
}

/** The nearest easy spot to (x, y) within `reach` metres (or the nearest that is `ok`); null when there is none. */
export function easySpotNear(w: WorldMap, x: number, y: number, reach: number, ok: typeof isEasy = isEasy): Vec2 | null {
  const all = gridRound(x, y, reach * M).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
  return all.find((p) => ok(w, p.x, p.y)) ?? null;
}

/** Whether an anchor that means the pavement found only trees, bushes or walls there (a hut in a wood): nobody is sent to it. */
export function isLost(w: WorldMap, spec: AnchorSpec, at: Vec2): boolean {
  return (spec.snap === 'curb' || spec.snap === 'open') && isHidden(w, at.x, at.y);
}

/** Where something put at (x, y) stands: there, unless it would be hidden; then the nearest easy spot. */
export function outOfHiding(w: WorldMap, x: number, y: number): Vec2 {
  return isHidden(w, x, y) ? (easySpotNear(w, x, y, OPEN_SPOT.near) ?? { x, y }) : { x, y };
}

/** Where a single thing put at (x, y) to be found lies: the nearest spot with room round it, else the nearest easy one, else out of hiding. */
export function toBeFound(w: WorldMap, x: number, y: number): Vec2 {
  return easySpotNear(w, x, y, OPEN_SPOT.room.near, isRoomy) ?? easySpotNear(w, x, y, OPEN_SPOT.near) ?? outOfHiding(w, x, y);
}

/**
 * `count` easy spots scattered within `spread` metres of (x, y), `apart` metres from each
 * other. Every spot of a grid is a candidate, in an order from `rng`, so one that is there
 * is found. Where there are too few they lie closer together, then anywhere open, and after
 * that on whatever is not hidden: never further than `spread` (a ring may be drawn round them), never in a tree.
 */
export function scatter(w: WorldMap, x: number, y: number, spread: number, count: number, apart: number, rng: Rng): Vec2[] {
  const all = gridRound(x, y, spread * M);
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [all[i], all[j]] = [all[j]!, all[i]!];
  }
  const out: Vec2[] = [];
  const take = (from: readonly Vec2[], ok: (p: Vec2) => boolean, gap: number): Vec2[] => {
    const good: Vec2[] = [];
    for (const p of from) {
      if (out.length >= count) break;
      if (!ok(p)) continue;
      good.push(p);
      if (out.every((o) => Math.hypot(o.x - p.x, o.y - p.y) >= gap * M)) out.push(p);
    }
    return good;
  };
  const easy = take(all, (p) => isEasy(w, p.x, p.y), apart);
  take(easy, (p) => !out.includes(p), OPEN_SPOT.grid);
  take(all, (p) => w.inBounds(p.x, p.y) && isOpen(w, p.x, p.y), OPEN_SPOT.grid);
  take(all, (p) => w.inBounds(p.x, p.y) && !isHidden(w, p.x, p.y), OPEN_SPOT.grid);
  // nothing but trees all round: at the spot itself, brought out to the nearest open one
  while (out.length < count) out.push(outOfHiding(w, x, y));
  return out;
}

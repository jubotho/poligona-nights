import { M, closestT, pointInPolygon } from '../core/math';
import type { Vec2 } from '../core/math';
import type { Facing, InteriorDef, InteriorProp } from '../data/interiors';
import type { Building } from './OsmParser';
import type { WorldMap } from './WorldMap';

/** A footprint in a room's frame (metres): `x` along the front wall, `z` in. */
export interface RoomRect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export interface Spot {
  x: number;
  y: number;
  angle: number;
}

/**
 * A room of data/interiors.ts put in the world: its door on the real wall of the
 * building its place stands in, the room going into that building. Pure geometry,
 * shared by the simulation (walls, where you come in and out) and the 3D view.
 */
export interface Room {
  def: InteriorDef;
  /** The middle of the door, on the wall (world px). */
  x: number;
  y: number;
  /** Unit vectors: along the front wall to your right as you come in, and into the room. */
  rx: number;
  ry: number;
  ix: number;
  iy: number;
  /** Just inside the door facing in, and just outside facing the street. */
  inside: Spot;
  outside: Spot;
  /** What you cannot walk through, room frame. */
  solids: RoomRect[];
  /** Its things that can be used (`use` in their data). */
  uses: InteriorProp[];
}

/** A prop's footprint: its width runs along its front, so it turns with the wall it faces. */
export function footprint(p: InteriorProp): RoomRect {
  const side = p.face === 'left' || p.face === 'right';
  const hw = (side ? p.d : p.w) / 2,
    hd = (side ? p.w : p.d) / 2;
  return { x0: p.x - hw, z0: p.z - hd, x1: p.x + hw, z1: p.z + hd };
}

/** Which way a front facing that wall looks, room frame (x, z). */
export function facingDir(f: Facing | undefined): Vec2 {
  return f === 'back' ? { x: 0, y: 1 } : f === 'left' ? { x: -1, y: 0 } : f === 'right' ? { x: 1, y: 0 } : { x: 0, y: -1 };
}

/** The room's walls inside out, room frame. */
export function roomBox(def: InteriorDef): RoomRect {
  return { x0: -def.room.door, z0: 0, x1: def.room.w - def.room.door, z1: def.room.d };
}

/** Room frame (metres) → world px. */
export function roomToWorld(r: Room, lx: number, lz: number): Vec2 {
  return { x: r.x + (r.rx * lx + r.ix * lz) * M, y: r.y + (r.ry * lx + r.iy * lz) * M };
}

/** World px → room frame (metres). */
export function worldToRoom(r: Room, x: number, y: number): Vec2 {
  const dx = (x - r.x) / M,
    dy = (y - r.y) / M;
  return { x: dx * r.rx + dy * r.ry, y: dx * r.ix + dy * r.iy };
}

/** The world heading of a direction in the room frame. */
export function roomAngle(r: Room, lx: number, lz: number): number {
  return Math.atan2(r.ry * lx + r.iy * lz, r.rx * lx + r.ix * lz);
}

/** How far in front of the mapped wall you stand to go in: the photographed city's walls are a metre or two off the map's. */
export const DOOR_OUT = 2.4;
const OUT = DOOR_OUT;
/** The doorway is kept this far from the wall's ends (metres). */
const END_GAP = 0.9;

interface Doorway {
  x: number;
  y: number;
  ix: number;
  iy: number;
  score: number;
}

/**
 * What a doorway may be asked for besides: `free`, no other door stands there; `loose`, the room need
 * not fit in the building; `entrance`, the real door, which this one must be by; `front`, a point its
 * wall had better look towards (the big street).
 */
export interface DoorWants {
  free?: (x: number, y: number) => boolean;
  loose?: boolean;
  entrance?: Vec2;
  front?: Vec2;
}
/** A door this far (m) along the walls from the real one is still at it. */
const AT_ENTRANCE = 10;
/** Looking straight at the big street is worth this many metres nearer the place. */
const FRONT = 10;
/** A place this far (m) from a building may still be in it: the map's points are put by hand. */
const PLACE_REACH = 40;

/** From a point to the nearest wall of a building (world px). */
export function wallDistance(b: Building, x: number, y: number): number {
  let best = Infinity;
  for (let i = 0, n = b.pts.length; i < n; i++) {
    const a = b.pts[i]!,
      c = b.pts[(i + 1) % n]!;
    const t = closestT(x, y, a.x, a.y, c.x, c.y);
    best = Math.min(best, Math.hypot(a.x + (c.x - a.x) * t - x, a.y + (c.y - a.y) * t - y));
  }
  return best;
}

/** The building a point is in, or the one whose wall is nearest to it. */
export function buildingAt(world: WorldMap, x: number, y: number, reach = PLACE_REACH * M): Building | null {
  let best: Building | null = null,
    bestD = reach;
  for (const b of world.buildingGrid.query(x - reach, y - reach, x + reach, y + reach)) {
    if (b.canopy) continue;
    if (pointInPolygon(x, y, b.pts)) return b;
    const d = wallDistance(b, x, y);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

/** Nothing mapped stands within `r` of a point: no building, no canopy (a petrol station's roof). */
function clearOfBuildings(world: WorldMap, x: number, y: number, r: number): boolean {
  for (const b of world.buildingGrid.query(x - r, y - r, x + r, y + r)) {
    if (pointInPolygon(x, y, b.pts) || wallDistance(b, x, y) < r) return false;
  }
  return true;
}

/**
 * Where on a building's walls the room's door goes. Every stretch of wall is tried:
 * the room must fit inside the building, the pavement in front of the door must be
 * open (no other building or canopy, where the photographed city's roofs and eaves
 * would hang over you), and the door should face a street or a footpath and be near
 * the mapped place, or by the real door where that is known (`DoorWants`). The best of these wins; deterministic, from the map alone.
 */
function chooseDoorway(world: WorldMap, b: Building, def: InteriorDef, ax: number, ay: number, wants: DoorWants = {}): Doorway | null {
  const box = roomBox(def);
  let best: Doorway | null = null;
  const pts = b.pts;
  for (let i = 0, n = pts.length; i < n; i++) {
    const a = pts[i]!,
      c = pts[(i + 1) % n]!;
    const len = Math.hypot(c.x - a.x, c.y - a.y) / M;
    if (len < 2 * END_GAP + 1) continue;
    const ux = (c.x - a.x) / (len * M),
      uy = (c.y - a.y) / (len * M);
    let ix = -uy,
      iy = ux;
    const mx = (a.x + c.x) / 2,
      my = (a.y + c.y) / 2;
    if (!pointInPolygon(mx + ix * 0.5 * M, my + iy * 0.5 * M, pts)) {
      ix = -ix;
      iy = -iy;
    }
    for (let s = END_GAP; s <= len - END_GAP + 1e-6; s += 0.5) {
      const x = a.x + ux * s * M,
        y = a.y + uy * s * M;
      if (wants.free && !wants.free(x, y)) continue;
      const real = wants.entrance ? Math.hypot(x - wants.entrance.x, y - wants.entrance.y) / M : 0;
      if (real > AT_ENTRANCE) continue;
      const room = { def, x, y, rx: -iy, ry: ix, ix, iy } as Room;
      // the whole room inside the building (its outline sampled every metre or so)
      let fits = true;
      for (let k = 0; k <= 8 && fits && !wants.loose; k++)
        for (let m = 0; m <= 8 && fits; m++) {
          const lx = box.x0 + 0.15 + ((box.x1 - box.x0 - 0.3) * k) / 8,
            lz = 0.15 + ((box.z1 - 0.3) * m) / 8;
          if (k > 0 && k < 8 && m > 0 && m < 8) continue;
          const p = roomToWorld(room, lx, lz);
          fits = pointInPolygon(p.x, p.y, pts);
        }
      if (!fits) continue;
      const out = roomToWorld(room, 0, -OUT);
      const open = clearOfBuildings(world, out.x, out.y, 1.2 * M);
      let score = open ? 0 : 60;
      if (wants.entrance) score += real;
      else {
        const road = world.nearestRoad(out.x, out.y, 40 * M);
        score += Math.hypot(x - ax, y - ay) / M + (road ? road.dist / M : 40) * 0.5;
      }
      if (wants.front) {
        const fx = wants.front.x - x,
          fy = wants.front.y - y;
        score += (FRONT * (fx * ix + fy * iy)) / Math.max(1, Math.hypot(fx, fy));
      }
      if (def.faces !== undefined) {
        // the outward way as a compass bearing (world x east, y south)
        const bearing = (Math.atan2(-ix, iy) * 180) / Math.PI;
        const off = Math.abs(((bearing - def.faces + 540) % 360) - 180);
        score += off > 45 ? 200 + off : off * 0.2;
      }
      if (!best || score < best.score) best = { x, y, ix, iy, score };
    }
  }
  return best;
}

/** A room with its door at (x, y), going in along (ix, iy): all the rest follows from its data. */
export function roomAt(def: InteriorDef, { x, y, ix, iy }: Pick<Room, 'x' | 'y' | 'ix' | 'iy'>): Room {
  const room: Room = { def, x, y, rx: -iy, ry: ix, ix, iy, inside: { x, y, angle: 0 }, outside: { x, y, angle: 0 }, solids: [], uses: [] };
  const inP = roomToWorld(room, 0, 0.9),
    outP = roomToWorld(room, 0, -OUT);
  room.inside = { x: inP.x, y: inP.y, angle: Math.atan2(iy, ix) };
  room.outside = { x: outP.x, y: outP.y, angle: Math.atan2(-iy, -ix) };
  room.solids = def.props.filter((p) => p.solid).map(footprint);
  room.uses = def.props.filter((p) => p.use);
  return room;
}

export function placeRoom(world: WorldMap, def: InteriorDef): Room {
  const spot = world.locate(def.at)?.p ?? world.resolveAnchor(def.at);
  const b = buildingAt(world, spot.x, spot.y, 25 * M);
  const door = b ? chooseDoorway(world, b, def, spot.x, spot.y) : null;
  if (door) return roomAt(def, door);
  // no building here (the procedural map): the room goes in the way the anchor faces
  const a = world.resolveAnchor(def.at);
  return roomAt(def, { x: a.x, y: a.y, ix: Math.cos(a.angle), iy: Math.sin(a.angle) });
}

/**
 * A room for the place at a point of the map, in the building it stands in; null when it does not
 * fit there, or its door would open into another building. See `DoorWants`.
 */
export function placeRoomAt(world: WorldMap, def: InteriorDef, at: Vec2, wants: DoorWants): Room | null {
  const b = buildingAt(world, at.x, at.y);
  const door = b && chooseDoorway(world, b, def, at.x, at.y, wants);
  if (!door) return null;
  const room = roomAt(def, door);
  return world.isInsideBuilding(room.outside.x, room.outside.y) ? null : room;
}

/** Keep a person (circle, world px) inside the room's walls and out of its furniture. */
export function collideInRoom(r: Room, e: { x: number; y: number; vx: number; vy: number; radius: number }): void {
  const l = worldToRoom(r, e.x, e.y);
  const rad = e.radius / M;
  const box = roomBox(r.def);
  let lx = Math.min(box.x1 - rad, Math.max(box.x0 + rad, l.x)),
    lz = Math.min(box.z1 - rad, Math.max(box.z0 + rad, l.y));
  for (const s of r.solids) {
    const cx = Math.min(s.x1, Math.max(s.x0, lx)),
      cz = Math.min(s.z1, Math.max(s.z0, lz));
    const dx = lx - cx,
      dz = lz - cz;
    const d = Math.hypot(dx, dz);
    if (d >= rad) continue;
    if (d > 1e-6) {
      lx = cx + (dx / d) * rad;
      lz = cz + (dz / d) * rad;
    } else {
      // the centre is inside the footprint: out through the nearest side
      const out = [lx - s.x0 + rad, s.x1 - lx + rad, lz - s.z0 + rad, s.z1 - lz + rad];
      const k = out.indexOf(Math.min(...out));
      if (k === 0) lx = s.x0 - rad;
      else if (k === 1) lx = s.x1 + rad;
      else if (k === 2) lz = s.z0 - rad;
      else lz = s.z1 + rad;
    }
  }
  if (lx === l.x && lz === l.y) return;
  const w = roomToWorld(r, lx, lz);
  // lose the speed that went into the wall
  const px = w.x - e.x,
    py = w.y - e.y;
  const pl = Math.hypot(px, py);
  if (pl > 1e-6) {
    const vn = (e.vx * px + e.vy * py) / pl;
    if (vn < 0) {
      e.vx -= (vn * px) / pl;
      e.vy -= (vn * py) / pl;
    }
  }
  e.x = w.x;
  e.y = w.y;
}

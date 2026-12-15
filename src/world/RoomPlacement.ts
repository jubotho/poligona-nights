import { M, closestT, pointInPolygon } from '../core/math';
import type { Vec2 } from '../core/math';
import type { Facing, InteriorDef, InteriorProp } from '../data/interiors';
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

/** The nearest wall of a solid building to a point: the point on it and the way into the building. */
function nearestWall(world: WorldMap, x: number, y: number, reach: number): { x: number; y: number; ix: number; iy: number } | null {
  let best: { x: number; y: number; ix: number; iy: number } | null = null,
    bestD = reach;
  for (const b of world.buildingGrid.query(x - reach, y - reach, x + reach, y + reach)) {
    if (b.canopy) continue;
    const pts = b.pts;
    for (let i = 0, n = pts.length; i < n; i++) {
      const a = pts[i]!,
        c = pts[(i + 1) % n]!;
      const t = closestT(x, y, a.x, a.y, c.x, c.y);
      const px = a.x + (c.x - a.x) * t,
        py = a.y + (c.y - a.y) * t;
      const d = Math.hypot(px - x, py - y);
      const len = Math.hypot(c.x - a.x, c.y - a.y);
      if (d >= bestD || len < 1e-6) continue;
      // the normal of the wall that points into this building
      let nx = -(c.y - a.y) / len,
        ny = (c.x - a.x) / len;
      if (!pointInPolygon(px + nx * 0.5 * M, py + ny * 0.5 * M, pts)) {
        nx = -nx;
        ny = -ny;
      }
      bestD = d;
      best = { x: px, y: py, ix: nx, iy: ny };
    }
  }
  return best;
}

export function placeRoom(world: WorldMap, def: InteriorDef): Room {
  const spot = world.locate(def.at)?.p ?? world.resolveAnchor(def.at);
  const wall = nearestWall(world, spot.x, spot.y, 25 * M);
  let x = spot.x,
    y = spot.y,
    ix = 1,
    iy = 0;
  if (wall) ({ x, y, ix, iy } = wall);
  else {
    // no building here (the procedural map): the room goes in the way the anchor faces
    const a = world.resolveAnchor(def.at);
    x = a.x;
    y = a.y;
    ix = Math.cos(a.angle);
    iy = Math.sin(a.angle);
  }
  const room: Room = { def, x, y, rx: -iy, ry: ix, ix, iy, inside: { x, y, angle: 0 }, outside: { x, y, angle: 0 }, solids: [] };
  const inP = roomToWorld(room, 0, 0.9),
    outP = roomToWorld(room, 0, -0.9);
  room.inside = { x: inP.x, y: inP.y, angle: Math.atan2(iy, ix) };
  room.outside = { x: outP.x, y: outP.y, angle: Math.atan2(-iy, -ix) };
  room.solids = def.props.filter((p) => p.solid).map(footprint);
  return room;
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

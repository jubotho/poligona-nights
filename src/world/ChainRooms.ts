import { M, dist } from '../core/math';
import type { Vec2 } from '../core/math';
import { BRANCH_APART, CHAINS, CHAIN_KINDS, HALL_SIZES, branchDef, branchId, entranceOf } from '../data/chains';
import type { ChainDef } from '../data/chains';
import type { InteriorDef } from '../data/interiors';
import { project } from './GeoProjection';
import type { Landmark } from './OsmParser';
import { placeRoomAt, roomAt } from './RoomPlacement';
import type { DoorWants, Room } from './RoomPlacement';
import type { WorldMap } from './WorldMap';

/** Two doors stand at least this far apart (m): one mall may hold two shops. */
const DOORS_APART = 6;
/** The big street a shop's front looks at: of this rank (`Road.rank`) or over, this near (m). */
const BIG_STREET = { rank: 6, near: 250 };

/** The chain a place on the map is a branch of. */
export function chainOf(p: { name: string; kind: string }): ChainDef | null {
  if (!CHAIN_KINDS.has(p.kind)) return null;
  const n = p.name.trim().toLowerCase();
  return CHAINS.find((c) => c.names.some((a) => n === a || (p.kind !== 'building' && n.startsWith(a + ' ')))) ?? null;
}

/** Every branch on the map, each once, in an order that is the map's own whatever way it was read. */
export function branchesOn(world: WorldMap): { chain: ChainDef; place: Landmark }[] {
  const out: { chain: ChainDef; place: Landmark }[] = [];
  for (const place of [...world.landmarks].sort((a, b) => a.id - b.id)) {
    const chain = chainOf(place);
    if (chain && !out.some((o) => o.chain === chain && dist(o.place.x, o.place.y, place.x, place.y) < BRANCH_APART * M)) out.push({ chain, place });
  }
  return out;
}

/** No building is mapped there (a new shop): its door stands half way to the nearest street, looking at it. */
function byTheRoad(world: WorldMap, def: InteriorDef, at: Vec2): Room | null {
  const road = world.nearestRoad(at.x, at.y, 120 * M);
  if (!road || road.dist < 1) return null;
  const ix = (at.x - road.x) / road.dist,
    iy = (at.y - road.y) / road.dist;
  const room = roomAt(def, { x: (at.x + road.x) / 2, y: (at.y + road.y) / 2, ix, iy });
  return world.isInsideBuilding(room.outside.x, room.outside.y) ? null : room;
}

/** The largest hall that fits by such a door, else the small one all the same (`chainRooms`). */
function hallFor(world: WorldMap, chain: ChainDef, place: Landmark, wants: DoorWants): Room | null {
  for (const size of HALL_SIZES) {
    const room = placeRoomAt(world, branchDef(branchId(chain.id, size, place.id))!, place, wants);
    if (room) return room;
  }
  return placeRoomAt(world, branchDef(branchId(chain.id, 'S', place.id))!, place, { ...wants, loose: true });
}

/**
 * A room for every branch of the chains (data/chains.ts) on the map: the largest hall that fits
 * in its building, its door clear of `taken` ones: by the real entrance where it is known, else on the
 * wall nearest the place, a street at it and the big street before it. Where none fits (a shop smaller on the map than
 * it is), the small one all the same: the street is hidden from inside, so nobody sees it stick out.
 */
export function chainRooms(world: WorldMap, taken: readonly Room[]): Room[] {
  const rooms = [...taken];
  const free = (x: number, y: number): boolean => rooms.every((r) => dist(r.x, r.y, x, y) > DOORS_APART * M);
  for (const { chain, place } of branchesOn(world)) {
    const real = entranceOf(place.id);
    let room = real && hallFor(world, chain, place, { free, entrance: project(real[0], real[1]) });
    if (!room) {
      const front = world.nearestRoad(place.x, place.y, BIG_STREET.near * M, (r) => !r.foot && r.rank >= BIG_STREET.rank);
      room = hallFor(world, chain, place, { free, ...(front ? { front } : {}) });
    }
    room ??= byTheRoad(world, branchDef(branchId(chain.id, 'S', place.id))!, place);
    if (room) rooms.push(room);
  }
  return rooms.slice(taken.length);
}

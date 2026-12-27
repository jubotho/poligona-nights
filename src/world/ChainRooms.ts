import { M, dist } from '../core/math';
import type { Vec2 } from '../core/math';
import { BRANCH_APART, CHAINS, CHAIN_KINDS, HALL_SIZES, branchDef, branchId } from '../data/chains';
import type { ChainDef } from '../data/chains';
import type { InteriorDef } from '../data/interiors';
import type { Landmark } from './OsmParser';
import { placeRoomAt, roomAt } from './RoomPlacement';
import type { Room } from './RoomPlacement';
import type { WorldMap } from './WorldMap';

/** Two doors stand at least this far apart (m): one mall may hold two shops. */
const DOORS_APART = 6;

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

/**
 * A room for every branch of the chains (data/chains.ts) on the map: the largest hall that fits
 * in its building, its door clear of `taken` ones. Where none fits (a shop smaller on the map than
 * it is), the small one all the same: the street is hidden from inside, so nobody sees it stick out.
 */
export function chainRooms(world: WorldMap, taken: readonly Room[]): Room[] {
  const rooms = [...taken];
  const free = (x: number, y: number): boolean => rooms.every((r) => dist(r.x, r.y, x, y) > DOORS_APART * M);
  for (const { chain, place } of branchesOn(world)) {
    let room: Room | null = null;
    for (const size of HALL_SIZES) {
      room = placeRoomAt(world, branchDef(branchId(chain.id, size, place.id))!, place, { free });
      if (room) break;
    }
    room ??= placeRoomAt(world, branchDef(branchId(chain.id, 'S', place.id))!, place, { free, loose: true });
    room ??= byTheRoad(world, branchDef(branchId(chain.id, 'S', place.id))!, place);
    if (room) rooms.push(room);
  }
  return rooms.slice(taken.length);
}

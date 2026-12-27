import { M } from '../core/math';
import { branchDef } from '../data/chains';
import { INTERIOR_BY_ID, INTERIORS } from '../data/interiors';
import type { InteriorDef } from '../data/interiors';
import { chainRooms } from './ChainRooms';
import { collideInRoom, placeRoom, roomAt } from './RoomPlacement';
import type { Room } from './RoomPlacement';
import { SpatialHashGrid } from './SpatialHashGrid';
import type { WorldMap } from './WorldMap';

/** A room as placed, by the id of its data: what the game server tells a browser of it (the rest follows from its data). */
export type RoomTold = Pick<Room, 'x' | 'y' | 'ix' | 'iy'> & { id: string };

/** The data of a room: a place of its own, or a branch of a chain. */
export const interiorOf = (id: string): InteriorDef | null => INTERIOR_BY_ID[id] ?? branchDef(id);

/**
 * The rooms behind real doors, placed once in the real buildings that hold them: the places
 * of data/interiors.ts and every branch of the chains (data/chains.ts). The same for every
 * player. Going in and out is each player's own (`game/Indoors.ts`).
 */
export class Rooms {
  readonly list: Room[];
  private readonly byId = new Map<string, Room>();
  /** By where one stands to go in: there is a hundred of them in the city, and a step asks. */
  private readonly doors = new SpatialHashGrid<Room>(60 * M);

  /** `told`: the rooms as the game server placed them (a browser holds too little of the map to place them itself). */
  constructor(world: WorldMap, told?: RoomTold[]) {
    if (told) this.list = told.flatMap(({ id, ...at }) => {
      const def = interiorOf(id);
      return def ? [roomAt(def, at)] : [];
    });
    else {
      const own = INTERIORS.map((d) => placeRoom(world, d));
      this.list = [...own, ...chainRooms(world, own)];
    }
    for (const r of this.list) {
      this.byId.set(r.def.id, r);
      this.doors.insert(r, r.outside.x, r.outside.y, r.outside.x, r.outside.y);
    }
  }

  /** The rooms as they stand, to tell a browser. */
  told(): RoomTold[] {
    return this.list.map(({ def, x, y, ix, iy }) => ({ id: def.id, x, y, ix, iy }));
  }

  room(id: string): Room | null {
    return this.byId.get(id) ?? null;
  }

  /** The nearest door to go in by within `r` (world px) of a point. */
  doorNear(x: number, y: number, r: number): Room | null {
    let best: Room | null = null,
      least = r;
    for (const o of this.doors.query(x - r, y - r, x + r, y + r)) {
      const d = Math.hypot(o.outside.x - x, o.outside.y - y);
      if (d < least) {
        least = d;
        best = o;
      }
    }
    return best;
  }

  /** Physics: someone in a room stays within its walls and out of its furniture. */
  collide(e: { indoor: string; x: number; y: number; vx: number; vy: number; radius: number }): void {
    const r = this.byId.get(e.indoor);
    if (r) collideInRoom(r, e);
  }
}

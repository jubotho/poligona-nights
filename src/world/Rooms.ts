import { INTERIOR_BY_ID, INTERIORS } from '../data/interiors';
import { collideInRoom, placeRoom } from './RoomPlacement';
import type { Room } from './RoomPlacement';
import type { WorldMap } from './WorldMap';

/** A room as placed, by the id of its data: what the game server tells a browser of it. */
export type RoomTold = Omit<Room, 'def'> & { id: string };

/**
 * The rooms behind real doors (data/interiors.ts), placed once in the real buildings
 * that hold them: the same for every player. Going in and out is each player's own
 * (`game/Indoors.ts`).
 */
export class Rooms {
  readonly list: Room[];
  private readonly byId = new Map<string, Room>();

  /** `told`: the rooms as the game server placed them (a browser holds too little of the map to place them itself). */
  constructor(world: WorldMap, told?: RoomTold[]) {
    this.list = told
      ? told.flatMap(({ id, ...at }) => (INTERIOR_BY_ID[id] ? [{ def: INTERIOR_BY_ID[id], ...at }] : []))
      : INTERIORS.map((d) => placeRoom(world, d));
    for (const r of this.list) this.byId.set(r.def.id, r);
  }

  /** The rooms as they stand, to tell a browser. */
  told(): RoomTold[] {
    return this.list.map(({ def, ...at }) => ({ id: def.id, ...at }));
  }

  room(id: string): Room | null {
    return this.byId.get(id) ?? null;
  }

  /** Physics: someone in a room stays within its walls and out of its furniture. */
  collide(e: { indoor: string; x: number; y: number; vx: number; vy: number; radius: number }): void {
    const r = this.byId.get(e.indoor);
    if (r) collideInRoom(r, e);
  }
}

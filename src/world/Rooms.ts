import { INTERIORS } from '../data/interiors';
import { collideInRoom, placeRoom } from './RoomPlacement';
import type { Room } from './RoomPlacement';
import type { WorldMap } from './WorldMap';

/**
 * The rooms behind real doors (data/interiors.ts), placed once in the real buildings
 * that hold them: the same for every player. Going in and out is each player's own
 * (`game/Indoors.ts`).
 */
export class Rooms {
  readonly list: Room[];
  private readonly byId = new Map<string, Room>();

  constructor(world: WorldMap) {
    this.list = INTERIORS.map((d) => placeRoom(world, d));
    for (const r of this.list) this.byId.set(r.def.id, r);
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

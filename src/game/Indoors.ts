import { M, dist } from '../core/math';
import { INTERIORS } from '../data/interiors';
import { TEXT } from '../data/text';
import { shopDialogId } from '../systems/shopDialog';
import { collideInRoom, facingDir, placeRoom, roomAngle, roomToWorld } from '../world/RoomPlacement';
import type { Room } from '../world/RoomPlacement';
import type { Game } from '../Game';

/** How close to a door you must stand to go through it. */
const DOOR_REACH = 1.8 * M;

const staffTag = (r: Room): string => 'staff:' + r.def.id;

/**
 * Going into the rooms of data/interiors.ts and out again. You stay where the room
 * really is (the map, the GPS and the street around keep working); `indoor` on the
 * player and on the people inside says who is in which room, the physics keeps them
 * within its walls and the 3D view draws the room instead of the street.
 */
export class Indoors {
  readonly rooms: Room[];
  private readonly byId = new Map<string, Room>();

  constructor(private readonly g: Game) {
    this.rooms = INTERIORS.map((d) => placeRoom(g.world, d));
    for (const r of this.rooms) this.byId.set(r.def.id, r);
  }

  room(id: string): Room | null {
    return this.byId.get(id) ?? null;
  }

  /** The room the player is in; null out in the street. */
  get here(): Room | null {
    const id = this.g.player.indoor;
    return id ? this.room(id) : null;
  }

  /** The door the player stands at, from the street (on foot) or from inside. */
  doorAt(): Room | null {
    const p = this.g.player;
    if (p.vehicle || p.dead) return null;
    const here = this.here;
    if (here) return dist(p.x, p.y, here.inside.x, here.inside.y) < DOOR_REACH ? here : null;
    for (const r of this.rooms) if (dist(p.x, p.y, r.outside.x, r.outside.y) < DOOR_REACH) return r;
    return null;
  }

  enter(r: Room): void {
    const g = this.g;
    const p = g.player;
    if (g.wanted.level > 0) {
      g.messages.notify(TEXT.notice.noEntryWanted, '#ff4d5e');
      g.audio.fail();
      return;
    }
    p.indoor = r.def.id;
    p.place(r.inside.x, r.inside.y, r.inside.angle);
    p.vx = p.vy = 0;
    p.lookYaw = r.inside.angle;
    p.lookPitch = 0;
    this.spawnStaff(r);
    g.audio.door(p.x, p.y);
    g.bus.emit('ROOM_ENTERED', { room: r.def.id });
  }

  exit(): void {
    const g = this.g;
    const r = this.here;
    const p = g.player;
    if (!r) {
      p.indoor = '';
      return;
    }
    p.indoor = '';
    p.place(r.outside.x, r.outside.y, r.outside.angle);
    p.vx = p.vy = 0;
    p.lookYaw = r.outside.angle;
    p.lookPitch = 0;
    for (const n of g.npcs) if (n.tag === staffTag(r)) n.alive = false;
    g.audio.door(p.x, p.y);
    g.bus.emit('ROOM_LEFT', { room: r.def.id });
  }

  /** Physics: someone in a room stays within its walls and out of its furniture. */
  collide(e: { indoor: string; x: number; y: number; vx: number; vy: number; radius: number }): void {
    const r = this.byId.get(e.indoor);
    if (r) collideInRoom(r, e);
  }

  /** The people of the room, afresh: whoever was left from an earlier visit goes first. */
  private spawnStaff(r: Room): void {
    const g = this.g;
    for (const n of g.npcs) if (n.tag === staffTag(r)) n.alive = false;
    for (const s of r.def.staff) {
      const at = roomToWorld(r, s.x, s.z);
      const d = facingDir(s.face);
      const n = g.spawnNpc(s.npc, at.x, at.y, { tag: staffTag(r), character: s.character });
      // spawnNpc keeps people out of buildings; this one works inside one
      n.place(at.x, at.y, roomAngle(r, d.x, d.y));
      n.indoor = r.def.id;
      n.brain = 'contact';
      n.talk = s.shop ? shopDialogId(s.shop) : '';
    }
  }
}

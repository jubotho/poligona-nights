import { M, dist } from '../core/math';
import { CHAIN_BY_ID, MARKET } from '../data/chains';
import { FOODS } from '../data/food';
import { offerOf } from '../systems/offers';
import { TEXT } from '../data/text';
import { shopDialogId } from '../systems/shopDialog';
import { facingDir, roomAngle, roomToWorld } from '../world/RoomPlacement';
import type { Room } from '../world/RoomPlacement';
import type { Slot } from './Slot';

/** How close to a door you must stand to go through it. */
const DOOR_REACH = 1.8 * M;

const staffTag = (r: Room): string => 'staff:' + r.def.id;

/**
 * One player going into the rooms of data/interiors.ts (`g.rooms`) and out again. You
 * stay where the room really is (the map, the GPS and the street around keep working);
 * `indoor` on the player and on the people inside says who is in which room, the
 * physics keeps them within its walls and the 3D view draws the room instead of the
 * street. The people who work there come with the first player in and go with the last out.
 */
export class Indoors {
  /** Foods bought since they came in (a shop's gift, `boughtFood`). */
  private bag = 0;

  constructor(private readonly s: Slot) {}

  /** The room the player is in; null out in the street. */
  get here(): Room | null {
    const id = this.s.player.indoor;
    return id ? this.s.g.rooms.room(id) : null;
  }

  /** The door the player stands at, from the street (on foot) or from inside. */
  doorAt(): Room | null {
    const p = this.s.player;
    if (p.vehicle || p.dead) return null;
    const here = this.here;
    if (here) return dist(p.x, p.y, here.inside.x, here.inside.y) < DOOR_REACH ? here : null;
    return this.s.g.rooms.doorNear(p.x, p.y, DOOR_REACH);
  }

  enter(r: Room): void {
    const s = this.s;
    const p = s.player;
    if (s.wanted.level > 0) {
      s.messages.notify(TEXT.notice.noEntryWanted, '#ff4d5e');
      s.audio.fail();
      return;
    }
    const first = !this.others(r);
    p.indoor = r.def.id;
    p.place(r.inside.x, r.inside.y, r.inside.angle);
    p.level = 0;
    p.vx = p.vy = 0;
    p.lookYaw = r.inside.angle;
    p.lookPitch = 0;
    if (first) this.spawnStaff(r);
    this.bag = 0;
    const chain = r.def.chain && CHAIN_BY_ID.get(r.def.chain);
    const offer = chain && offerOf(chain.shop, s.g.clock.day);
    if (offer) s.messages.notify(TEXT.shop.offerToday(offer.name), '#ffd83d');
    s.g.audio.door(p.x, p.y);
    s.bus.emit('ROOM_ENTERED', { room: r.def.id });
  }

  exit(): void {
    const s = this.s;
    const g = s.g;
    const r = this.here;
    const p = s.player;
    if (!r) {
      p.indoor = '';
      return;
    }
    p.indoor = '';
    p.place(r.outside.x, r.outside.y, r.outside.angle);
    p.level = 0;
    p.vx = p.vy = 0;
    p.lookYaw = r.outside.angle;
    p.lookPitch = 0;
    if (!this.others(r)) for (const n of g.npcs) if (n.tag === staffTag(r)) n.alive = false;
    g.audio.door(p.x, p.y);
    s.bus.emit('ROOM_LEFT', { room: r.def.id });
  }

  /** A food bought at a chain's till: every so many in one visit, one more is the shop's gift. */
  boughtFood(): void {
    const s = this.s;
    if (++this.bag < MARKET.gift) return;
    this.bag = 0;
    const room = FOODS.filter((d) => !s.inventory.full(d.id));
    if (!room.length) return;
    const d = s.g.rng.pick(room);
    s.inventory.add(d.id);
    s.messages.notify(TEXT.food.gift(d.name), '#8df09a');
  }

  /** Another player is in the room. */
  private others(r: Room): boolean {
    return this.s.g.slots.some((o) => o !== this.s && o.player.indoor === r.def.id);
  }

  /** The people of the room, afresh: whoever was left from an earlier visit goes first. */
  private spawnStaff(r: Room): void {
    const g = this.s.g;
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

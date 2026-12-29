// A room each player has to themselves (`own` in data/interiors.ts): one door, and behind it
// a place apart for everyone who goes in.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M } from '../src/core/math';
import { CHAIN_HALLS } from '../src/data/chains';
import { INTERIORS } from '../src/data/interiors';
import { Game } from '../src/Game';
import type { Slot } from '../src/game/Slot';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { roomBox, worldToRoom } from '../src/world/RoomPlacement';
import type { Room } from '../src/world/RoomPlacement';
import { OWN_ROOM, placeIn, roomIdOf } from '../src/world/Rooms';
import { WorldMap } from '../src/world/WorldMap';

const osm = JSON.parse(readFileSync(fileURLToPath(new URL('../data/map/osm.json', import.meta.url)), 'utf8')) as OsmData;
const world = new WorldMap(parseOsm(osm), 'baked');

/** Two players and a room with someone working in it, made everyone's own for the test. */
function two(): { g: Game; a: Slot; b: Slot; room: Room } {
  const g = new Game(world, new AudioSynth(), 7);
  const join = (): Slot => {
    const s = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
    s.state = 'playing';
    s.vehicleUse.leave(true);
    return s;
  };
  const room = g.rooms.list.find((r) => r.def.staff.length > 0)!;
  room.def = { ...room.def, own: true };
  return { g, a: join(), b: join(), room };
}

const staffIn = (g: Game, place: string): number => g.npcs.filter((n) => n.alive && n.indoor === place).length;

describe('A room of one\'s own', () => {
  it('names a place apart for each player, and the room either way', () => {
    const def = { ...INTERIORS[0]!, own: true };
    expect(placeIn(def, 3)).not.toBe(placeIn(def, 4));
    expect(roomIdOf(placeIn(def, 3))).toBe(def.id);
    expect(placeIn({ ...def, own: false }, 3)).toBe(def.id);
    expect(roomIdOf(def.id)).toBe(def.id);
    for (const d of [...INTERIORS, ...CHAIN_HALLS]) expect(d.id, d.id).not.toContain(OWN_ROOM);
  });

  it('two who go in by the same door are each alone in theirs', () => {
    const { g, a, b, room } = two();
    a.indoors.enter(room);
    b.indoors.enter(room);
    expect(a.player.indoor).not.toBe(b.player.indoor);
    expect(a.indoors.here).toBe(room);
    expect(b.indoors.here).toBe(room);
    // the people who work there: a set for each, gone with their own player
    expect(staffIn(g, a.player.indoor)).toBe(room.def.staff.length);
    expect(staffIn(g, b.player.indoor)).toBe(room.def.staff.length);
    const bs = b.player.indoor;
    a.indoors.exit();
    expect(a.player.indoor).toBe('');
    expect(g.npcs.filter((n) => n.alive && n.tag.startsWith('staff:')).every((n) => n.indoor === bs)).toBe(true);
    expect(staffIn(g, bs)).toBe(room.def.staff.length);
    b.indoors.exit();
    expect(g.npcs.some((n) => n.alive && n.tag.startsWith('staff:'))).toBe(false);
  });

  it('keeps them within its walls, and they do not push each other', () => {
    const { g, a, b, room } = two();
    a.indoors.enter(room);
    b.indoors.enter(room);
    // both on the same spot: in one place they would be pushed apart
    b.player.place(a.player.x, a.player.y, 0);
    const at = { x: a.player.x, y: a.player.y };
    for (let i = 0; i < 30; i++) g.step(1 / 60);
    expect(Math.hypot(a.player.x - at.x, a.player.y - at.y)).toBeLessThan(0.2 * M);
    expect(Math.hypot(b.player.x - at.x, b.player.y - at.y)).toBeLessThan(0.2 * M);
    // (in a room that is everyone's they are)
    const shared = two();
    shared.room.def = { ...shared.room.def, own: false };
    shared.a.indoors.enter(shared.room);
    shared.b.indoors.enter(shared.room);
    shared.b.player.place(shared.a.player.x + 1, shared.a.player.y, 0);
    for (let i = 0; i < 30; i++) shared.g.step(1 / 60);
    expect(Math.hypot(shared.a.player.x - shared.b.player.x, shared.a.player.y - shared.b.player.y)).toBeGreaterThan(0.3 * M);
    // out through the back wall: held in
    const box = roomBox(room.def);
    a.player.place(room.x + room.ix * (box.z1 + 5) * M, room.y + room.iy * (box.z1 + 5) * M, 0);
    g.step(1 / 60);
    expect(worldToRoom(room, a.player.x, a.player.y).y).toBeLessThanOrEqual(box.z1);
  });
});

// Coming back where one was (game/Whereabouts.ts): the place in the save, and a fresh
// player put back there, on foot, at a room's door or behind the wheel of their own car.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M, dist } from '../src/core/math';
import { parseSave } from '../src/core/SaveSystem';
import type { SaveData } from '../src/core/SaveSystem';
import { WORLD_CONFIG } from '../src/data/world';
import { Game } from '../src/Game';
import type { Slot } from '../src/game/Slot';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

const osm = JSON.parse(readFileSync(fileURLToPath(new URL('../data/map/osm.json', import.meta.url)), 'utf8')) as OsmData;
const world = new WorldMap(parseOsm(osm), 'baked');

function play(): { g: Game; me: Slot } {
  const g = new Game(world, new AudioSynth(), 7);
  const me = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  me.state = 'playing';
  return { g, me };
}

/** The save as it goes to the server and comes back from its store. */
function saved(me: Slot): SaveData {
  return parseSave(JSON.parse(JSON.stringify({ ...me.session.data(), version: 1, savedAt: 1 })))!;
}

/** A fresh player given `save`, as the server lets a name in. */
function back(save: SaveData): { g: Game; me: Slot } {
  const fresh = play();
  fresh.me.session.restore(save);
  return fresh;
}

/** A spot on a street some way from the start. */
function street(me: Slot): { x: number; y: number; angle: number } {
  const r = world.nearestRoad(me.player.x + 220 * M, me.player.y + 60 * M, 120 * M, (o) => !o.foot)!;
  return { x: r.x, y: r.y, angle: r.angle };
}

describe('coming back where one was', () => {
  it('on foot: where they stood, looking the same way', () => {
    const { me } = play();
    const at = street(me);
    me.vehicleUse.leave(true);
    me.player.place(at.x, at.y, 1.2);
    const save = saved(me);
    expect(save.place).toEqual({ x: Math.round(at.x), y: Math.round(at.y), angle: 1.2 });
    const { me: you } = back(save);
    expect(you.player.vehicle).toBeNull();
    expect(dist(you.player.x, you.player.y, at.x, at.y)).toBeLessThan(1);
    expect(you.player.lookYaw).toBeCloseTo(1.2);
  });

  it('in their own car: behind its wheel where they left it, the same model and paint, none left at the start', () => {
    const { me } = play();
    const car = me.vehicleUse.homeCar!;
    expect(me.player.vehicle).toBe(car);
    const at = street(me);
    car.place(at.x, at.y, at.angle);
    const save = saved(me);
    expect(save.place?.car).toEqual({ vehicle: car.def.id, color: car.color });
    const { g, me: you } = back(save);
    const mine = you.player.vehicle!;
    expect(mine).toBe(you.vehicleUse.homeCar);
    expect(you.driving).toBe(mine);
    expect([mine.def.id, mine.color]).toEqual([car.def.id, car.color]);
    expect(dist(mine.x, mine.y, at.x, at.y)).toBeLessThan(2 * M);
    // only one car of theirs: the one parked at the start went, and their second car came along
    const second = you.vehicleUse.besideCar!;
    expect(g.vehicles.filter((v) => v.alive && v.owner === you.id && v.persistent && v !== second)).toHaveLength(1);
    expect(dist(second.x, second.y, mine.x, mine.y)).toBeLessThan(160 * M);
    expect(second.driver).not.toBe('player');
  });

  it('their second car stands beside them at the start, and brings them back behind its wheel', () => {
    const { me } = play();
    const second = me.vehicleUse.besideCar!;
    expect(second.def.id).toBe(WORLD_CONFIG.starterVehicle.beside);
    // near, and parked out of the traffic: off the boulevard's carriageway
    expect(dist(second.x, second.y, me.player.x, me.player.y)).toBeLessThan(60 * M);
    expect(world.isInsideBuilding(second.x, second.y)).toBe(false);
    expect(world.roadClearance(second.x, second.y, 10 * M, (r) => r.drivable && r.cls === 'trunk')).toBeGreaterThan(0);
    me.vehicleUse.leave(true);
    me.vehicleUse.enter(second);
    const at = street(me);
    second.place(at.x, at.y, at.angle);
    const save = saved(me);
    expect(save.place?.car?.vehicle).toBe(second.def.id);
    const { me: you } = back(save);
    expect(you.player.vehicle).toBe(you.vehicleUse.besideCar);
    expect(dist(you.player.x, you.player.y, at.x, at.y)).toBeLessThan(2 * M);
  });

  it('in a car they bought: behind its wheel; their home car waits at the start', () => {
    const { me } = play();
    const at = street(me);
    const bought = me.garage.give('octavia', at, '#123456');
    me.vehicleUse.leave(true);
    me.vehicleUse.enter(bought);
    const save = saved(me);
    expect(save.place?.car).toEqual({ vehicle: 'octavia', color: '#123456' });
    const { me: you } = back(save);
    expect(you.player.vehicle?.def.id).toBe('octavia');
    expect(you.garage.cars).toContain(you.player.vehicle);
    const home = you.vehicleUse.homeCar!;
    const start = world.resolveAnchor(WORLD_CONFIG.starterVehicle.at);
    expect(home.alive && dist(home.x, home.y, start.x, start.y) < 20 * M).toBe(true);
  });

  it('in a car not theirs: on foot where it was, the car left behind', () => {
    const { g, me } = play();
    const at = street(me);
    me.vehicleUse.leave(true);
    const taken = g.spawnVehicle('golf', at.x, at.y, at.angle);
    me.vehicleUse.enter(taken);
    const save = saved(me);
    expect(save.place?.car).toBeUndefined();
    const { me: you } = back(save);
    expect(you.player.vehicle).toBeNull();
    expect(dist(you.player.x, you.player.y, at.x, at.y)).toBeLessThan(1);
  });

  it('in a room: at its door, outside', () => {
    const { g, me } = play();
    const room = g.rooms.list[0]!;
    me.vehicleUse.leave(true);
    me.indoors.enter(room);
    expect(me.player.indoor).toBe(room.def.id);
    const save = saved(me);
    expect(save.place).toEqual({ x: Math.round(room.outside.x), y: Math.round(room.outside.y), angle: Math.round(room.outside.angle * 1000) / 1000 });
    const { me: you } = back(save);
    expect(you.player.indoor).toBe('');
    expect(dist(you.player.x, you.player.y, room.outside.x, room.outside.y)).toBeLessThan(1);
  });

  it('knocked out or arrested: where they were before, never where they went down', () => {
    const { me } = play();
    const at = street(me);
    me.vehicleUse.leave(true);
    me.player.place(at.x, at.y, 0);
    const before = saved(me).place;
    me.player.place(at.x + 40 * M, at.y, 0);
    me.life.busted();
    expect(saved(me).place).toEqual(before);
  });

  it('a place in a wall is put out on the street; one off the map, or not a place, is left alone', () => {
    const { me } = play();
    const b = world.buildings.find((o) => !o.canopy && world.isInsideBuilding(o.center.x, o.center.y))!;
    const inWall = b.center;
    const save = { ...saved(me), place: { x: inWall.x, y: inWall.y, angle: 0 } };
    const { me: you } = back(save);
    expect(world.isInsideBuilding(you.player.x, you.player.y)).toBe(false);
    expect(dist(you.player.x, you.player.y, inWall.x, inWall.y)).toBeLessThan(80 * M);

    const start = world.resolveAnchor(WORLD_CONFIG.playerStart);
    const away = back({ ...saved(me), place: { x: 1e9, y: 1e9, angle: 0 } });
    expect(away.me.player.vehicle).toBe(away.me.vehicleUse.homeCar);
    expect(dist(away.me.player.x, away.me.player.y, start.x, start.y)).toBeLessThan(20 * M);
    expect(parseSave({ ...saved(me), version: 1, place: { x: 'a', y: 2, angle: 0 } })?.place).toBeUndefined();
    expect(parseSave({ ...saved(me), version: 1, place: { x: 1, y: 2, angle: 0, car: { vehicle: 'x'.repeat(200), color: 'red' } } })?.place).toEqual({ x: 1, y: 2, angle: 0 });
    // a model that is no car of theirs: on foot there
    const odd = back({ ...saved(me), place: { x: start.x + 30 * M, y: start.y, angle: 0, car: { vehicle: 'police', color: '#fff' } } });
    expect(odd.me.player.vehicle).toBeNull();
  });
});

// The simulation runs with no browser: the game server will run this same `Game` in
// Node, fed with commands from the network. Nothing here may need a window, a canvas,
// Web Audio or the 3D view.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M, dist } from '../src/core/math';
import { QUESTS } from '../src/data/quests';
import { Game } from '../src/Game';
import type { Slot } from '../src/game/Slot';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

function headlessWorld(seed: number): Game {
  const file = fileURLToPath(new URL('../public/poligona_map.json', import.meta.url));
  const world = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');
  return new Game(world, new AudioSynth(), seed);
}

/** A player with no browser: commands from nowhere (the network, later), sound into nothing. */
const join = (g: Game): Slot => g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });

function headlessGame(seed: number): { g: Game; me: Slot } {
  const g = headlessWorld(seed);
  return { g, me: join(g) };
}

/** Run the world for `seconds` of simulation while every player holds the throttle. */
function run(g: Game, seconds: number): void {
  for (const s of g.slots) {
    s.state = 'playing';
    s.input.hold('up');
  }
  for (let i = 0; i < seconds * 60; i++) {
    g.step(1 / 60);
    for (const s of g.slots) s.input.endFrame();
  }
}

/** Drive with the throttle held for `seconds` of simulation; where the player ends up. */
function drive(game: { g: Game; me: Slot }, seconds: number): { x: number; y: number; cars: number } {
  run(game.g, seconds);
  return { x: game.me.player.x, y: game.me.player.y, cars: game.g.vehicles.length };
}

/** Moving ambient cars within `r` of a point. */
const trafficNear = (g: Game, x: number, y: number, r: number): number =>
  g.vehicles.filter((v) => v.alive && v.brain?.kind === 'traffic' && dist(v.x, v.y, x, y) < r).length;

describe('the simulation without a browser', () => {
  it('runs in Node: the streets fill and the commands drive the car', () => {
    const game = headlessGame(7);
    const p = game.me.player;
    const x0 = p.x;
    const y0 = p.y;
    expect(p.vehicle).not.toBeNull();
    const end = drive(game, 5);
    expect(end.cars).toBeGreaterThan(5);
    expect(Math.hypot(end.x - x0, end.y - y0)).toBeGreaterThan(50);
  });

  it('replays: the same seed and the same commands give the same game', () => {
    const a = drive(headlessGame(42), 4);
    const b = drive(headlessGame(42), 4);
    expect(b).toEqual(a);
  });

  it('holds two players: each drives their own car, the streets fill round both, their quests are their own', () => {
    const g = headlessWorld(11);
    g.shared = true;
    const a = join(g);
    const b = join(g);
    expect(g.slots.length).toBe(2);
    expect(a.id).not.toBe(b.id);

    // the second player starts across the district, in a car of their own
    const start = a.focus();
    const hit = g.world.nav.nearestEdge(start.x + 380 * M, start.y + 160 * M, 250 * M, (e) => e.traffic && e.from.core && e.to.core)!;
    expect(hit).toBeTruthy();
    const angle = Math.atan2(hit.edge.dirY, hit.edge.dirX);
    const carB = b.player.vehicle!;
    expect(carB).not.toBe(a.player.vehicle);
    carB.place(hit.x, hit.y, angle);
    b.player.place(hit.x, hit.y, angle);
    b.player.lookYaw = angle;
    expect(g.driverOf(a.player.vehicle!)).toBe(a);
    expect(g.driverOf(carB)).toBe(b);

    const a0 = { ...a.focus() },
      b0 = { ...b.focus() };
    run(g, 6);
    expect(dist(a.focus().x, a.focus().y, a0.x, a0.y)).toBeGreaterThan(50);
    expect(dist(b.focus().x, b.focus().y, b0.x, b0.y)).toBeGreaterThan(50);
    expect(trafficNear(g, a.focus().x, a.focus().y, 200 * M)).toBeGreaterThan(5);
    expect(trafficNear(g, b.focus().x, b.focus().y, 200 * M)).toBeGreaterThan(5);

    // a quest of the first player: the second one takes its car, dies, is arrested — nothing happens to it
    const first = QUESTS[0]!;
    expect(a.quests.start(first.id)).toBe(true);
    const tag = first.steps[0]!.tag!;
    const car = g.vehicles.find((v) => v.tag === tag && v.alive)!;
    expect(car.owner).toBe(a.id);
    b.vehicleUse.leave(true);
    b.player.place(car.x, car.y + 3 * M);
    b.vehicleUse.enter(car);
    expect(b.player.vehicle).toBe(car);
    b.bus.emit('PLAYER_DIED', { cause: 'test' });
    b.bus.emit('PLAYER_BUSTED', {});
    run(g, 0.5);
    expect(a.quests.active?.def.id).toBe(first.id);
    expect(a.quests.active?.index).toBe(0);
    expect(b.quests.active).toBeNull();

    // the same event on the first player's own bus does advance it
    a.bus.emit('VEHICLE_ENTERED', { vehicle: car, stolen: true });
    run(g, 0.1);
    expect(a.quests.active?.index).toBe(1);

    // a player leaves: what was theirs goes, the other plays on
    g.removeSlot(a);
    expect(g.slots.length).toBe(1);
    expect(g.slots[0]).toBe(b);
    expect(g.vehicles.some((v) => v.alive && v.owner === a.id)).toBe(false);
    run(g, 1);
    expect(b.player.vehicle).toBe(car);
  });
});

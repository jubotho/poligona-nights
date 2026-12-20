// A car a quest sends somewhere (the `drive` verb, the `errand` brain): it drives itself along
// the roads to where it was sent and stops there; a taxi to follow, a rival in a race.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M, dist } from '../src/core/math';
import { Game } from '../src/Game';
import { sendCar } from '../src/systems/Errands';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import type { NavNode } from '../src/world/NavGraph';
import { WorldMap } from '../src/world/WorldMap';

const osm = JSON.parse(readFileSync(fileURLToPath(new URL('../data/map/osm.json', import.meta.url)), 'utf8')) as OsmData;
const world = new WorldMap(parseOsm(osm), 'baked');

describe('a car sent on an errand', () => {
  it('drives itself along the roads to where it was sent, and stops there', () => {
    const g = new Game(world, new AudioSynth(), 5);
    const me = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
    me.state = 'playing';
    const lm = world.findLandmark('кв. Полигона')!;
    const start = world.nav.nearestEdge(lm.x, lm.y, 300 * M, (e) => e.from.core && e.to.core)!;
    const goal = world.nav.nearestEdge(lm.x + 500 * M, lm.y + 200 * M, 300 * M, (e) => e.from.core && e.to.core)!;
    const v = g.spawnVehicle('taxi', start.x, start.y, Math.atan2(start.edge.dirY, start.edge.dirX), { tag: 'taxi', owner: me.id });
    v.persistent = true;
    // the player stands by it, so the streets round it live
    me.player.place(start.x + 6 * M, start.y + 6 * M, 0);
    // its way is asked of the routes everyone shares, once (again only when it is off it)
    let asked = 0;
    const ask = g.routes.ask.bind(g.routes);
    g.routes.ask = (...a) => (asked++, ask(...a));
    sendCar(v, goal.x, goal.y, 1);
    const from = dist(v.x, v.y, goal.x, goal.y) / M;
    let moved = 0;
    for (let i = 0; i < 90 * 60 && v.brain?.state !== 'deployed'; i++) {
      const x = v.x, y = v.y;
      g.step(1 / 60);
      me.input.endFrame();
      moved += dist(x, y, v.x, v.y) / M;
      if (i % 600 === 0) me.player.place(v.x + 8 * M, v.y + 8 * M, 0);
    }
    const left = dist(v.x, v.y, goal.x, goal.y) / M;
    expect({ from: Math.round(from), moved: Math.round(moved), left: Math.round(left), state: v.brain?.state }).toMatchObject({ state: 'deployed' });
    expect(left).toBeLessThan(10);
    expect(Math.abs(v.speed)).toBeLessThan(1 * M);
    expect(asked).toBeLessThanOrEqual(3);
  });

  it('with `wait`, its driver waits at the wheel; sent off, it is away at once (a race starts)', () => {
    const g = new Game(world, new AudioSynth(), 6);
    const me = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
    me.state = 'playing';
    const lm = world.findLandmark('кв. Полигона')!;
    const start = world.nav.nearestEdge(lm.x - 300 * M, lm.y, 300 * M, (e) => e.from.core && e.to.core)!;
    const goal = world.nav.nearestEdge(lm.x + 600 * M, lm.y - 300 * M, 300 * M, (e) => e.from.core && e.to.core)!;
    const v = g.spawnVehicle('golf', start.x, start.y, Math.atan2(start.edge.dirY, start.edge.dirX), { tag: 'rival', owner: me.id });
    me.player.place(start.x + 6 * M, start.y + 6 * M, 0);
    const run = (n: number): void => {
      for (let i = 0; i < n; i++) {
        g.step(1 / 60);
        me.input.endFrame();
      }
    };
    sendCar(v, goal.x, goal.y, 1, true);
    run(120);
    expect(v.driver).toBe('ai');
    expect(dist(v.x, v.y, start.x, start.y) / M).toBeLessThan(1);
    sendCar(v, goal.x, goal.y, 1);
    let moved = 0;
    for (let i = 0; i < 60 * 6; i++) {
      const x = v.x, y = v.y;
      run(1);
      moved += dist(x, y, v.x, v.y) / M;
    }
    expect(moved).toBeGreaterThan(30);
  });

  it('slows to turn into a way that bends hard off its nose, never circling the corner', () => {
    const g = new Game(world, new AudioSynth(), 7);
    const me = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
    me.state = 'playing';
    // an open spot: no wall within 40 m all round
    const lm = world.findLandmark('кв. Полигона')!;
    let at: { x: number; y: number } | null = null;
    for (let r = 0; r < 800 && !at; r += 20)
      for (let k = 0; k < 24 && !at; k++) {
        const x = lm.x + Math.cos((k / 24) * Math.PI * 2) * r * M, y = lm.y + Math.sin((k / 24) * Math.PI * 2) * r * M;
        const open = Array.from({ length: 16 }, (_, i) => (i / 16) * Math.PI * 2).every((a) => !world.raycast(x, y, x + Math.cos(a) * 40 * M, y + Math.sin(a) * 40 * M));
        if (open && !world.isInsideBuilding(x, y)) at = { x, y };
      }
    expect(at).not.toBeNull();
    const v = g.spawnVehicle('taxi', at!.x, at!.y, 0, { tag: 'taxi', owner: me.id });
    v.persistent = true;
    for (const o of g.vehicles) if (o !== v) o.alive = false;
    me.player.place(at!.x, at!.y + 30 * M, 0);
    sendCar(v, at!.x + 900 * M, at!.y, 1);
    // going at 11 m/s, its next corner 10 m away, well off to its left (as at a tight bend of the streets)
    const corner = { x: at!.x + Math.cos(-1.6) * 10 * M, y: at!.y + Math.sin(-1.6) * 10 * M, core: true };
    const after = { x: corner.x - 60 * M, y: corner.y - 60 * M, core: true };
    v.brain!.path = [corner, after] as unknown as NavNode[];
    v.brain!.pathI = 0;
    v.vx = 11 * M;
    let t = 0;
    for (; t < 8 * 60 && v.brain!.pathI === 0; t++) {
      for (const o of g.vehicles) if (o !== v) o.alive = false;
      g.step(1 / 60);
      me.input.endFrame();
    }
    // it got there and on (a car going round and round it never comes within reach)
    expect(v.brain!.pathI).toBe(1);
    expect(t / 60).toBeLessThan(6);
  });
});


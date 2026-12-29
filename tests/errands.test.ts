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
import type { Vehicle } from '../src/entities/Vehicle';
import type { NavNode } from '../src/world/NavGraph';
import { WorldMap } from '../src/world/WorldMap';

const osm = JSON.parse(readFileSync(fileURLToPath(new URL('../data/map/osm.json', import.meta.url)), 'utf8')) as OsmData;
const world = new WorldMap(parseOsm(osm), 'baked');

/** A spot with no wall within 40 m all round, near the district's middle. */
function openSpot(): { x: number; y: number } {
  const lm = world.findLandmark('кв. Полигона')!;
  for (let r = 0; r < 800; r += 20)
    for (let k = 0; k < 24; k++) {
      const x = lm.x + Math.cos((k / 24) * Math.PI * 2) * r * M, y = lm.y + Math.sin((k / 24) * Math.PI * 2) * r * M;
      const open = Array.from({ length: 16 }, (_, i) => (i / 16) * Math.PI * 2).every((a) => !world.raycast(x, y, x + Math.cos(a) * 40 * M, y + Math.sin(a) * 40 * M));
      if (open && !world.isInsideBuilding(x, y)) return { x, y };
    }
  throw new Error('no open spot');
}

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
    // over nine seeds it took 74 to 94 s, as the traffic lets it
    for (let i = 0; i < 120 * 60 && v.brain?.state !== 'deployed'; i++) {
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
  }, 30_000);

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
    const at = openSpot();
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

  it('past the last junction of its way it goes on to where it was sent, never back round that junction', () => {
    const g = new Game(world, new AudioSynth(), 9);
    const me = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
    me.state = 'playing';
    const at = openSpot();
    const v = g.spawnVehicle('taxi', at.x - 37 * M, at.y, 0, { tag: 'taxi', owner: me.id });
    v.persistent = true;
    me.player.place(at.x, at.y + 30 * M, 0);
    const goal = { x: at.x + 36 * M, y: at.y };
    sendCar(v, goal.x, goal.y, 1);
    // the junction nearest its goal is 60 m short of it
    v.brain!.path = [{ x: at.x - 24 * M, y: at.y, core: true }] as unknown as NavNode[];
    let t = 0;
    for (; t < 40 * 60 && v.brain!.state !== 'deployed'; t++) {
      for (const o of g.vehicles) if (o !== v) o.alive = false;
      g.step(1 / 60);
      me.input.endFrame();
    }
    expect({ state: v.brain!.state, there: dist(v.x, v.y, goal.x, goal.y) < 10 * M, soon: t / 60 < 20 }).toEqual({ state: 'deployed', there: true, soon: true });
  });

  // what stood in its way and what became of the two: knocks to the errand's car, how far the other was shoved (m)
  const past = (g: Game, me: ReturnType<Game['addSlot']>, v: Vehicle, parked: Vehicle, secs: number): { arrived: boolean; secs: number; knocks: number; shoved: number } => {
    const at = { x: parked.x, y: parked.y };
    let t = 0, knocks = 0;
    for (; t < secs * 60 && v.brain!.state !== 'deployed'; t++) {
      for (const o of g.vehicles) if (o !== v && o !== parked) o.alive = false;
      const health = v.health;
      g.step(1 / 60);
      me.input.endFrame();
      if (v.health < health) knocks++;
    }
    return { arrived: v.brain!.state === 'deployed', secs: Math.round(t / 60), knocks, shoved: +(dist(parked.x, parked.y, at.x, at.y) / M).toFixed(1) };
  };

  it('goes round a car parked in its lane on a narrow street, without a knock', () => {
    const lm = world.findLandmark('кв. Полигона')!;
    // a two-way street of one lane each way, under 7 m from kerb to kerb, straight for 80 m
    const e = world.nav.nearestEdge(lm.x, lm.y, 900 * M, (o) => o.from.core && o.to.core && o.traffic && !o.road.oneway && o.road.level === 0 && o.road.width < 7 * M && o.length > 80 * M)!.edge;
    const on = (along: number, right: number): { x: number; y: number } => ({ x: e.from.x + (e.dirX * along - e.dirY * right) * M, y: e.from.y + (e.dirY * along + e.dirX * right) * M });
    const yaw = Math.atan2(e.dirY, e.dirX);
    // by the kerb, half on the carriageway; right where the errand drives; and askew, its tail out in the lane
    for (const [right, askew] of [[2.5, 0], [1.5, 0], [1.5, 0.5], [2.5, 0.5]] as const) {
      const g = new Game(world, new AudioSynth(), 11);
      const me = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
      me.state = 'playing';
      const from = on(6, 1.2);
      const v = g.spawnVehicle('taxi', from.x, from.y, yaw, { tag: 'taxi', owner: me.id });
      for (const o of g.vehicles) if (o !== v) o.alive = false;
      const spot = on(40, right);
      const parked = g.spawnVehicle('golf', spot.x, spot.y, yaw + askew);
      parked.parked = true;
      parked.persistent = true;
      me.player.place(from.x - e.dirX * 20 * M, from.y - e.dirY * 20 * M, 0);
      sendCar(v, e.to.x, e.to.y, 0.8);
      v.brain!.path = [e.from, e.to];
      v.brain!.pathI = 1;
      // (it takes 7 s; backing off and trying again, far longer)
      expect({ right, askew, ...past(g, me, v, parked, 30) }).toEqual({ right, askew, arrived: true, secs: expect.any(Number), knocks: 0, shoved: 0 });
      expect(v.health).toBe(v.def.health);
    }
  });

  it('a car parked under its nose, its way off to the left: it backs off and goes round on that side, never shoving it along', () => {
    const g = new Game(world, new AudioSynth(), 12);
    const me = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
    me.state = 'playing';
    const at = openSpot();
    const v = g.spawnVehicle('taxi', at.x, at.y, 0, { tag: 'taxi', owner: me.id });
    for (const o of g.vehicles) if (o !== v) o.alive = false;
    // 0.3 m of room before it, its middle a little to the left of the taxi's nose
    const parked = g.spawnVehicle('golf', at.x + v.halfL + 2.4 * M, at.y - 0.3 * M, 0.3);
    parked.parked = true;
    parked.persistent = true;
    me.player.place(at.x, at.y + 30 * M, 0);
    // its way: sharp left 30 m, then on (as a taxi called to a kerb that has to turn off at once)
    const goal = { x: at.x + 20 * M, y: at.y - 36 * M };
    sendCar(v, goal.x, goal.y, 0.8);
    v.brain!.path = [{ x: at.x - 6 * M, y: at.y, core: true }, { x: at.x + 20 * M, y: at.y - 30 * M, core: true }] as unknown as NavNode[];
    v.brain!.pathI = 1;
    expect(past(g, me, v, parked, 30)).toEqual({ arrived: true, secs: expect.any(Number), knocks: 0, shoved: 0 });
  });

  it('waiting at a race\'s start with its way behind it, it lines up meanwhile and is off along it', () => {
    const lined = (lineUp: boolean): { gained: number; moved: number; waiting: string } => {
      const g = new Game(world, new AudioSynth(), 8);
      const me = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
      me.state = 'playing';
      const at = openSpot();
      const v = g.spawnVehicle('golf', at.x, at.y, 0, { tag: 'rival', owner: me.id });
      me.player.place(at.x, at.y + 30 * M, 0);
      const run = (n: number): void => {
        for (let i = 0; i < n; i++) {
          for (const o of g.vehicles) if (o !== v) o.alive = false;
          g.step(1 / 60);
          me.input.endFrame();
        }
      };
      // its way, asked from the junction 9 m ahead, comes straight back past it (as at some starts)
      const goal = { x: at.x - 600 * M, y: at.y };
      sendCar(v, goal.x, goal.y, 1, true, lineUp);
      const node = (dx: number): NavNode => ({ x: at.x + dx * M, y: at.y, core: true }) as unknown as NavNode;
      v.brain!.path = [node(9), node(-35), node(-600)];
      v.brain!.pathI = 0;
      run(60 * 10);
      const moved = dist(v.x, v.y, at.x, at.y) / M;
      const waiting = v.brain!.state;
      const before = dist(v.x, v.y, goal.x, goal.y) / M;
      sendCar(v, goal.x, goal.y, 1);
      run(60 * 4);
      return { gained: before - dist(v.x, v.y, goal.x, goal.y) / M, moved, waiting };
    };
    const lining = lined(true);
    // it turned round where it stood, still waiting for the start; then it drives along its way at once
    expect(lining.waiting).toBe('deployed');
    expect(lining.moved).toBeLessThan(15);
    expect(lining.gained).toBeGreaterThan(25);
    // a car that only waits drives to that junction, turns round there, and has not got as far
    expect(lined(false).gained).toBeLessThan(lining.gained - 10);
  });
});

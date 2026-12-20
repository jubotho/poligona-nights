// Frost (docs/tasks/frost.md): snowballs chill and freeze people for a few seconds, never
// hurt them; a frozen person stands still and thaws, then cannot be frozen again for a
// moment; freezing a passer-by is a crime; players freeze each other only when both play
// with ice; and the shared world tells a browser the shots and everyone's frost.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M } from '../src/core/math';
import { FROST, ICE, getThrower } from '../src/data/frost';
import type { Npc } from '../src/entities/Npc';
import { breakOut, chill, iceCode, newFrost, pace, readIce, stepFrost } from '../src/entities/frost';
import { Game } from '../src/Game';
import { runAction } from '../src/game/Actions';
import { playIntent } from '../src/game/Intents';
import type { Slot } from '../src/game/Slot';
import type { NetClient } from '../src/net/NetClient';
import type { ClientMsg, ServerMsg, Snapshot } from '../src/net/protocol';
import { Seat } from '../src/net/Seat';
import { SharedClient } from '../src/net/SharedClient';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

const file = fileURLToPath(new URL('../data/map/osm.json', import.meta.url));
const world = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');
const DT = 1 / 60;

/** An open stretch of road: a point on it and the way it runs. */
function road(): { x: number; y: number; dx: number; dy: number } {
  const b = world.bounds;
  const hit = world.nav.nearestEdge((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, 400 * M, (e) => e.from.core && e.to.core && e.road.width > 7 * M)!;
  return { x: hit.x, y: hit.y, dx: hit.edge.dirX, dy: hit.edge.dirY };
}

/** A game alone with its player on foot on the road, nothing else about. */
function alone(): { g: Game; s: Slot } {
  const g = new Game(world, new AudioSynth(), 5);
  const s = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
  s.state = 'playing';
  if (s.player.vehicle) s.vehicleUse.leave(true);
  g.vehicles.length = 0;
  g.npcs.length = 0;
  g.rebuildGrids();
  const r = road();
  s.player.place(r.x, r.y, Math.atan2(r.dy, r.dx));
  return { g, s };
}

/** Hold the trigger for `secs`, aiming at (x, y). */
function throwAt(g: Game, s: Slot, x: number, y: number, secs: number): void {
  s.input.hold('fire', true);
  for (let t = 0; t < secs; t += DT) {
    s.player.aimX = x;
    s.player.aimY = y;
    s.player.lookYaw = Math.atan2(y - s.player.y, x - s.player.x);
    g.step(DT);
  }
  s.input.hold('fire', false);
}

describe('a body’s frost', () => {
  it('two snowballs freeze; a freeze holds, thaws, and then nobody can freeze them for a moment', () => {
    const f = newFrost();
    const ball = getThrower('snowball');
    expect(chill(f, ball.cold, ball.freeze)).toBe('chill');
    expect(pace(f)).toBeLessThan(1);
    expect(chill(f, ball.cold, ball.freeze)).toBe('froze');
    expect(pace(f)).toBe(0);
    for (let t = 0; t < ball.freeze - 0.1; t += DT) expect(stepFrost(f, DT)).toBe(false);
    let thawed = false;
    for (let t = 0; t < 0.3; t += DT) thawed ||= stepFrost(f, DT);
    expect(thawed).toBe(true);
    expect(f.frozen).toBe(0);
    expect(chill(f, 1, 4)).toBe('none');
    for (let t = 0; t < FROST.immune + 0.1; t += DT) stepFrost(f, DT);
    expect(chill(f, 1, 4)).toBe('froze');
  });

  it('a frozen player breaks out sooner by pressing, and frost travels as one number', () => {
    const f = newFrost();
    chill(f, 1, 4);
    expect(breakOut(f)).toBe(true);
    expect(f.frozen).toBeCloseTo(4 - FROST.breakOut, 5);
    const g = newFrost();
    readIce(g, iceCode(f));
    expect(Math.abs(g.frozen - f.frozen)).toBeLessThan(0.1);
    const h = newFrost();
    chill(h, 0.4, 4);
    readIce(g, iceCode(h));
    expect(g.frozen).toBe(0);
    expect(g.cold).toBeCloseTo(0.4, 2);
  });
});

describe('snowballs', () => {
  it('thrown at a passer-by: they are frozen, stand still, never hurt, and it is a crime', () => {
    const { g, s } = alone();
    const p = s.player;
    const r = road();
    const n = g.spawnNpc('pedestrian', p.x + r.dx * 9 * M, p.y + r.dy * 9 * M);
    n.brain = 'contact';
    g.rebuildGrids();
    throwAt(g, s, n.x, n.y, 1.6);
    for (let t = 0; t < 0.6; t += DT) g.step(DT);
    expect(n.frost.frozen).toBeGreaterThan(0);
    expect(n.alive).toBe(true);
    const at = { x: n.x, y: n.y };
    n.brain = 'civilian';
    for (let t = 0; t < 1; t += DT) g.step(DT);
    expect(Math.hypot(n.x - at.x, n.y - at.y)).toBeLessThan(0.05 * M);
    expect(s.stats.n['frost.thrown']).toBeGreaterThanOrEqual(2);
    expect(s.stats.n['frost.froze']).toBe(1);
    expect(s.wanted.heat).toBeGreaterThan(0);
  });

  it('a player cannot freeze another unless both play with ice', () => {
    const { g, s } = alone();
    const o = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
    o.state = 'playing';
    if (o.player.vehicle) o.vehicleUse.leave(true);
    const r = road();
    o.player.place(s.player.x + r.dx * 8 * M, s.player.y + r.dy * 8 * M);
    g.rebuildGrids();
    throwAt(g, s, o.player.x, o.player.y, 1.4);
    for (let t = 0; t < 0.5; t += DT) g.step(DT);
    expect(o.player.frost.cold).toBe(0);
    s.icePlay = o.icePlay = true;
    throwAt(g, s, o.player.x, o.player.y, 1.4);
    for (let t = 0; t < 0.5; t += DT) g.step(DT);
    expect(o.player.frost.frozen).toBeGreaterThan(0);
  });
});

describe('frost in the shared world', () => {
  it('a browser is told the shots near it and the frost of the people', () => {
    const g = new Game(world, new AudioSynth(), 21);
    g.shared = true;
    g.resetWorld();
    const seat = new Seat();
    seat.join(g, 'Ива', null, false, new Set());
    const c = new Game(world, new AudioSynth(), 1);
    c.shared = true;
    const me = c.addSlotAsIs({ input: new InputManager(null), audio: new AudioSynth() });
    me.state = 'playing';
    const handlers: ((m: ServerMsg) => void)[] = [];
    const net = { onMessage: (h: (m: ServerMsg) => void) => handlers.push(h), send: (m: ClientMsg) => seat.receive(g, m) } as unknown as NetClient;
    new SharedClient(c, me, net, () => 0);
    const deliver = (): Snapshot => {
      const snap = structuredClone(seat.snapshot(g, { cues: [], booms: [], pops: [] })!);
      for (const h of handlers) h(snap);
      return snap;
    };
    deliver();
    const s = g.slots[0]!;
    const n = g.spawnNpc('pedestrian', s.player.x + 6 * M, s.player.y);
    g.rebuildGrids();
    g.shots.fire(getThrower('snowball'), s.player.x + 20 * M, s.player.y + 20 * M, s.player.x + 25 * M, s.player.y + 25 * M, 0, 0);
    const snap = deliver();
    expect(snap.shots?.length).toBe(1);
    expect(c.shots.list.length).toBe(1);
    // told only once
    expect(deliver().shots).toBeUndefined();
    chill(n.frost, 1, 4);
    deliver();
    const seen = c.npcs.find((o) => o.id === n.id)!;
    expect(seen.frost.frozen).toBeGreaterThan(3);
    // the ice on the road: told whole when it changes, then not again
    g.ice.add(s.player.x + 10 * M, s.player.y, 3 * M);
    expect(deliver().ice?.length).toBe(1);
    expect(c.ice.list.length).toBe(1);
    expect(c.ice.at(s.player.x + 10 * M, s.player.y)).toBe(1);
    expect(deliver().ice).toBeUndefined();
  });
});

describe('frost blasters', () => {
  it('a blaster bought is in hand and kept as a flag; Q goes round the ones they have', () => {
    const { s } = alone();
    expect(s.arsenal.owned).toEqual(['snowball']);
    runAction(s, { do: 'giveThrower', id: 'blizzard' });
    runAction(s, { do: 'giveThrower', id: 'iceberg' });
    expect(s.arsenal.held).toBe('iceberg');
    expect(s.arsenal.owned).toEqual(['snowball', 'blizzard', 'iceberg']);
    expect(s.flags['arms']).toBe('blizzard,iceberg');
    expect(playIntent(s, { do: 'arm' })).toBe(true);
    expect(s.arsenal.held).toBe('snowball');
    playIntent(s, { do: 'arm' });
    expect(s.arsenal.held).toBe('blizzard');
  });

  it('Виелица keeps firing while held; Снежинка fires once a press', () => {
    const { g, s } = alone();
    runAction(s, { do: 'giveThrower', id: 'blizzard' });
    const r = road();
    throwAt(g, s, s.player.x + r.dx * 20 * M, s.player.y + r.dy * 20 * M, 1);
    const rapid = s.stats.n['frost.thrown'] ?? 0;
    expect(rapid).toBeGreaterThan(8);
    runAction(s, { do: 'giveThrower', id: 'flake' });
    g.step(DT);
    throwAt(g, s, s.player.x + r.dx * 20 * M, s.player.y + r.dy * 20 * M, 1);
    expect((s.stats.n['frost.thrown'] ?? 0) - rapid).toBe(1);
  });

  it('a snow bomb freezes everyone round where it lands', () => {
    const { g, s } = alone();
    runAction(s, { do: 'giveThrower', id: 'snowbomb' });
    const p = s.player;
    const r = road();
    const cx = p.x + r.dx * 14 * M,
      cy = p.y + r.dy * 14 * M;
    const people = [-1.5, 0, 1.5].map((k) => {
      const n = g.spawnNpc('pedestrian', cx + r.dx * k * M - r.dy * 1.2 * M, cy + r.dy * k * M + r.dx * 1.2 * M);
      n.brain = 'contact';
      return n;
    });
    g.rebuildGrids();
    // aimed at the ground between them (no one on the line to it)
    throwAt(g, s, cx + r.dy * 2 * M, cy - r.dx * 2 * M, 0.1);
    for (let t = 0; t < 2; t += DT) g.step(DT);
    expect(people.filter((n) => n.frost.frozen > 0).length).toBe(3);
  });
});

describe('the police with frost, and what keeps you warm', () => {
  /** A wanted player on foot and an officer after them, `d` metres off. */
  function chased(stars: number, d: number): { g: Game; s: Slot; cop: Npc } {
    const { g, s } = alone();
    const r = road();
    s.wanted.setLevel(stars, 'set', 30);
    const cop = g.spawnNpc('cop', s.player.x + r.dx * d * M, s.player.y + r.dy * d * M, { owner: s.id });
    g.rebuildGrids();
    return { g, s, cop };
  }

  it('from two stars an officer who sees a player on foot freezes them; at one star they only run', () => {
    const one = chased(1, 12);
    for (let t = 0; t < 2; t += DT) one.g.step(DT);
    expect(one.g.shots.ended.length + one.g.shots.list.length).toBe(0);
    const two = chased(2, 12);
    let cold = 0;
    for (let t = 0; t < 4 && two.s.player.frost.frozen <= 0; t += DT) {
      two.g.step(DT);
      cold = Math.max(cold, two.s.player.frost.cold);
    }
    expect(cold).toBeGreaterThan(0);
  });

  it('a jacket lets half the cold through; a cup of cocoa thaws at once', () => {
    const { s } = alone();
    runAction(s, { do: 'giveGear', id: 'jacket' });
    runAction(s, { do: 'giveGear', id: 'cocoa' });
    s.arsenal.wear();
    expect(s.coldTaken).toBeLessThan(0.6);
    expect(s.arsenal.cups).toBe(1);
    chill(s.player.frost, 1, 4, 1);
    expect(playIntent(s, { do: 'warm' })).toBe(true);
    expect(s.player.frost.frozen).toBe(0);
    expect(s.arsenal.cups).toBe(0);
    expect(playIntent(s, { do: 'warm' })).toBe(false);
  });
});

describe('ice on the road', () => {
  /** How far a car going 15 m/s goes with its brakes on, on ice or not. */
  function stopping(icy: boolean): number {
    const { g, s } = alone();
    const r = road();
    const p = s.player;
    p.place(r.x - r.dy * 30 * M, r.y + r.dx * 30 * M, 0);
    const v = g.spawnVehicle('sedan', r.x, r.y, Math.atan2(r.dy, r.dx));
    v.driver = 'ai';
    v.vx = r.dx * 15 * M;
    v.vy = r.dy * 15 * M;
    if (icy) g.ice.add(r.x, r.y, 60 * M);
    g.rebuildGrids();
    const x0 = v.x,
      y0 = v.y;
    for (let t = 0; t < 12 && Math.hypot(v.vx, v.vy) > 0.2 * M; t += DT) {
      v.input.throttle = 0;
      v.input.brake = 1;
      g.step(DT);
    }
    return Math.hypot(v.x - x0, v.y - y0) / M;
  }

  it('a car on ice slides on much further with its brakes on', () => {
    const dry = stopping(false),
      icy = stopping(true);
    expect(icy).toBeGreaterThan(dry * 2.5);
  });

  it('a snow bomb on the ground leaves a patch that melts away; the browser is told it', () => {
    const { g, s } = alone();
    runAction(s, { do: 'giveThrower', id: 'snowbomb' });
    const r = road();
    throwAt(g, s, s.player.x + r.dx * 12 * M, s.player.y + r.dy * 12 * M, 0.1);
    for (let t = 0; t < 2.5; t += DT) g.step(DT);
    expect(g.ice.list.length).toBe(1);
    const at = g.ice.list[0]!;
    expect(g.ice.at(at.x, at.y)).toBe(1);
    for (let t = 0; t < ICE.lasts; t += DT) g.step(DT);
    expect(g.ice.list.length).toBe(0);
  });

  it('an Айсберг freezes the engine of a car no player drives, for a while', () => {
    const { g, s } = alone();
    runAction(s, { do: 'giveThrower', id: 'iceberg' });
    const r = road();
    const v = g.spawnVehicle('sedan', s.player.x + r.dx * 15 * M, s.player.y + r.dy * 15 * M, Math.atan2(r.dy, r.dx));
    v.driver = 'ai';
    g.rebuildGrids();
    throwAt(g, s, v.x, v.y, 0.1);
    for (let t = 0; t < 1; t += DT) g.step(DT);
    expect(v.engineFrozen).toBeGreaterThan(2);
    expect(s.stats.n['frost.engines']).toBe(1);
    v.input.throttle = 1;
    g.step(DT);
    expect(v.input.throttle).toBe(0);
  });
});

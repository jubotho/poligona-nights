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
import { FROST, getThrower } from '../src/data/frost';
import { breakOut, chill, iceCode, newFrost, pace, readIce, stepFrost } from '../src/entities/frost';
import { Game } from '../src/Game';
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
  });
});

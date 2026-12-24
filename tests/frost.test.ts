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
import { FROST, ICE, POLICE_FROST, getThrower } from '../src/data/frost';
import type { Npc } from '../src/entities/Npc';
import { breakOut, chill, iceCode, newFrost, pace, readIce, stepFrost } from '../src/entities/frost';
import { Game } from '../src/Game';
import { runAction } from '../src/game/Actions';
import { landingOf } from '../src/game/aiming';
import { playIntent } from '../src/game/Intents';
import type { Slot } from '../src/game/Slot';
import type { NetClient } from '../src/net/NetClient';
import type { ClientMsg, ServerMsg, Snapshot } from '../src/net/protocol';
import { Seat } from '../src/net/Seat';
import { SharedClient } from '../src/net/SharedClient';
import type { Landing, ShotEnd } from '../src/systems/Shots';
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

/** The player's view with the ground at (x, y) in the middle of the screen, as a camera 2 m over them has it. */
function lookAtGround(s: Slot, x: number, y: number): void {
  const p = s.player;
  const d = Math.hypot(x - p.x, y - p.y);
  const chest = (2 - FROST.chest) / 2;
  p.lookYaw = Math.atan2(y - p.y, x - p.x);
  p.lookPitch = -Math.atan2(2 * M, d);
  p.aimX = p.x + (x - p.x) * chest;
  p.aimY = p.y + (y - p.y) * chest;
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

describe('the crosshair', () => {
  const at = (): Landing => ({ x: 0, y: 0, z: 0, body: false });
  /** One press, and where the shot it fired burst. */
  function burst(g: Game, s: Slot): ShotEnd {
    s.input.hold('fire', true);
    g.step(DT);
    s.input.hold('fire', false);
    for (let t = 0; t < 4 && !g.shots.ended.length; t += DT) g.step(DT);
    return g.shots.ended[0]!;
  }

  it('says where a throw lands: on the ground the player looks at', () => {
    const { g, s } = alone();
    const r = road();
    for (const d of [5, 12, 20]) {
      const x = s.player.x + r.dx * d * M,
        y = s.player.y + r.dy * d * M;
      lookAtGround(s, x, y);
      const said = landingOf(s, s.arsenal.def, at());
      expect(said.body).toBe(false);
      expect(Math.hypot(said.x - x, said.y - y) / M).toBeLessThan(0.8);
      g.shots.ended.length = 0;
      const e = burst(g, s);
      expect(Math.hypot(e.x - said.x, e.y - said.y) / M).toBeLessThan(0.1);
      for (let t = 0; t < 1; t += DT) g.step(DT);
    }
  });

  it('is on a car that stands in the way, not on the ground behind it, and nothing in the world changes by asking', () => {
    const { g, s } = alone();
    const r = road();
    const v = g.spawnVehicle('sedan', s.player.x + r.dx * 10 * M, s.player.y + r.dy * 10 * M, Math.atan2(r.dy, r.dx) + Math.PI / 2);
    g.rebuildGrids();
    lookAtGround(s, s.player.x + r.dx * 20 * M, s.player.y + r.dy * 20 * M);
    const said = landingOf(s, s.arsenal.def, at());
    expect(Math.hypot(said.x - v.x, said.y - v.y)).toBeLessThan(v.halfL + 0.5 * M);
    expect(said.z).toBeGreaterThan(0.3 * M);
    expect(g.shots.list.length + g.shots.ended.length).toBe(0);
  });

  it('is on a passer-by near the middle, and says it would hit them', () => {
    const { g, s } = alone();
    const r = road();
    const n = g.spawnNpc('pedestrian', s.player.x + r.dx * 9 * M, s.player.y + r.dy * 9 * M);
    n.brain = 'contact';
    g.rebuildGrids();
    lookAtGround(s, n.x + r.dx * 4 * M - r.dy * 0.6 * M, n.y + r.dy * 4 * M + r.dx * 0.6 * M);
    const said = landingOf(s, s.arsenal.def, at());
    expect(said.body).toBe(true);
    expect(Math.hypot(said.x - n.x, said.y - n.y)).toBeLessThan(0.1 * M);
  });

  it('does not say it would hit someone it flies past: a teammate, one knocked out, one lying after a throw', () => {
    const { g, s } = alone();
    const r = road();
    const o = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
    o.state = 'playing';
    if (o.player.vehicle) o.vehicleUse.leave(true);
    g.vehicles.length = 0;
    o.player.place(s.player.x + r.dx * 9 * M, s.player.y + r.dy * 9 * M);
    g.rebuildGrids();
    lookAtGround(s, s.player.x + r.dx * 12 * M, s.player.y + r.dy * 12 * M);
    const on = (): boolean => landingOf(s, s.arsenal.def, at()).body;
    expect(on()).toBe(false);
    s.icePlay = o.icePlay = true;
    expect(on()).toBe(true);
    s.tagTeam = o.tagTeam = 1;
    expect(on()).toBe(false);
    s.tagTeam = o.tagTeam = 0;
    o.player.dead = true;
    expect(on()).toBe(false);
    const n = g.spawnNpc('pedestrian', o.player.x, o.player.y);
    n.brain = 'contact';
    g.rebuildGrids();
    expect(on()).toBe(true);
    n.fling = { phase: 'lie', left: 1 } as unknown as NonNullable<Npc['fling']>;
    expect(on()).toBe(false);
  });

  it('a snowball leaves the hand only once the arm has gone back, at the full rate when held', () => {
    const { g, s } = alone();
    const r = road();
    const ball = getThrower('snowball');
    lookAtGround(s, s.player.x + r.dx * 20 * M, s.player.y + r.dy * 20 * M);
    s.input.hold('fire', true);
    const born: number[] = [];
    let seen = 0;
    for (let t = 0; t < 1.5; t += DT) {
      g.step(DT);
      const n = s.stats.n['frost.thrown'] ?? 0;
      if (n > seen) born.push(t);
      seen = n;
    }
    expect(born[0]).toBeGreaterThan(ball.windup - 0.03);
    expect(born[1]! - born[0]!).toBeCloseTo(1 / ball.rate, 1);
    // tapped, it is thrown all the same
    s.input.hold('fire', false);
    for (let t = 0; t < 1; t += DT) g.step(DT);
    const before = s.stats.n['frost.thrown']!;
    s.input.hold('fire', true);
    g.step(DT);
    s.input.hold('fire', false);
    for (let t = 0; t < 0.5; t += DT) g.step(DT);
    expect(s.stats.n['frost.thrown']).toBe(before + 1);
  });
});

describe('frost in the shared world', () => {
  it('the crosshair in a browser says what the server would do: on a person, and on a car in the way', () => {
    const g = new Game(world, new AudioSynth(), 21);
    g.shared = true;
    g.resetWorld();
    const seat = new Seat();
    seat.join(g, 'Ива', null, false, new Set());
    const s = g.slots[0]!;
    if (s.player.vehicle) s.vehicleUse.leave(true);
    g.vehicles.length = g.npcs.length = 0;
    const r = road();
    s.player.place(r.x, r.y);
    const c = new Game(world, new AudioSynth(), 1);
    c.shared = true;
    const me = c.addSlotAsIs({ input: new InputManager(null), audio: new AudioSynth(), id: s.id });
    me.state = 'playing';
    const handlers: ((m: ServerMsg) => void)[] = [];
    const net = { onMessage: (h: (m: ServerMsg) => void) => handlers.push(h), send: () => {} } as unknown as NetClient;
    let clock = 0;
    const client = new SharedClient(c, me, net, () => clock);
    const both = (): [Landing, Landing] => {
      g.rebuildGrids();
      for (let i = 0; i < 30; i++) {
        const snap = structuredClone(seat.snapshot(g, { cues: [], booms: [], pops: [] })!);
        for (const h of handlers) h(snap);
        client.step(DT);
        clock += DT;
        client.frame(DT);
      }
      return [s, me].map((q) => {
        lookAtGround(q, r.x + r.dx * 13 * M, r.y + r.dy * 13 * M);
        return landingOf(q, q.arsenal.def, { x: 0, y: 0, z: 0, body: false });
      }) as [Landing, Landing];
    };
    const same = ([a, b]: [Landing, Landing]): void => {
      expect(b.body).toBe(a.body);
      expect(Math.hypot(a.x - b.x, a.y - b.y) / M).toBeLessThan(0.2);
    };
    const n = g.spawnNpc('pedestrian', r.x + r.dx * 9 * M, r.y + r.dy * 9 * M);
    n.brain = 'contact';
    const person = both();
    expect(person[0].body).toBe(true);
    same(person);
    g.npcs.length = 0;
    g.spawnVehicle('sedan', r.x + r.dx * 8 * M, r.y + r.dy * 8 * M, Math.atan2(r.dy, r.dx) + Math.PI / 2);
    const car = both();
    expect(car[0].body).toBe(false);
    expect(car[0].z).toBeGreaterThan(0.2 * M);
    same(car);
    // turning, a word from the server does not put the aim a step back
    me.player.aimX += 50;
    const aim = me.player.aimX;
    const snap = structuredClone(seat.snapshot(g, { cues: [], booms: [], pops: [] })!);
    for (const h of handlers) h({ ...snap, ack: snap.ack - 5 });
    client.step(DT);
    expect(me.player.aimX).toBe(aim);
  });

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
    // an officer's: a browser knows whose hand it came from, and that they hold it out
    const cop = g.spawnNpc('cop', s.player.x + 8 * M, s.player.y);
    cop.armed = 1;
    g.rebuildGrids();
    g.shots.fire(getThrower(POLICE_FROST.thrower), cop.x, cop.y, cop.x + 10 * M, cop.y + 10 * M, 0, cop.id);
    deliver();
    expect(c.shots.list.at(-1)).toMatchObject({ by: 0, byNpc: cop.id });
    const officer = c.npcs.find((o) => o.id === cop.id)!;
    expect(officer.armed).toBeGreaterThan(0);
    expect(officer.fling).toBeNull();
    cop.armed = 0;
    deliver();
    expect(officer.armed).toBe(0);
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
    lookAtGround(s, cx + r.dy * 2 * M, cy - r.dx * 2 * M);
    s.input.hold('fire', true);
    g.step(DT);
    s.input.hold('fire', false);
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
    expect(one.cop.armed).toBe(0);
    const two = chased(2, 12);
    let cold = 0;
    for (let t = 0; t < 4 && two.s.player.frost.frozen <= 0; t += DT) {
      two.g.step(DT);
      cold = Math.max(cold, two.s.player.frost.cold);
    }
    expect(cold).toBeGreaterThan(0);
  });

  it('an officer has their frost out before the first shot, and puts it away once the player is in a car or let go', () => {
    const { g, s, cop } = chased(2, 12);
    for (let t = 0; t < 2 && !g.shots.list.length; t += DT) {
      g.step(DT);
      if (g.shots.list.length) expect(cop.armed).toBeGreaterThan(0);
    }
    expect(g.shots.list[0]!.byNpc).toBe(cop.id);
    s.wanted.clear();
    for (let t = 0; t < POLICE_FROST.keepOut + 0.2; t += DT) g.step(DT);
    expect(cop.armed).toBe(0);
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

describe('playing with ice together', () => {
  /** A game of `n` players on foot close together, all playing with ice. */
  function friends(n: number): { g: Game; slots: Slot[] } {
    const g = new Game(world, new AudioSynth(), 9);
    const r = road();
    const slots: Slot[] = [];
    for (let i = 0; i < n; i++) {
      const s = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
      s.state = 'playing';
      if (s.player.vehicle) s.vehicleUse.leave(true);
      s.player.place(r.x + r.dx * i * 6 * M, r.y + r.dy * i * 6 * M, 0);
      expect(playIntent(s, { do: 'icePlay', on: true })).toBe(true);
      slots.push(s);
    }
    g.vehicles.length = 0;
    g.npcs.length = 0;
    g.rebuildGrids();
    return { g, slots };
  }

  it('the switch is kept in the save; only both with it on freeze each other', () => {
    const { slots } = friends(1);
    const s = slots[0]!;
    expect(s.icePlay).toBe(true);
    expect(s.flags['icePlay']).toBe(true);
    playIntent(s, { do: 'icePlay', on: false });
    expect(s.icePlay).toBe(false);
    expect('icePlay' in s.flags).toBe(false);
  });

  it('freeze tag: two teams; a frozen one waits for a teammate; a team all frozen loses', () => {
    const { g, slots } = friends(4);
    expect(playIntent(slots[0]!, { do: 'tag' })).toBe(true);
    const team = (k: number): Slot[] => slots.filter((s) => s.tagTeam === k);
    expect(team(1).length).toBe(2);
    expect(team(2).length).toBe(2);
    const [a1, a2] = team(1) as [Slot, Slot];
    const [b1, b2] = team(2) as [Slot, Slot];
    // a1 frozen by the other team: held well past a freeze, breaking out does nothing
    chill(a1.player.frost, 1, 2);
    g.freezeTag.hold(a1.id);
    for (let t = 0; t < 5; t += DT) {
      playIntent(a1, { do: 'jump' });
      g.step(DT);
    }
    expect(a1.player.frost.frozen).toBeGreaterThan(0);
    // a teammate's touch frees them
    a2.player.place(a1.player.x + 1 * M, a1.player.y, 0);
    g.step(DT);
    expect(a1.player.frost.frozen).toBe(0);
    expect(a2.stats.n['tag.freed']).toBe(1);
    // the other team all frozen: they lose
    for (const s of [b1, b2]) {
      s.player.place(s.player.x + 40 * M, s.player.y, 0);
      chill(s.player.frost, 1, 2);
      g.freezeTag.hold(s.id);
    }
    g.step(DT);
    expect(g.freezeTag.round).toBeNull();
    expect(a1.stats.n['tag.won']).toBe(1);
    expect(b1.stats.n['tag.won'] ?? 0).toBe(0);
    expect(slots.every((s) => s.tagTeam === 0)).toBe(true);
  });

  it('the other team’s snowballs freeze; freezing all of a team wins', () => {
    const { g, slots } = friends(2);
    playIntent(slots[0]!, { do: 'tag' });
    const [a, b] = slots as [Slot, Slot];
    expect(a.tagTeam).not.toBe(b.tagTeam);
    b.player.place(a.player.x + 8 * M, a.player.y, 0);
    for (let t = 0; t < 6 && g.freezeTag.round; t += 0.5) throwAt(g, a, b.player.x, b.player.y, 0.5);
    // frozen by the other team, and they were all of it: the round is won, and they are let go
    expect(g.freezeTag.round).toBeNull();
    expect(a.stats.n['tag.won']).toBe(1);
    expect(b.player.frost.frozen).toBe(0);
  });
});

describe('frost: what the review found', () => {
  it('out of hospital or the station a player is warm again', () => {
    const { g, s } = alone();
    chill(s.player.frost, 1, 4);
    s.life.busted();
    for (let t = 0; t < 8 && s.player.dead; t += DT) g.step(DT);
    expect(s.player.dead).toBe(false);
    expect(s.player.frost.frozen).toBe(0);
  });

  it('a shot that cannot chill a player flies on past them', () => {
    const { g, slots } = (() => {
      const g = new Game(world, new AudioSynth(), 9);
      const r = road();
      const slots = [0, 1, 2].map((i) => {
        const s = g.addSlot({ input: new InputManager(null), audio: new AudioSynth() });
        s.state = 'playing';
        if (s.player.vehicle) s.vehicleUse.leave(true);
        s.player.place(r.x + r.dx * i * 6 * M, r.y + r.dy * i * 6 * M, 0);
        return s;
      });
      g.vehicles.length = 0;
      g.npcs.length = 0;
      g.rebuildGrids();
      return { g, slots };
    })();
    const [a, mid, far] = slots as [Slot, Slot, Slot];
    // the one between does not play with ice; the one behind them does, as the thrower
    playIntent(a, { do: 'icePlay', on: true });
    playIntent(far, { do: 'icePlay', on: true });
    throwAt(g, a, far.player.x, far.player.y, 1.5);
    expect(mid.player.frost.cold).toBe(0);
    expect(far.player.frost.cold + far.player.frost.frozen).toBeGreaterThan(0);
  });

  it('cold that is not a freeze is never told as one', () => {
    const f = newFrost();
    f.cold = 0.997;
    expect(iceCode(f)).toBeLessThan(1);
    const seen = newFrost();
    readIce(seen, iceCode(f));
    expect(seen.frozen).toBe(0);
  });
});

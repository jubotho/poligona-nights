// The shared world without sockets: a browser's messages go straight into a `Seat`, the
// snapshots straight back. The game server (server/sharedWorld.ts) does the same over /ws.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { M } from '../src/core/math';
import { InputManager } from '../src/core/InputManager';
import { SaveSystem } from '../src/core/SaveSystem';
import type { NetClient } from '../src/net/NetClient';
import type { ClientMsg, ServerMsg } from '../src/net/protocol';
import { SharedClient } from '../src/net/SharedClient';
import { Game } from '../src/Game';
import type { Snapshot, StepCmd } from '../src/net/protocol';
import { clearDents } from '../src/systems/Dents';
import { blowParts, clearParts } from '../src/systems/CarParts';
import { Seat, cleanName, freeName } from '../src/net/Seat';
import { Collector } from '../server/collector';
import { Pace } from '../server/pace';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

const file = fileURLToPath(new URL('../data/map/osm.json', import.meta.url));
const world = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');

function sharedWorld(): Game {
  const g = new Game(world, new AudioSynth(), 9);
  g.shared = true;
  g.resetWorld();
  return g;
}

const step = (held: StepCmd['held']): StepCmd => ({ held, stick: [0, 0], look: [0, 0, 0, 0] });
const news = () => ({ cues: [], booms: [], pops: [] });

/** Run the world for `seconds`, each seat sending `held` every step. */
function run(g: Game, seats: Seat[], seconds: number, held: StepCmd['held'][]): void {
  let seq = 1;
  for (let i = 0; i < seconds * 60; i++) {
    seats.forEach((s, k) => s.receive(g, { t: 'cmd', seq, steps: [step(held[k] ?? [])], intents: [] }, new Set()));
    seq++;
    for (const s of seats) s.beforeStep();
    g.uiTime += 1 / 60;
    g.step(1 / 60);
    for (const s of seats) s.afterStep();
  }
}

describe('the full collection of the server\'s memory', () => {
  it('is run once nobody has played for a while, never while anyone plays, and not again until someone has', () => {
    const lines: string[] = [];
    let runs = 0;
    const c = new Collector((l) => lines.push(l), () => (runs++, { ms: 480, freedMb: 62 }));
    // an empty world that nobody has played in: nothing to collect
    for (let t = 0; t < 60000; t += 8) c.tick(0, t);
    expect(runs).toBe(0);
    // people play for ten minutes: never
    for (let t = 60000; t < 660000; t += 8) c.tick(t < 300000 ? 3 : 1, t);
    expect(runs).toBe(0);
    // the last one has left, another joins a second later (a page loaded again): not yet
    for (let t = 660000; t < 661000; t += 8) c.tick(0, t);
    for (let t = 661000; t < 670000; t += 8) c.tick(1, t);
    expect(runs).toBe(0);
    // empty for a few seconds: once, and told
    for (let t = 670000; t < 800000; t += 8) c.tick(0, t);
    expect(runs).toBe(1);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('480 ms');
    expect(lines[0]).toContain('62 MB');
    // and again only after the next session
    for (let t = 800000; t < 802000; t += 8) c.tick(2, t);
    for (let t = 802000; t < 900000; t += 8) c.tick(0, t);
    expect(runs).toBe(2);
  });
});

describe('the pace of the shared world', () => {
  const steps = (p: Pace): number => {
    let n = 0;
    while (p.next()) n++;
    return n;
  };

  it('steps 60 times a second, makes up what a stall missed, and lets go only what it cannot catch up', () => {
    const p = new Pace();
    // the timer comes twice a step
    let n = 0;
    for (let i = 0; i < 120; i++) {
      p.add(1 / 120);
      n += steps(p);
      expect(p.settle()).toBe(0);
    }
    expect(Math.abs(n - 60)).toBeLessThanOrEqual(1);
    // held up for a tenth of a second: all six steps at once, none lost
    p.add(0.1);
    expect(steps(p)).toBe(6);
    expect(p.settle()).toBe(0);
    // a tick that ran out of time leaves what is owed for the next one
    p.add(0.2);
    for (let i = 0; i < 4; i++) p.next();
    expect(p.settle()).toBe(0);
    expect(steps(p)).toBe(8);
    // held up for seconds: a quarter of a second is made up, the rest was never owed
    p.add(3);
    expect(steps(p)).toBe(15);
    // a server that cannot keep the pace at all owes more and more: that is let go
    p.add(0.25);
    p.add(0.25);
    expect(p.settle()).toBe(30);
    expect(steps(p)).toBe(0);
  });
});

describe('the shared world', () => {
  it('cleans names and keeps them apart', () => {
    expect(cleanName('  Ива‮\u0000  Петрова  ')).toBe('Ива Петрова');
    expect(cleanName('x'.repeat(40)).length).toBeLessThanOrEqual(18);
    expect(cleanName(42)).toBe('');
    expect(freeName('Иво', new Set(['иво', 'иво 2']))).toBe('Иво 3');
  });

  it('takes two players by name; each drives their own car by the commands they send', () => {
    const g = sharedWorld();
    const a = new Seat(), b = new Seat();
    expect(a.receive(g, { t: 'join', name: 'Ана', save: null, touch: false }, new Set())).toBe('joined');
    expect(b.receive(g, { t: 'join', name: 'Боби', save: null, touch: false }, new Set(['ана']))).toBe('joined');
    const ca = a.slot!.player.vehicle!, cb = b.slot!.player.vehicle!;
    expect(ca).toBeTruthy();
    expect(cb).toBeTruthy();
    expect(ca).not.toBe(cb);
    expect(Math.hypot(ca.x - cb.x, ca.y - cb.y)).toBeGreaterThan(3 * 14);
    const a0 = { x: ca.x, y: ca.y }, b0 = { x: cb.x, y: cb.y };
    run(g, [a, b], 3, [['up'], []]);
    expect(Math.hypot(ca.x - a0.x, ca.y - a0.y)).toBeGreaterThan(5 * 14);
    expect(Math.hypot(cb.x - b0.x, cb.y - b0.y)).toBeLessThan(1 * 14);
  });

  it('a snapshot tells a player the world around them and only what is theirs', () => {
    const g = sharedWorld();
    const a = new Seat(), b = new Seat();
    a.receive(g, { t: 'join', name: 'Ана', save: null, touch: false }, new Set());
    b.receive(g, { t: 'join', name: 'Боби', save: null, touch: false }, new Set());
    run(g, [a, b], 1, [['up'], []]);
    const s1 = a.snapshot(g, news())!;
    expect(s1.me.body[0]).toBe(a.slot!.player.id);
    expect(s1.p.map((p) => p[2])).toEqual(['Боби']);
    expect(s1.v.some((v) => v[0] === a.slot!.player.vehicle!.id)).toBe(true);
    expect(s1.vNew.length).toBeGreaterThan(0);
    expect(s1.ack).toBe(60);
    // the second snapshot describes only what is new; parked cars that did not move are not repeated
    const s2 = a.snapshot(g, news())!;
    expect(s2.vNew.length).toBe(0);
    expect(s2.v.length).toBeLessThan(s1.v.length);
    expect(JSON.stringify(s2).length).toBeLessThan(JSON.stringify(s1).length / 2);
  });

  it('a message of the wrong shape is dropped, never stops the world', () => {
    const g = sharedWorld();
    const a = new Seat();
    const bad = [null, 7, 'x', [], { t: 'cmd', seq: 1, steps: [null, 3, 'x'], intents: [null, [1], [1, { do: 'choose', i: 'x' }]] }];
    for (const m of bad) expect(() => a.receive(g, m as never, new Set())).not.toThrow();
    a.receive(g, { t: 'join', name: 'Ана', save: { version: 1, cash: 10, flags: 'x', stats: 'y', completedQuests: [1, 'q1'] }, touch: false } as never, new Set());
    for (const m of bad) expect(() => a.receive(g, m as never, new Set())).not.toThrow();
    expect(() => run(g, [a], 2, [['up']])).not.toThrow();
    expect(a.slot!.flags).toEqual({});
    expect(Number.isFinite(a.slot!.stats.distanceDriven)).toBe(true);
  });

  it('a page that goes quiet lets go of its keys: the car rolls to a stop', () => {
    const g = sharedWorld();
    const a = new Seat();
    a.receive(g, { t: 'join', name: 'Ана', save: null, touch: false }, new Set());
    run(g, [a], 2, [['up']]);
    for (let i = 0; i < 6 * 60; i++) {
      a.beforeStep();
      g.step(1 / 60);
      a.afterStep();
    }
    expect(Math.abs(a.slot!.player.vehicle!.speed)).toBeLessThan(0.5 * 14);
  });

  it('a save brought along gives the player their money and missions', () => {
    const g = sharedWorld();
    const a = new Seat();
    const save = { version: 1, cash: 12345, completedQuests: ['q1'], flags: { x: 1 }, stats: {}, muted: false, garage: [], savedAt: 0 };
    a.receive(g, { t: 'join', name: 'Ана', save: save as never, touch: false }, new Set());
    expect(a.slot!.player.cash).toBe(12345);
    expect(a.slot!.quests.completed.has('q1')).toBe(true);
  });

  it('snapshots that come late never draw the others going back in time', () => {
    // a server that stalls and catches up, or a line that hiccups: the snapshots of a moment come all
    // together, late. What is drawn in the past may stand still for that moment; it must not jump back
    const g = sharedWorld();
    const seat = new Seat(), other = new Seat();
    seat.receive(g, { t: 'join', name: 'Ана', save: null, touch: false }, new Set());
    other.receive(g, { t: 'join', name: 'Боби', save: null, touch: false }, new Set(['ана']));
    // Боби drives off down the boulevard, well away from Ана: drawn in the past on her screen, not moved on ahead
    const far = other.slot!.player.vehicle!;
    const heading = far.angle;
    const own = seat.slot!.player.vehicle!;
    own.place(own.x - Math.cos(heading) * 200 * M, own.y - Math.sin(heading) * 200 * M, heading);
    seat.slot!.player.place(own.x, own.y, heading);
    g.rebuildGrids();

    const c = new Game(world, new AudioSynth(), 1);
    c.shared = true;
    const me = c.addSlotAsIs({ input: new InputManager(null), audio: new AudioSynth() });
    me.state = 'playing';
    const handlers: ((m: ServerMsg) => void)[] = [];
    const net = { onMessage: (h: (m: ServerMsg) => void) => handlers.push(h), send: (m: ClientMsg) => seat.receive(g, m, new Set()) } as unknown as NetClient;
    let clock = 0;
    const client = new SharedClient(c, me, net, () => clock);
    const held: ServerMsg[] = [];
    let seq = 1;
    let last = -Infinity,
      back = 0,
      gone = 0;
    for (let i = 0; i < 6 * 60; i++) {
      clock += 1 / 60;
      client.step(1 / 60);
      client.frame(1 / 60);
      other.receive(g, { t: 'cmd', seq: seq++, steps: [step(['up'])], intents: [] }, new Set());
      seat.beforeStep();
      other.beforeStep();
      g.uiTime += 1 / 60;
      g.step(1 / 60);
      seat.afterStep();
      other.afterStep();
      if (i % 2 === 1) held.push(seat.snapshot(g, news())!);
      // now and then the line holds everything for a moment (60 ms to a third of a second), then lets it all through at once
      const stalled = (i > 150 && i < 155) || (i > 200 && i < 207) || (i > 250 && i < 262) || (i > 300 && i < 321);
      if (!stalled) for (const snap of held.splice(0)) for (const h of handlers) h(snap);
      const seen = c.vehicles.find((v) => v.id === far.id);
      if (!seen || i < 60) continue;
      const along = seen.x * Math.cos(heading) + seen.y * Math.sin(heading);
      if (last !== -Infinity) {
        back = Math.max(back, last - along);
        gone += Math.max(0, along - last);
      }
      last = along;
    }
    // it did drive, and was drawn driving
    expect(gone).toBeGreaterThan(30 * M);
    expect(back).toBeLessThan(0.2 * M);
  });

  it('a browser moves its own car ahead of the server and draws the world and the others as told', () => {
    const g = sharedWorld();
    const seat = new Seat(), other = new Seat();
    other.receive(g, { t: 'join', name: 'Боби', save: null, touch: false }, new Set());
    seat.receive(g, { t: 'join', name: 'Ана', save: null, touch: false }, new Set(['боби']));

    // the browser: its own game, nothing in it but what the server tells
    const c = new Game(world, new AudioSynth(), 1);
    c.shared = true;
    const input = new InputManager(null);
    const me = c.addSlotAsIs({ input, audio: new AudioSynth() });
    me.state = 'playing';
    const handlers: ((m: ServerMsg) => void)[] = [];
    const net = { onMessage: (h: (m: ServerMsg) => void) => handlers.push(h), send: (m: ClientMsg) => seat.receive(g, m, new Set()) } as unknown as NetClient;
    let clock = 0;
    const client = new SharedClient(c, me, net, () => clock);
    // the browser's game holds nothing of its own street, only what the server sends
    expect(c.vehicles.length + c.npcs.length + c.pickups.length).toBe(0);
    const deliver = (): void => {
      const snap = seat.snapshot(g, news());
      if (snap) for (const h of handlers) h(snap);
    };
    deliver();
    expect(client.ready).toBe(true);
    expect(me.player.vehicle?.id).toBe(seat.slot!.player.vehicle!.id);

    const start = { x: seat.slot!.player.vehicle!.x, y: seat.slot!.player.vehicle!.y };
    input.hold('up');
    for (let i = 0; i < 4 * 60; i++) {
      clock += 1 / 60;
      client.step(1 / 60);
      client.frame(1 / 60);
      seat.beforeStep();
      other.beforeStep();
      g.uiTime += 1 / 60;
      g.step(1 / 60);
      seat.afterStep();
      other.afterStep();
      if (i % 2 === 1) deliver();
    }
    const mine = me.player.vehicle!, theirs = seat.slot!.player.vehicle!;
    expect(Math.hypot(theirs.x - start.x, theirs.y - start.y)).toBeGreaterThan(15 * 14);
    // the browser's car is where the server's is (give or take what one step apart makes)
    expect(Math.hypot(mine.x - theirs.x, mine.y - theirs.y)).toBeLessThan(2 * 14);
    expect(c.vehicles.length).toBeGreaterThan(5);
    // the cash the server counts (one snapshot behind), and the counter on screen
    expect(Math.abs(me.player.cash - seat.slot!.player.cash)).toBeLessThan(20);
    expect(Math.abs(me.displayCash - me.player.cash)).toBeLessThan(20);
    const bobi = c.slots.find((s) => s.name === 'Боби');
    expect(bobi).toBeTruthy();
    expect(Math.hypot(bobi!.player.x - other.slot!.player.x, bobi!.player.y - other.slot!.player.y)).toBeLessThan(1 * 14);
  });

  it('a car\'s dents and lost parts reach the browser exactly, once each time they change, and only from the server', () => {
    const g = sharedWorld();
    const seat = new Seat();
    seat.receive(g, { t: 'join', name: 'Ана', save: null, touch: false }, new Set());
    const c = new Game(world, new AudioSynth(), 1);
    c.shared = true;
    const me = c.addSlotAsIs({ input: new InputManager(null), audio: new AudioSynth() });
    me.state = 'playing';
    const handlers: ((m: ServerMsg) => void)[] = [];
    const net = { onMessage: (h: (m: ServerMsg) => void) => handlers.push(h), send: (m: ClientMsg) => seat.receive(g, m, new Set()) } as unknown as NetClient;
    new SharedClient(c, me, net, () => 0);
    const deliver = (): Snapshot => {
      const snap = structuredClone(seat.snapshot(g, news())!);
      for (const h of handlers) h(snap);
      return snap;
    };
    const first = deliver();
    expect(first.dents).toBeUndefined();
    const car = seat.slot!.player.vehicle!;
    const mine = me.player.vehicle!;
    expect(mine.id).toBe(car.id);
    // a knock on the server: the next snapshot tells it, the one after says nothing more
    const at = car.localToWorld(car.halfL, 0);
    g.carDamage.dent(car, at.x, at.y, -Math.cos(car.angle), -Math.sin(car.angle), 16);
    g.carDamage.dent(car, at.x, at.y + 14, -Math.cos(car.angle), -Math.sin(car.angle), 9);
    expect(car.dents.length).toBeGreaterThan(0);
    const told = deliver();
    expect(told.dents?.length).toBe(1);
    expect(mine.dents).toEqual(car.dents);
    expect(mine.dentRev).toBe(car.dentRev);
    // the knock on the nose took the bumper too: the same row tells it
    expect(car.parts).toBeGreaterThan(0);
    expect(mine.parts).toBe(car.parts);
    expect(JSON.stringify(told.dents).length).toBeLessThan(80);
    expect(deliver().dents).toBeUndefined();
    // a part that works itself off with no knock is told as well
    blowParts(car);
    expect(deliver().dents?.length).toBe(1);
    expect(mine.parts).toBe(car.parts);
    // repaired: told once more, the browser's car is whole again
    clearDents(car);
    clearParts(car);
    expect(deliver().dents).toEqual([[car.id, car.dentRev, 0]]);
    expect(mine.dents).toEqual([]);
    expect(mine.parts).toBe(0);
    expect(deliver().dents).toBeUndefined();
  });

  it('a browser saves nothing until the server has told what the player has', () => {
    const g = sharedWorld();
    const seat = new Seat();
    const brought = { version: 1, savedAt: 1, cash: 20000, completedQuests: ['intro'], flags: {}, stats: {}, hour: 12, day: 1, muted: false, garage: [] };
    seat.receive(g, { t: 'join', name: 'Ана', save: brought as never, touch: false }, new Set());
    const c = new Game(world, new AudioSynth(), 1);
    c.shared = true;
    const me = c.addSlotAsIs({ input: new InputManager(null), audio: new AudioSynth() });
    const handlers: ((m: ServerMsg) => void)[] = [];
    const net = { onMessage: (h: (m: ServerMsg) => void) => handlers.push(h), send: () => {} } as unknown as NetClient;
    const client = new SharedClient(c, me, net, () => 0);
    const saved: { cash: number; completedQuests: string[] }[] = [];
    const spy = vi.spyOn(SaveSystem, 'save').mockImplementation((d) => (saved.push(d), true));
    try {
      // the line drops (or the player leaves, pauses, closes the tab) before the first snapshot
      me.session.save();
      expect(saved.length).toBe(0);
      for (const h of handlers) h(seat.snapshot(g, news())!);
      expect(client.ready).toBe(true);
      me.session.save();
      expect(saved.length).toBe(1);
      expect(saved[0]!.cash).toBe(seat.slot!.player.cash);
      expect(saved[0]!.cash).toBeGreaterThanOrEqual(20000);
      expect(saved[0]!.completedQuests).toEqual(['intro']);
    } finally {
      spy.mockRestore();
    }
  });

  it('a car bought is told with the money it cost, in the same snapshot', () => {
    const g = sharedWorld();
    const seat = new Seat();
    seat.receive(g, { t: 'join', name: 'Ана', save: null, touch: false }, new Set());
    const s = seat.slot!;
    expect(seat.snapshot(g, news())!.me.garage).toEqual([]);
    expect(seat.snapshot(g, news())!.me.garage).toBeUndefined();
    // bought between two snapshots, far from the one in sixty that tells where the cars stand
    const cash = s.player.cash;
    s.player.cash -= 100;
    const car = s.garage.give(s.player.vehicle!.def.id, { x: s.player.x + 6 * 14, y: s.player.y, angle: 0 });
    const next = seat.snapshot(g, news())!;
    expect(next.me.life[5]).toBe(cash - 100);
    expect(next.me.garage?.map((c) => c.vehicle)).toEqual([car.def.id]);
    // and one that burns out is gone from what the browser saves at once too
    car.wreck = true;
    expect(seat.snapshot(g, news())!.me.garage).toEqual([]);
  });

  it('on a slow line a knock happens in the browser when the cars touch, to both cars, and agrees with the server', () => {
    const g = sharedWorld();
    const seat = new Seat(), other = new Seat();
    seat.receive(g, { t: 'join', name: 'Ана', save: null, touch: false }, new Set());
    other.receive(g, { t: 'join', name: 'Боби', save: null, touch: false }, new Set(['ана']));
    // Боби's car stands 16 m ahead of Ана's, a little across the road
    const ca = seat.slot!.player.vehicle!, cb = other.slot!.player.vehicle!;
    cb.place(ca.x + Math.cos(ca.angle) * 16 * 14, ca.y + Math.sin(ca.angle) * 16 * 14, ca.angle + 0.5);
    g.rebuildGrids();

    // Ана's browser, 100 ms away from the server each way
    const LAG = 6;
    const c = new Game(world, new AudioSynth(), 1);
    c.shared = true;
    const input = new InputManager(null);
    const me = c.addSlotAsIs({ input, audio: new AudioSynth() });
    me.state = 'playing';
    const handlers: ((m: ServerMsg) => void)[] = [];
    const up: { at: number; m: ClientMsg }[] = [];
    const down: { at: number; m: ServerMsg }[] = [];
    let t = 0;
    const net = { onMessage: (h: (m: ServerMsg) => void) => handlers.push(h), send: (m: ClientMsg) => up.push({ at: t + LAG, m: structuredClone(m) }) } as unknown as NetClient;
    const client = new SharedClient(c, me, net, () => t / 60);
    const serve = (): void => {
      while (up.length && up[0]!.at <= t) seat.receive(g, up.shift()!.m, new Set());
      seat.beforeStep();
      other.beforeStep();
      g.uiTime += 1 / 60;
      g.step(1 / 60);
      seat.afterStep();
      other.afterStep();
      if (t % 2 === 1) {
        const snap = seat.snapshot(g, news());
        if (snap) down.push({ at: t + LAG, m: structuredClone(snap) });
      }
      while (down.length && down[0]!.at <= t) {
        const m = down.shift()!.m;
        for (const h of handlers) h(m);
      }
    };
    for (; !client.ready && t < 60; t++) serve();
    expect(client.ready).toBe(true);

    type Box = { x: number; y: number; angle: number; halfL: number; halfW: number };
    const depth = (a: Box, b: Box, grow = 0): number => {
      const m = { nx: 0, ny: 0, depth: 0 };
      const big = (o: Box): Box => ({ x: o.x, y: o.y, angle: o.angle, halfL: o.halfL + grow, halfW: o.halfW + grow });
      return (c.physics as unknown as { obbOverlap(a: Box, b: Box, m: unknown): boolean }).obbOverlap(big(a), big(b), m) ? m.depth : 0;
    };
    input.hold('up');
    let touched = -1, pushed = -1, deepest = 0;
    let stood: { x: number; y: number } | null = null;
    for (let i = 0; i < 4 * 60; i++, t++) {
      client.step(1 / 60);
      client.frame(1 / 60);
      serve();
      const mine = me.player.vehicle!, bobi = c.vehicles.find((v) => v.id === cb.id)!;
      stood ??= { x: bobi.x, y: bobi.y };
      deepest = Math.max(deepest, depth(mine, bobi));
      // touching: within a few centimetres (the physics parts them within the step)
      if (touched < 0 && depth(mine, bobi, 0.05 * 14) > 0) touched = i;
      if (pushed < 0 && Math.hypot(bobi.x - stood.x, bobi.y - stood.y) > 0.2 * 14) pushed = i;
      if (i === 2 * 60) input.hold('up', false);
    }
    expect(touched).toBeGreaterThan(0);
    // the other car moves in this browser as it is touched, not a round trip later
    expect(pushed).toBeGreaterThanOrEqual(touched);
    expect(pushed - touched).toBeLessThanOrEqual(2);
    // and the two never sink into each other more than a step's drive
    expect(deepest).toBeLessThan(0.6 * 14);
    // the browser and the server end up agreeing, on the dents too (only the server makes them)
    for (const id of [ca.id, cb.id]) {
      const s = g.vehicles.find((v) => v.id === id)!, b = c.vehicles.find((v) => v.id === id)!;
      expect(Math.hypot(s.x - b.x - b.ox, s.y - b.y - b.oy)).toBeLessThan(1 * 14);
      expect(b.dents).toEqual(s.dents);
    }
  });

  it.each([12, 24])('keeps the first jump after landing when commands pile up after step %i', (stall) => {
    const g = sharedWorld();
    const a = new Seat();
    a.receive(g, { t: 'join', name: 'Ана', save: null, touch: false }, new Set());
    a.slot!.vehicleUse.leave(true);
    const p = a.slot!.player;
    const send = (seq: number): void => {
      a.receive(g, { t: 'cmd', seq, steps: [step([])], intents: seq === 7 || seq === 37 ? [[seq, { do: 'jump' }]] : [] }, new Set());
    };
    const tick = (seq: number): void => {
      send(seq);
      a.beforeStep();
      g.step(1 / 60);
      a.afterStep();
    };
    for (let seq = 1; seq <= stall; seq++) tick(seq);
    expect(p.airborne).toBe(true);
    // Six extra commands. The first drain falls either mid-air or on landing.
    for (let seq = stall + 1; seq <= stall + 6; seq++) send(seq);
    for (let seq = stall + 7; seq <= 42; seq++) tick(seq);
    expect(a.snapshot(g, news())!.ack).toBe(36);
    expect(p.airborne).toBe(false);
    for (let seq = 43; seq <= 49; seq++) tick(seq);
    expect(p.z / M).toBeGreaterThan(0.3);
    for (let seq = 50; seq <= 160; seq++) tick(seq);
    expect(a.waiting).toBeLessThanOrEqual(1);
  });

  it('after a stall the commands that piled up do not wait for good: input delay comes back down', () => {
    const g = sharedWorld();
    const a = new Seat();
    a.receive(g, { t: 'join', name: 'Ана', save: null, touch: false }, new Set());
    let seq = 1;
    /** `n` steps of commands at once, a horn pressed before each when `horn`. */
    const send = (n: number, horn = false): void => {
      const intents = horn ? Array.from({ length: n }, (_, i): [number, { do: 'horn' }] => [seq + i, { do: 'horn' }]) : [];
      a.receive(g, { t: 'cmd', seq, steps: Array.from({ length: n }, () => step(['up'])), intents }, new Set());
      seq += n;
    };
    let horns = 0;
    const tick = (): void => {
      a.beforeStep();
      g.step(1 / 60);
      a.afterStep();
      const played = a.sound.take().filter((c) => c[0] === 'horn').length;
      expect(played).toBeLessThanOrEqual(1);
      horns += played;
    };
    // a steady line: one comes, one is played, none waits
    for (let i = 0; i < 60; i++) {
      send(1);
      tick();
    }
    expect(a.waiting).toBe(0);
    // the line stalls for 6 steps, then all six come at once
    for (let i = 0; i < 6; i++) tick();
    send(6);
    const waited: number[] = [];
    horns = 0;
    for (let i = 0; i < 3 * 60; i++) {
      // a horn at each of the next forty steps: the queue can shrink again after the last horn
      send(1, i < 40);
      tick();
      waited.push(a.waiting);
    }
    // it was a pile (six waiting), and within three seconds it is down to the one that should wait
    expect(Math.max(...waited.slice(0, 10))).toBeGreaterThanOrEqual(5);
    expect(a.waiting).toBeLessThanOrEqual(1);
    // nothing the player did was dropped with the commands let go by, and the car drove on
    expect(horns).toBe(40);
    expect(a.slot!.player.vehicle!.speed).toBeGreaterThan(5 * 14);
  });

  it('a slow page that sends its steps in bunches is not taken for a pile', () => {
    const g = sharedWorld();
    const a = new Seat();
    a.receive(g, { t: 'join', name: 'Ана', save: null, touch: false }, new Set());
    let seq = 1;
    let first = 0;
    // twenty frames a second: three steps at a time, every third step
    for (let i = 0; i < 4 * 60; i++) {
      if (i % 3 === 0) {
        a.receive(g, { t: 'cmd', seq, steps: [step(['up']), step(['up']), step(['up'])], intents: [] }, new Set());
        seq += 3;
      }
      a.beforeStep();
      if (i === 0) first = (a.snapshot(g, news())!.ack);
      g.step(1 / 60);
      a.afterStep();
    }
    // every step sent was played, in order: none was let go by
    expect(a.snapshot(g, news())!.ack - first).toBe(4 * 60 - 1);
  });
});


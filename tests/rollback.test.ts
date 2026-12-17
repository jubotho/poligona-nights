// What a player of the shared world sees while their browser moves the nearby cars on
// ahead of the game server and is corrected by it (`net/Prediction.ts`): a real `Seat`
// and `Game` as the server, a real `SharedClient` as the browser, a slow line between.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M } from '../src/core/math';
import { NET } from '../src/data/net';
import { VEHICLE_BY_ID } from '../src/data/vehicles';
import type { Vehicle } from '../src/entities/Vehicle';
import { Game } from '../src/Game';
import type { Slot } from '../src/game/Slot';
import type { NetClient } from '../src/net/NetClient';
import type { Prediction } from '../src/net/Prediction';
import type { ClientMsg, ServerMsg, StepCmd } from '../src/net/protocol';
import { Seat } from '../src/net/Seat';
import { SharedClient } from '../src/net/SharedClient';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

const file = fileURLToPath(new URL('../data/map/osm.json', import.meta.url));
const world = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');
const TRACTOR = Object.values(VEHICLE_BY_ID).find((d) => d.tows)!.id;
const DT = 1 / 60;

/** A car `d` metres ahead of `of` and `left` metres to its left, turned by `turn`, going `speed` m/s the way it faces. */
function put(v: Vehicle, of: { x: number; y: number; angle: number }, d: number, left: number, turn: number, speed: number): void {
  const c = Math.cos(of.angle),
    s = Math.sin(of.angle);
  v.place(of.x + (c * d + s * left) * M, of.y + (s * d - c * left) * M, of.angle + turn);
  v.vx = Math.cos(v.angle) * speed * M;
  v.vy = Math.sin(v.angle) * speed * M;
  v.speed = speed * M;
}

/** Only the two players and their cars on the street, and nobody else comes. */
/** Put a player behind the wheel of an M5 of their own where their car stands. */
function inM5(g: Game, s: Slot): void {
  const old = s.player.vehicle!;
  s.vehicleUse.leave(true);
  old.alive = false;
  const v = g.spawnVehicle('m5', old.x, old.y, old.angle, { owner: s.id });
  v.persistent = true;
  v.playerOwned = true;
  s.vehicleUse.homeCar = v;
  s.vehicleUse.enter(v);
}

function alone(g: Game, a: Slot, b: Slot): void {
  const keep = new Set([a.player.vehicle, b.player.vehicle]);
  for (const v of g.vehicles) if (!keep.has(v)) v.alive = false;
  g.vehicles = g.vehicles.filter((v) => v.alive);
  for (const n of g.npcs) n.alive = false;
  g.npcs = [];
  (g.traffic as { update: unknown }).update = () => {};
  (g.peds as { update: unknown }).update = () => {};
}

/**
 * Ана's browser `lag` steps away from the server each way, Боби's commands arriving at
 * once. `arrange` sets the street on the server before the browser hears of it.
 */
function line(lag: number, arrange: (g: Game, a: Slot, b: Slot) => void, touch = false, initialHeld: StepCmd['held'] = []) {
  const g = new Game(world, new AudioSynth(), 9);
  g.shared = true;
  g.resetWorld();
  const seat = new Seat(),
    other = new Seat();
  seat.receive(g, { t: 'join', name: 'Ана', save: null, touch }, new Set());
  other.receive(g, { t: 'join', name: 'Боби', save: null, touch: false }, new Set(['ана']));
  // the drives below are measured for the M5: a new game picks a top car at random
  for (const s of [seat.slot!, other.slot!]) inM5(g, s);
  arrange(g, seat.slot!, other.slot!);
  g.rebuildGrids();

  const c = new Game(world, new AudioSynth(), 1);
  c.shared = true;
  const input = new InputManager(null);
  (input as { touch: boolean }).touch = touch;
  const me = c.addSlotAsIs({ input, audio: new AudioSynth(), id: seat.slot!.id });
  me.state = 'playing';
  const handlers: ((m: ServerMsg) => void)[] = [];
  const up: { at: number; m: ClientMsg }[] = [];
  const down: { at: number; m: ServerMsg }[] = [];
  let t = 0,
    seq = 1,
    held = initialHeld;
  const net = { onMessage: (h: (m: ServerMsg) => void) => handlers.push(h), send: (m: ClientMsg) => up.push({ at: t + lag, m: structuredClone(m) }) } as unknown as NetClient;
  const client = new SharedClient(c, me, net, () => t / 60);
  const serve = (): void => {
    while (up.length && up[0]!.at <= t) seat.receive(g, up.shift()!.m, new Set());
    other.receive(g, { t: 'cmd', seq: seq++, steps: [{ held, stick: [0, 0], look: [0, 0, 0, 0] }], intents: [] }, new Set());
    seat.beforeStep();
    other.beforeStep();
    g.uiTime += DT;
    g.step(DT);
    seat.afterStep();
    other.afterStep();
    if (t % 2 === 1) {
      const snap = seat.snapshot(g, { cues: [], booms: [], pops: [] });
      if (snap) down.push({ at: t + lag, m: structuredClone(snap) });
    }
    while (down.length && down[0]!.at <= t) {
      const m = down.shift()!.m;
      for (const h of handlers) h(m);
    }
    t++;
  };
  while (!client.ready && t < 60) serve();
  expect(client.ready).toBe(true);
  return {
    g,
    c,
    me,
    input,
    client,
    a: seat.slot!,
    b: other.slot!,
    /** One step of the browser, a frame, one step of the server. */
    tick(): void {
      client.step(DT);
      client.frame(DT);
      serve();
    },
    /** The server goes on for `n` steps while the browser's page draws no frame. */
    stall(n: number): void {
      for (let i = 0; i < n; i++) serve();
    },
    /** What Боби holds from now on. */
    hold: (h: StepCmd['held']): void => void (held = h),
    /** The browser's copy of a car of the server's. */
    mine: (v: Vehicle): Vehicle => c.vehicles.find((o) => o.id === v.id)!,
    group: (): readonly Vehicle[] => (client as unknown as { prediction: Prediction }).prediction.group,
  };
}

/** A car as the view draws it half way between two steps (`Actors3D`). */
const drawn = (v: Vehicle) => ({ x: v.rx(0.5), y: v.ry(0.5), angle: v.rangle(0.5), halfL: v.halfL, halfW: v.halfW });
/** How deep two boxes are in each other (0: apart). */
function depth(g: Game, a: ReturnType<typeof drawn>, b: ReturnType<typeof drawn>): number {
  const m = { nx: 0, ny: 0, depth: 0 };
  return g.physics.obbOverlap(a, b, m) ? m.depth : 0;
}

describe('what a player sees while their browser runs ahead of the server', () => {
  it.each([
    { distance: 30, left: 0, speed: 0, other: 30, turn: Infinity },
    { distance: 84, left: 1.8, speed: 42, other: 42, turn: 32 },
  ])('shows the bumpers meeting at the sound of a knock from $distance m away', ({ distance, left, speed, other, turn }) => {
    const l = line(6, (g, a, b) => {
      alone(g, a, b);
      const car = a.player.vehicle!;
      put(b.player.vehicle!, car, distance, left, Math.PI, other);
      put(car, car, 0, 0, 0, speed);
    }, false, ['up']);
    const a = l.mine(l.a.player.vehicle!), b = l.mine(l.b.player.vehicle!);
    let heard = false;
    l.c.audio.crash = () => { heard = true; };
    l.input.hold('up');
    let last: ReturnType<typeof drawn> | undefined;
    for (let i = 0; i < 60 && !heard; i++) {
      if (i === turn) l.hold(['up', 'left']);
      l.tick();
      const now = drawn(b);
      // Catch up on approach, without a multi-metre jump at contact.
      if (last) expect(Math.hypot(now.x - last.x, now.y - last.y) / M).toBeLessThan(1.5);
      last = now;
    }
    expect(heard).toBe(true);
    const m = { nx: 0, ny: 0, depth: 0 };
    expect(l.c.physics.obbOverlap(drawn(a), drawn(b), m, 0.3 * M)).toBe(true);
    expect(Math.abs(m.depth) / M).toBeLessThan(0.3);
  });

  it('two cars that meet after a late turn of the wheel are never drawn inside each other', () => {
    // both at 20 m/s towards each other, Боби 2.5 m to the left: they would pass, until Боби steers in
    const lateTurn = (steerAt: number, settle: boolean): { deepest: number; hit: boolean } => {
      const l = line(6, (g, a, b) => {
        alone(g, a, b);
        const at = { x: a.player.vehicle!.x, y: a.player.vehicle!.y, angle: a.player.vehicle!.angle };
        put(a.player.vehicle!, at, 0, 0, 0, 20);
        put(b.player.vehicle!, at, 40, 2.5, Math.PI, 20);
      });
      // the control: the same drive with the glides left to cross each other
      if (!settle) (l.client as unknown as { prediction: { settle: () => void } }).prediction.settle = () => {};
      l.input.hold('up');
      l.hold(['up']);
      const ca = l.a.player.vehicle!,
        cb = l.b.player.vehicle!;
      let deepest = 0,
        hit = false;
      for (let i = 0; i < 150; i++) {
        if (i === steerAt) l.hold(['up', 'left']);
        l.tick();
        deepest = Math.max(deepest, depth(l.c, drawn(l.mine(ca)), drawn(l.mine(cb))));
        hit ||= ca.health < ca.def.health && cb.health < cb.def.health;
      }
      return { deepest, hit };
    };
    let left = 0,
      kept = 0,
      hits = 0;
    // the turn comes at every moment of the last quarter second before they would pass
    for (let steerAt = 20; steerAt <= 34; steerAt++) {
      left = Math.max(left, lateTurn(steerAt, false).deepest);
      const r = lateTurn(steerAt, true);
      kept = Math.max(kept, r.deepest);
      if (r.hit) hits++;
    }
    expect(hits).toBeGreaterThan(5);
    // left alone the two are drawn metres inside each other; kept apart, never more than a touch
    expect(left / M).toBeGreaterThan(1.5);
    expect(kept / M).toBeLessThan(0.3);
  });

  it('a car coming fast glides into the present and out of it again: it never jumps', () => {
    // Ана stands; Боби comes from 140 m at 30 m/s, 4 m to the side, passes and drives on
    const l = line(6, (g, a, b) => {
      alone(g, a, b);
      const at = { x: a.player.vehicle!.x, y: a.player.vehicle!.y, angle: a.player.vehicle!.angle };
      put(b.player.vehicle!, at, 140, 4, Math.PI, 30);
    });
    l.hold(['up']);
    const cb = l.b.player.vehicle!;
    const b = l.mine(cb);
    let was = { x: b.rx(1), y: b.ry(1) },
      most = 0,
      ahead = false,
      back = false;
    for (let i = 0; i < 420; i++) {
      l.tick();
      const now = { x: b.rx(1), y: b.ry(1) };
      // drawn no further in one step than its own speed takes it, plus the glide
      const allowed = (Math.hypot(cb.vx, cb.vy) / M + NET.glideSpeed) * DT + 0.25;
      most = Math.max(most, Math.hypot(now.x - was.x, now.y - was.y) / M - allowed);
      was = now;
      const inGroup = l.group().includes(b);
      ahead ||= inGroup;
      back ||= ahead && !inGroup;
    }
    expect(ahead).toBe(true);
    expect(back).toBe(true);
    expect(most).toBeLessThanOrEqual(0);
  });

  it('a jump goes up and comes down smoothly whatever the server says in between', () => {
    const l = line(0, (_g, a) => void a.vehicleUse.leave(true));
    expect(l.me.player.vehicle).toBeNull();
    for (let i = 0; i < 20; i++) l.tick();
    l.me.controls.intend({ do: 'jump' });
    let top = 0,
      was = l.me.player.rz(0.25),
      roughest = 0;
    for (let i = 0; i < 60; i++) {
      l.tick();
      const z = l.me.player.rz(0.25);
      top = Math.max(top, z);
      roughest = Math.max(roughest, Math.abs(z - was));
      was = z;
    }
    expect(top / M).toBeGreaterThan(0.4);
    expect(l.a.player.z).toBe(0);
    // no drop towards the ground in the middle of the jump (one step of a jump is under 10 cm)
    expect(roughest / M).toBeLessThan(0.12);
  });

  it('a page whose frames come slowly still has its own standing car where the server has it', () => {
    const l = line(2, () => {});
    const own = l.a.player.vehicle!;
    for (let i = 0; i < 40; i++) {
      // five frames a second, as a headless page under load: many snapshots between two steps
      l.stall(11);
      l.tick();
      const car = l.me.player.vehicle!;
      expect(car.id).toBe(own.id);
      expect(Math.hypot(car.x - own.x, car.y - own.y) / M, `frame ${i}`).toBeLessThan(0.1);
    }
  });

  it('a crash the browser runs ahead of is a knock on the server only: no fragile load feels it twice', () => {
    const l = line(6, (g, a, b) => {
      alone(g, a, b);
      const car = a.player.vehicle!;
      put(b.player.vehicle!, car, 14, 0, 0.4, 0);
      put(car, car, 0, 0, 0, 12);
    });
    let server = 0,
      browser = 0,
      felt = 0;
    l.a.bus.on('VEHICLE_HIT', () => void server++);
    l.me.bus.on('VEHICLE_HIT', () => void browser++);
    l.c.bus.on('VEHICLE_HIT', () => void browser++);
    l.c.physics.onKnock = ((told) => (x: number, y: number) => (felt++, told?.(x, y)))(l.c.physics.onKnock);
    l.input.hold('up');
    for (let i = 0; i < 120; i++) l.tick();
    // the browser did live the crash (and played it again on every snapshot), and told nobody of it
    expect(felt).toBeGreaterThan(0);
    expect(server).toBeGreaterThan(0);
    expect(browser).toBe(0);
  });

  it('a tractor and its trailer are moved on together or not at all, within the budget: a phone too', () => {
    for (const touch of [false, true]) {
      const l = line(
        6,
        (g, a) => {
          const at = { x: a.player.vehicle!.x, y: a.player.vehicle!.y, angle: a.player.vehicle!.angle };
          for (let i = 0; i < 20; i++) {
            const turn = (i / 20) * Math.PI * 2;
            const v = g.spawnVehicle(TRACTOR, at.x + Math.cos(turn) * 45 * M, at.y + Math.sin(turn) * 45 * M, turn + Math.PI);
            v.driver = 'ai';
          }
        },
        touch,
      );
      for (let i = 0; i < 30; i++) l.tick();
      const group = l.group();
      const max = touch ? NET.predict.phoneMax : NET.predict.max;
      expect(group.length).toBeGreaterThan(max - 2);
      expect(group.length).toBeLessThanOrEqual(max);
      const ids = new Set(group.map((v) => v.id));
      for (const v of group) {
        if (v.trailerId) expect(ids.has(v.trailerId), 'a tractor with its trailer').toBe(true);
        if (v.towedById) expect(ids.has(v.towedById), 'a trailer with its tractor').toBe(true);
      }
    }
  });

  it('alone on a slow line, a snapshot moves the own car by no more than the rounding', () => {
    const l = line(6, (g, a, b) => {
      // nobody else about: what is left is only the browser against the server
      alone(g, a, b);
      put(b.player.vehicle!, { x: a.player.vehicle!.x, y: a.player.vehicle!.y, angle: a.player.vehicle!.angle }, -300, 0, 0, 0);
    });
    const car = l.mine(l.a.player.vehicle!);
    const moved: number[] = [];
    for (let i = 0; i < 900; i++) {
      // a weaving drive, on and off the paving
      l.input.hold('up', i % 240 < 200);
      l.input.hold('left', i % 180 < 50);
      l.input.hold('right', i % 180 >= 90 && i % 180 < 130);
      l.tick();
      moved.push(Math.hypot(car.ox, car.oy) / M);
    }
    moved.sort((x, y) => x - y);
    expect(Math.hypot(car.x - l.a.player.vehicle!.x, car.y - l.a.player.vehicle!.y) / M).toBeLessThan(6);
    expect(moved[Math.floor(moved.length * 0.95)]!).toBeLessThan(0.03);
  });
});

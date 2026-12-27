// The fire brigade and the water cannon: engines sent when cars burn near each other (more
// for a bigger fire), driving there by the roads and putting the fires out; the water
// knocking people over and shoving cars; a player's own engine, aimed where they look;
// and the shared world telling every browser where a cannon points and whether it sprays.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M, dist } from '../src/core/math';
import { FIRE } from '../src/data/fire';
import { getNpcType } from '../src/data/npcs';
import { CLIP_SOUNDS } from '../src/data/sounds';
import { VEHICLES, VEHICLE_BY_ID } from '../src/data/vehicles';
import { aimAt, nozzle } from '../src/entities/hose';
import { Vehicle } from '../src/entities/Vehicle';
import { Game } from '../src/Game';
import type { NetClient } from '../src/net/NetClient';
import type { ClientMsg, ServerMsg, Snapshot } from '../src/net/protocol';
import { VF } from '../src/net/protocol';
import { Seat } from '../src/net/Seat';
import { SharedClient } from '../src/net/SharedClient';
import { VR } from '../src/net/vehicleRow';
import { jetOf, wetness } from '../src/systems/Hoses';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

const file = fileURLToPath(new URL('../data/map/osm.json', import.meta.url));
const world = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');
const DT = 1 / 60;

/** A shared world with one player in it (their car parked by them), and that player's browser. */
function shared(): { g: Game; seat: Seat; deliver: () => Snapshot; me: ReturnType<Game['addSlotAsIs']> } {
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
  return { g, seat, deliver, me };
}

/** `n` cars blown up side by side on the road nearest (x, y), `gap` metres apart. */
function blowUp(g: Game, x: number, y: number, n: number, gap = 7): Vehicle[] {
  const hit = world.nav.nearestEdge(x, y, 200 * M, (e) => e.from.core && e.to.core)!;
  const out: Vehicle[] = [];
  for (let i = 0; i < n; i++) {
    const at = (i - (n - 1) / 2) * gap * M;
    const v = g.spawnVehicle('octavia', hit.x + hit.edge.dirX * at, hit.y + hit.edge.dirY * at, Math.atan2(hit.edge.dirY, hit.edge.dirX));
    g.carDamage.explode(v);
    out.push(v);
  }
  return out;
}

const engines = (g: Game): Vehicle[] => g.vehicles.filter((v) => v.alive && v.brain?.kind === 'brigade');

describe('where a fire engine sets off', () => {
  it('is never on the side of a boulevard that leads away from the fire: the next turn back may be a kilometre on', () => {
    // fires along the carriageways of a dual road, where half the streets near lead away
    const oneway = world.nav.edges.filter((e) => e.road.oneway && e.from.core && e.to.core && e.road.name.includes('Цариградско'));
    expect(oneway.length).toBeGreaterThan(10);
    let sent = 0;
    for (let i = 0; i < 12; i++) {
      const e = oneway[Math.floor((i * oneway.length) / 12)]!;
      const g = new Game(world, new AudioSynth(), 100 + i);
      const me = g.addSlotAsIs({ input: new InputManager(null), audio: new AudioSynth() });
      me.state = 'playing';
      me.player.place(e.from.x, e.from.y, 0);
      const cars = blowUp(g, e.from.x, e.from.y, 2);
      for (let k = 0; k < 60 * 6 && !engines(g).length; k++) g.brigade.update(DT);
      const v = engines(g)[0];
      if (!v) continue;
      sent++;
      const on = world.nav.nearestEdge(v.x, v.y, 10 * M, (o) => o.from.core && o.to.core)!.edge;
      const toward = (cars[0]!.x - v.x) * Math.cos(v.angle) + (cars[0]!.y - v.y) * Math.sin(v.angle);
      if (on.road.oneway) expect(toward, `fire ${i}, on ${on.road.name}`).toBeGreaterThanOrEqual(-10 * M);
    }
    expect(sent).toBeGreaterThan(8);
  });
});

describe('the fire engine', () => {
  it('is never in traffic or parked; it has a siren of its own, a cannon and a crew', () => {
    const fire = VEHICLES.filter((d) => d.hose);
    expect(fire.length).toBeGreaterThan(0);
    for (const d of fire) {
      expect(d.trafficWeight + d.parkedWeight, d.id).toBe(0);
      expect(d.siren, d.id).toBe(true);
      for (const s of d.sirens ?? []) expect(CLIP_SOUNDS[s], s).toBeTruthy();
      expect(getNpcType(d.driver).id).toBe(d.driver);
      expect(d.hose!.reach).toBeGreaterThan(d.hose!.near);
    }
    for (const b of FIRE.brigade.vehicles) expect(VEHICLE_BY_ID[b.id]?.hose, b.id).toBeTruthy();
  });

  it('turns its cannon at its own pace, and throws only as far as it reaches', () => {
    const v = new Vehicle(1, VEHICLE_BY_ID.firetruck!, '#c00');
    v.place(1000, 1000, 0);
    const d = v.def.hose!;
    // straight behind it, far off
    aimAt(v, 1000 - 300 * M, 1000);
    expect(v.hose!.wantReach).toBe(d.reach * M);
    v.update(DT);
    expect(Math.abs(v.hose!.yaw)).toBeCloseTo(d.turn * DT, 6);
    for (let i = 0; i < 60 * 4; i++) v.update(DT);
    expect(Math.abs(Math.abs(v.hose!.yaw) - Math.PI)).toBeLessThan(0.01);
    // near: never nearer than it can aim
    aimAt(v, nozzle(v).x + 1 * M, 1000);
    expect(v.hose!.wantReach).toBe(d.near * M);
  });
});

describe('the water', () => {
  /** A standing engine aiming at (x, y) and spraying, its cannon already there. */
  const spraying = (g: Game, x: number, y: number, at: { x: number; y: number }): Vehicle => {
    const v = g.spawnVehicle('firetruck', x, y, 0);
    // kept on the street though nobody is near (out there the traffic takes what nobody drives)
    v.persistent = true;
    aimAt(v, at.x, at.y);
    v.hose!.yaw = v.hose!.wantYaw;
    v.hose!.reach = v.hose!.wantReach;
    v.hose!.on = true;
    return v;
  };

  it('lands where it is aimed, hardest there, and not on those under the nozzle', () => {
    const { g } = shared();
    const p = g.slots[0]!.player;
    const v = spraying(g, p.x + 300 * M, p.y, { x: p.x + 300 * M + 25 * M, y: p.y });
    const j = jetOf(g, v);
    const n = nozzle(v);
    expect(j.reach).toBeGreaterThan(24 * M);
    expect(wetness(j, n.x + j.dx * j.reach, n.y + j.dy * j.reach, 0.3 * M)).toBe(1);
    expect(wetness(j, n.x + j.dx * 2 * M, n.y + j.dy * 2 * M, 0.3 * M)).toBe(0);
    expect(wetness(j, n.x + j.dx * j.reach + 8 * M * -j.dy, n.y + j.dy * j.reach + 8 * M * j.dx, 0.3 * M)).toBe(0);
  });

  it('puts a burning car out, knocks a person over (they get up, unhurt), shoves a car and drops a motorbike', () => {
    const { g } = shared();
    const p = g.slots[0]!.player;
    // a stretch of open road far from the player
    const hit = world.nav.nearestEdge(p.x + 280 * M, p.y + 120 * M, 300 * M, (e) => e.length > 40 * M && e.from.core)!;
    const e = hit.edge;
    const at = (s: number): { x: number; y: number } => ({ x: e.from.x + e.dirX * s * M, y: e.from.y + e.dirY * s * M });
    const target = at(28);
    // the player stands by to watch (people out of everyone's way are taken off the streets)
    g.slots[0]!.vehicleUse.leave(true);
    p.place(at(10).x - e.dirY * 8 * M, at(10).y + e.dirX * 8 * M, 0);
    const v = spraying(g, at(4).x, at(4).y, target);
    v.angle = Math.atan2(e.dirY, e.dirX);
    aimAt(v, target.x, target.y);
    v.hose!.yaw = v.hose!.wantYaw;
    v.hose!.reach = v.hose!.wantReach;
    const j = jetOf(g, v);
    // an open road: nothing in the water's way
    expect(j.reach).toBeGreaterThan(v.hose!.reach * 0.98);
    const land = { x: j.x + j.dx * j.reach, y: j.y + j.dy * j.reach };
    const [wreck] = blowUp(g, land.x, land.y, 1);
    wreck!.place(land.x, land.y, 0);
    expect(wreck!.fire).toBe(1);
    const hiker = g.spawnNpc('civilian', land.x + j.dy * 1.5 * M, land.y - j.dx * 1.5 * M);
    const car = g.spawnVehicle('golf', land.x - j.dy * 2.2 * M, land.y + j.dx * 2.2 * M, 0);
    car.parked = true;
    const bike = g.spawnVehicle('r1', land.x - j.dx * 2 * M, land.y - j.dy * 2 * M, 0);
    bike.driver = 'ai';
    bike.driverType = 'civilian';
    car.persistent = bike.persistent = true;
    const carFrom = { x: car.x, y: car.y };
    let thrown = false;
    for (let i = 0; i < 60 * (FIRE.water.douse + 1.5); i++) {
      g.step(DT);
      v.hose!.on = true;
      if (hiker.fling) thrown = true;
    }
    expect(wreck!.fire).toBe(0);
    expect(thrown).toBe(true);
    expect(dist(car.x, car.y, carFrom.x, carFrom.y)).toBeGreaterThan(0.5 * M);
    expect(bike.fallen).toBe(true);
    // the water off: everyone gets up, nobody is hurt
    v.hose!.on = false;
    for (let i = 0; i < 60 * 6; i++) g.step(DT);
    expect(hiker.alive).toBe(true);
    expect(hiker.fling).toBeNull();
  });

  it('saves a car that burns before it blows up', () => {
    const { g } = shared();
    const p = g.slots[0]!.player;
    const v = spraying(g, p.x + 400 * M, p.y + 400 * M, { x: p.x + 400 * M + 22 * M, y: p.y + 400 * M });
    const j = jetOf(g, v);
    const car = g.spawnVehicle('golf', j.x + j.dx * j.reach, j.y + j.dy * j.reach, 0);
    car.damage(car.health + 1, false);
    expect(car.onFire).toBe(true);
    car.fireTimer = 99;
    g.hoses.update(FIRE.water.save + 0.05);
    expect(car.onFire).toBe(false);
    expect(car.wreck).toBe(false);
  });
});

describe('the fire brigade', () => {
  it('comes when two cars burn near each other, two engines for five, none for one', () => {
    const { g } = shared();
    const p = g.slots[0]!.player;
    blowUp(g, p.x + 160 * M, p.y - 160 * M, 1);
    for (let i = 0; i < 60 * 2; i++) g.step(DT);
    expect(g.brigade.calls.length).toBe(0);
    expect(engines(g).length).toBe(0);

    blowUp(g, p.x - 170 * M, p.y + 170 * M, 2);
    for (let i = 0; i < 60 * 2; i++) g.step(DT);
    expect(g.brigade.calls.length).toBe(1);
    expect(engines(g).length).toBe(1);
    const e = engines(g)[0]!;
    expect(e.sirenOn).toBe(true);
    expect(e.driver).toBe('ai');
    // it sets off out of the player's sight
    expect(g.anyoneSees(e.x, e.y)).toBe(false);

    blowUp(g, p.x + 190 * M, p.y + 190 * M, 5, 6);
    for (let i = 0; i < 60 * (FIRE.brigade.every + 3); i++) g.step(DT);
    expect(g.brigade.calls.length).toBe(2);
    const big = g.brigade.calls.find((c) => c.cars.length === 5)!;
    expect(g.brigade.engines(big).length).toBe(2);
  });

  it('drives there, stops short, sprays until the fires are out, and drives off', () => {
    const { g } = shared();
    const p = g.slots[0]!.player;
    const cars = blowUp(g, p.x + 200 * M, p.y + 200 * M, 2);
    let sprayed = false;
    let t = 0;
    for (; t < 150 && cars.some((c) => c.fire > 0); t += DT) {
      g.step(DT);
      if (engines(g).some((e) => e.hose!.on)) sprayed = true;
    }
    expect(sprayed).toBe(true);
    expect(cars.every((c) => c.fire === 0)).toBe(true);
    // well before the fires burn out by themselves
    expect(t).toBeLessThan(FIRE.wreckBurns * 0.8);
    for (let i = 0; i < 60 * (FIRE.brigade.linger + 2); i++) g.step(DT);
    expect(engines(g).length).toBe(0);
    expect(g.brigade.calls.length).toBe(0);
  });

  it('leaves a fire far from every player to burn out by itself', () => {
    const { g } = shared();
    const p = g.slots[0]!.player;
    const far = (FIRE.near + 150) * M;
    blowUp(g, p.x + far, p.y, 3);
    for (let i = 0; i < 60 * 2; i++) g.step(DT);
    expect(g.brigade.calls.length).toBe(0);
    expect(engines(g).length).toBe(0);
  });

  it('a burning wreck stays on the street for the brigade; one put out goes as before', () => {
    const { g } = shared();
    const p = g.slots[0]!.player;
    const [w] = blowUp(g, p.x + 200 * M, p.y - 200 * M, 1);
    w!.wreckTime = 130;
    for (let i = 0; i < 60; i++) g.step(DT);
    expect(w!.alive).toBe(true);
    w!.fire = 0;
    for (let i = 0; i < 60; i++) g.step(DT);
    expect(w!.alive).toBe(false);
  });
});

describe('a player at the cannon, in the shared world', () => {
  it('aims where they look and sprays while the button is held; the browsers are told where it points', () => {
    const { g, seat, deliver, me } = shared();
    const s = seat.slot!;
    s.vehicleUse.leave(true);
    const p = s.player;
    const v = g.spawnVehicle('firetruck', p.x, p.y + 60, 0);
    s.vehicleUse.enter(v);
    expect(s.driving).toBe(v);
    // the commands the server plays: the button held, looking to the truck's left
    s.input.hold('spray');
    s.player.aimX = v.x;
    s.player.aimY = v.y - 20 * M;
    for (let i = 0; i < 60 * 2; i++) g.step(DT);
    expect(v.hose!.on).toBe(true);
    expect(v.hose!.yaw).toBeCloseTo(-Math.PI / 2, 1);
    // spraying, the view stays where it looks: the server never turns the look for the player
    const snap = deliver();
    const row = snap.v.find((r) => r[VR.id] === v.id)!;
    expect(row[VR.flags] & VF.spray).toBeTruthy();
    expect(row[VR.hoseYaw]).toBeCloseTo(v.hose!.yaw, 2);
    expect(row[VR.hoseReach]).toBeCloseTo(v.hose!.reach, 0);
    // out of the truck, it is anyone's to see: drawn as told
    s.input.hold('spray', false);
    s.vehicleUse.leave(true);
    v.hose!.on = true;
    v.hose!.yaw = 1.2;
    deliver();
    deliver();
    const seen = me.g.vehicles.find((o) => o.id === v.id)!;
    expect(seen.hose!.on).toBe(true);
    expect(seen.hose!.yaw).toBeCloseTo(1.2, 2);
    // a paused player's cannon stops
    s.vehicleUse.enter(v);
    s.input.hold('spray');
    s.state = 'paused';
    g.step(DT);
    expect(v.hose!.on).toBe(false);
  });
});

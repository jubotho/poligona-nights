// Motorbikes: how they ride (a lean makes the turn), how a hard crash throws their rider
// off (a player or a rider of the traffic: flying, sliding, lying, up again, unhurt), how
// the shared world tells it, and the rider's real body sat on the bike in the view.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { AudioSynth } from '../src/core/AudioSynth';
import { InputManager } from '../src/core/InputManager';
import { M } from '../src/core/math';
import { MOTORBIKES, SOFIA_BIKES } from '../src/data/bikes';
import { VEHICLE_BY_ID } from '../src/data/vehicles';
import { bikeLean, wheelieOf } from '../src/entities/bikeRide';
import { stepFling, throwBody } from '../src/entities/Fling';
import type { Flingable } from '../src/entities/Fling';
import { makeBrain, Vehicle } from '../src/entities/Vehicle';
import { Game } from '../src/Game';
import type { NetClient } from '../src/net/NetClient';
import type { ClientMsg, ServerMsg, Snapshot } from '../src/net/protocol';
import { NF_FLING_SHIFT } from '../src/net/protocol';
import { Seat } from '../src/net/Seat';
import { SharedClient } from '../src/net/SharedClient';
import { buildVehicle } from '../src/render/three/vehicleModel';
import { riderBones, seatRider } from '../src/render/three/riderPose';
import { partsOf } from '../src/systems/CarParts';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';

const file = fileURLToPath(new URL('../data/map/osm.json', import.meta.url));
const world = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');

const bike = (id = 'r1'): Vehicle => {
  const v = new Vehicle(1, VEHICLE_BY_ID[id]!, '#1b3f9c');
  v.place(1000, 1000, 0);
  v.driver = 'player';
  return v;
};
/** Ride `v` for `s` seconds with these controls. */
function ride(v: Vehicle, s: number, input: Partial<Vehicle['input']>): void {
  Object.assign(v.input, { throttle: 0, brake: 0, steer: 0, handbrake: false }, input);
  for (let i = 0; i < s * 60; i++) {
    v.beginStep();
    v.update(1 / 60);
  }
}

describe('a motorbike rides by its own physics', () => {
  it('the superbikes are fast, light and narrow; a scooter is none of those', () => {
    for (const d of SOFIA_BIKES) {
      expect(d.bike, d.id).toBeTruthy();
      expect(d.width, d.id).toBeLessThan(1);
      expect(d.mass, d.id).toBeLessThan(350);
      // a bike has none of a car's dents or parts to lose
      expect(partsOf(d), d.id).toEqual([]);
    }
    const r1 = VEHICLE_BY_ID.r1!,
      pcx = VEHICLE_BY_ID.pcx!;
    expect(r1.maxSpeed).toBeGreaterThanOrEqual(58);
    expect(r1.accel).toBeGreaterThan(VEHICLE_BY_ID.golf!.accel * 1.5);
    expect(pcx.maxSpeed).toBeLessThan(25);
    // more of them on a busy road than anywhere else
    expect(r1.pace!.busyWeight!).toBeGreaterThan(r1.trafficWeight * 5);
    expect(r1.pace!.busy![0]).toBeGreaterThan(r1.pace!.cruise![1]);
  });

  it('leans into a turn at its own rate, never past its lean, and the lean makes the turn', () => {
    const v = bike();
    ride(v, 4, { throttle: 0.6 });
    const speed = v.speed;
    expect(speed / M).toBeGreaterThan(20);
    // a moment after asking, it is still on its way over
    ride(v, 0.1, { steer: 1, throttle: 0.2 });
    const early = bikeLean(v.def, v.speed, v.steerAngle);
    expect(early).toBeGreaterThan(0);
    expect(early).toBeLessThan(v.def.bike!.leanRate * 0.1 + 0.05);
    ride(v, 1.5, { steer: 1, throttle: 0.2 });
    const lean = bikeLean(v.def, v.speed, v.steerAngle);
    expect(lean).toBeCloseTo(v.def.bike!.lean, 1);
    // the turn is the one the lean makes at this speed, `turn` times as tight as a real
    // bike's: tan(lean) = v ω / (g turn)
    const vs = v.speed / M;
    expect(Math.abs(v.omega)).toBeCloseTo((9.81 * MOTORBIKES.turn * Math.tan(lean)) / vs, 1);
    // tighter than a car turns at this speed
    const car = bike('octavia');
    car.vx = car.speed = v.speed;
    ride(car, 1.5, { steer: 1, throttle: 0.6 });
    expect(car.speed).toBeGreaterThan(v.speed * 0.9);
    expect(vs / Math.abs(v.omega)).toBeLessThan((car.speed / M / Math.abs(car.omega)) * 0.8);
    // let go: it stands up again
    ride(v, 1.5, { throttle: 0.2 });
    expect(Math.abs(bikeLean(v.def, v.speed, v.steerAngle))).toBeLessThan(0.05);
  });

  it('a lean twice as fast makes a turn twice as wide... or more: the same lean, wider at speed', () => {
    const turn = (throttle: number): number => {
      const v = bike();
      ride(v, 3, { throttle });
      ride(v, 2, { steer: 1, throttle: 0 });
      return v.speed / Math.abs(v.omega) / M;
    };
    expect(turn(1)).toBeGreaterThan(turn(0.3) * 2);
  });

  it('its whole state is a car\'s: ridden again from it, it rides the same', () => {
    const a = bike(),
      b = bike();
    ride(a, 2, { throttle: 1 });
    ride(a, 0.4, { throttle: 0.5, steer: -0.7 });
    Object.assign(b, { x: a.x, y: a.y, angle: a.angle, vx: a.vx, vy: a.vy, steerAngle: a.steerAngle, spin: a.spin, speed: a.speed });
    ride(a, 1, { throttle: 0.5, steer: 0.4 });
    ride(b, 1, { throttle: 0.5, steer: 0.4 });
    expect(b.x).toBeCloseTo(a.x, 6);
    expect(b.angle).toBeCloseTo(a.angle, 9);
  });

  it('the front wheel lifts under full throttle low down, not at cruise, never on a scooter; braking hard lifts the back', () => {
    const r1 = VEHICLE_BY_ID.r1!;
    expect(wheelieOf(r1, 1, 6 * M, false)).toBeGreaterThan(0.5);
    expect(wheelieOf(r1, 1, 60 * M, false)).toBe(0);
    expect(wheelieOf(r1, 0.3, 6 * M, false)).toBe(0);
    expect(wheelieOf(VEHICLE_BY_ID.pcx!, 1, 6 * M, false)).toBe(0);
    expect(wheelieOf(r1, 0, 25 * M, true)).toBeLessThan(0);
    // and it pulls a little less on its back wheel
    const a = bike(),
      c = new Vehicle(2, { ...r1, bike: { ...r1.bike!, wheelie: 0 } }, '#fff');
    c.place(1000, 1000, 0);
    c.driver = 'player';
    ride(a, 1, { throttle: 1 });
    ride(c, 1, { throttle: 1 });
    expect(a.speed).toBeLessThan(c.speed);
  });
});

describe('a hard crash throws the rider off, as fast as they went', () => {
  const flight = (speed: number): number => {
    const e: Flingable & { x: number; y: number } = { x: 0, y: 0, vx: 0, vy: 0, z: 0, vz: 0, fling: null };
    throwBody(e, speed * M, 0, 3 * M, 0.85 * M);
    let t = 0;
    while (e.fling && t < 30) {
      stepFling(e, 1 / 60);
      e.x += e.vx / 60;
      t += 1 / 60;
    }
    expect(e.fling).toBeNull();
    expect(e.z).toBe(0);
    return e.x / M;
  };

  it('flies, lands, slides and gets up; faster, further', () => {
    const slow = flight(8),
      fast = flight(30);
    expect(slow).toBeGreaterThan(3);
    expect(fast).toBeGreaterThan(slow * 3);
    // a short slide once down: most of the way is the flight
    expect(fast).toBeLessThan(40);
  });

  it('a bike down on its side scrapes to a stop within a few metres', () => {
    const v = new Vehicle(3, VEHICLE_BY_ID.r1!, '#fff');
    v.fallen = true;
    v.vx = 15 * M;
    v.update(1 / 60);
    let x = 0;
    for (let i = 0; i < 600 && Math.abs(v.vx) > 0.01; i++) {
      x += v.vx / 60;
      v.update(1 / 60);
    }
    expect(x / M).toBeLessThan(15 ** 2 / (2 * MOTORBIKES.throw.bikeSlide) + 0.5);
  });

  const shared = (): { g: Game; seat: Seat; deliver: () => Snapshot; me: ReturnType<Game['addSlotAsIs']> } => {
    const g = new Game(world, new AudioSynth(), 9);
    g.shared = true;
    g.resetWorld();
    const seat = new Seat();
    seat.join(g, 'Ана', null, false, new Set());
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
  };

  it('a player: off the bike and through the air, the bike down on its side, told to their browser; a gentle knock does nothing', () => {
    const { g, seat, deliver, me } = shared();
    const s = seat.slot!;
    s.vehicleUse.leave(true);
    const p = s.player;
    const v = g.spawnVehicle('r1', p.x, p.y + 40, 0);
    s.vehicleUse.enter(v);
    expect(p.vehicle).toBe(v);
    v.speed = 25 * M;
    // a knock that throws a rider of the traffic, a player holds on through
    g.carDamage.dent(v, v.x + v.halfL, v.y, -1, 0, MOTORBIKES.throw.atPlayer - 1);
    expect(p.vehicle).toBe(v);
    expect(v.fallen).toBe(false);
    g.carDamage.dent(v, v.x + v.halfL, v.y, -1, 0, 16);
    expect(p.vehicle).toBeNull();
    expect(v.fallen).toBe(true);
    expect(p.fling?.phase).toBe('air');
    expect(p.vx / M).toBeCloseTo(25 * MOTORBIKES.throw.keep, 1);
    expect(p.z).toBeGreaterThan(0);
    // nobody steers a thrown body, nor gets on a bike while thrown
    s.vehicleUse.enter(v);
    expect(p.vehicle).toBeNull();
    const snap = deliver();
    expect(snap.me.body[9]).toBe(1);
    expect(me.player.fling?.phase).toBe('air');
    expect(me.g.vehicles.find((o) => o.id === v.id)?.fallen).toBe(true);
    // unhurt, and up again in a few seconds
    const health = p.health;
    for (let i = 0; i < 60 * 8 && p.fling; i++) g.step(1 / 60);
    expect(p.fling).toBeNull();
    expect(p.health).toBe(health);
    // getting on again stands the bike up
    p.place(v.x, v.y - 20);
    s.vehicleUse.enter(v);
    expect(v.fallen).toBe(false);
  });

  it('a rider of the traffic too: thrown, down on the road, then up and walking off', () => {
    const { g, seat } = shared();
    const p = seat.slot!.player;
    const v = g.spawnVehicle('zx10r', p.x + 300, p.y + 300, 0);
    v.driver = 'ai';
    v.driverType = 'civilian';
    v.brain = makeBrain('traffic');
    v.speed = 20 * M;
    const before = g.npcs.length;
    g.carDamage.dent(v, v.x + v.halfL, v.y, -1, 0, 18);
    expect(v.driver).toBe('none');
    expect(v.fallen).toBe(true);
    expect(g.npcs.length).toBe(before + 1);
    const n = g.npcs[g.npcs.length - 1]!;
    expect(n.fling?.phase).toBe('air');
    const snap = seat.snapshot(g, { cues: [], booms: [], pops: [] })!;
    const row = snap.n.find((r) => r[0] === n.id);
    expect(row).toBeTruthy();
    expect(row![4] >> NF_FLING_SHIFT).toBe(1);
    expect(row![7]).toBeGreaterThan(0);
    for (let i = 0; i < 60 * 10 && n.fling; i++) g.step(1 / 60);
    expect(n.fling).toBeNull();
    expect(n.alive).toBe(true);
  });
});

describe('the bike and its rider in 3D', () => {
  // the models draw a few textures on a canvas (the plate, the shadow): a stand-in that draws nothing
  beforeAll(() => {
    const ctx: unknown = new Proxy({}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 10 }) : String(k).startsWith('create') ? () => ({ addColorStop: () => {} }) : () => {}), set: () => true });
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, style: {}, getContext: () => ctx }) });
  });
  it('every bike builds, in a handful of draw calls, with its seat, grips and pegs', () => {
    for (const d of SOFIA_BIKES) {
      const v = new Vehicle(3, d, d.colors[0]!);
      const view = buildVehicle(v);
      expect(view.bike, d.id).toBeTruthy();
      let meshes = 0;
      view.group.traverse((o) => {
        if ((o as THREE.Mesh).isMesh && !o.userData.batch) meshes++;
      });
      expect(meshes, d.id).toBeLessThan(16);
      const b = view.bike!;
      expect(b.seat.y).toBeCloseTo(d.bike!.seat + 0.03, 2);
      expect(b.pegs[0].z).toBeLessThan(0);
      expect(b.pegs[1].z).toBeGreaterThan(0);
      expect(view.heads.length + view.tails.length).toBeGreaterThan(1);
    }
  });

  it('the rider\'s hands reach the grips and their feet the pegs, however the bike leans', () => {
    const view = buildVehicle(new Vehicle(4, VEHICLE_BY_ID.mt09!, '#2b3240'));
    const b = view.bike!;
    const body = skeleton();
    const bones = riderBones(body)!;
    expect(bones).toBeTruthy();
    for (const lean of [0, 0.7, -0.8]) {
      b.lean.rotation.x = lean;
      view.group.updateMatrixWorld(true);
      const ride = { frame: b.body, seat: b.seat, pegs: b.pegs, grips: b.grips, tuck: 0.3, scale: 1, head: new THREE.Vector3() };
      seatRider(body, bones, 0, ride);
      body.updateMatrixWorld(true);
      for (let i = 0; i < 2; i++) {
        const hand = bones.arms[i]![2].getWorldPosition(new THREE.Vector3());
        const foot = bones.legs[i]![2].getWorldPosition(new THREE.Vector3());
        expect(hand.distanceTo(b.grips[i]!.getWorldPosition(new THREE.Vector3())), `hand ${i} at ${lean}`).toBeLessThan(0.03);
        expect(foot.distanceTo(b.body.localToWorld(b.pegs[i]!.clone())), `foot ${i} at ${lean}`).toBeLessThan(0.03);
      }
      // the head is above the seat, on the bike's side of its lean
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(b.body.getWorldQuaternion(new THREE.Quaternion()));
      expect(ride.head.clone().sub(b.body.localToWorld(b.seat.clone())).dot(up)).toBeGreaterThan(0.5);
    }
  });
});

/** A skeleton with the bones the bodies share, standing about 1.75 m tall, facing +x. */
function skeleton(): THREE.Object3D {
  const root = new THREE.Group();
  const bone = (name: string, parent: THREE.Object3D, x: number, y: number, z: number): THREE.Bone => {
    const b = new THREE.Bone();
    b.name = `Bip01_${name}`;
    b.position.set(x, y, z);
    parent.add(b);
    return b;
  };
  const hips = bone('Pelvis', root, 0, 0.92, 0);
  const spine = bone('Spine', hips, 0, 0.1, 0);
  const neck = bone('Neck', spine, 0, 0.45, 0);
  bone('Head', neck, 0, 0.12, 0);
  for (const side of [-1, 1]) {
    const s = side < 0 ? 'L' : 'R';
    const ua = bone(`${s}_UpperArm`, spine, 0, 0.4, side * 0.2);
    const fa = bone(`${s}_Forearm`, ua, 0, -0.29, 0);
    bone(`${s}_Hand`, fa, 0, -0.26, 0);
    const th = bone(`${s}_Thigh`, hips, 0, -0.04, side * 0.1);
    const ca = bone(`${s}_Calf`, th, 0, -0.43, 0);
    bone(`${s}_Foot`, ca, 0, -0.42, 0);
  }
  root.updateMatrixWorld(true);
  return root;
}

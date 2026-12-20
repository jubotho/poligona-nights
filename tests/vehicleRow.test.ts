// A vehicle's row on the line (net/vehicleRow.ts): what is written, to the byte, and what the two
// readers make of it. `Mirror` draws others in the past, `Prediction` moves a car on from its exact
// state. The rows of really driven vehicles are pinned in vehicleDrive.test.ts.
import { describe, expect, it } from 'vitest';
import { VEHICLE_BY_ID } from '../src/data/vehicles';
import { Vehicle, makeBrain } from '../src/entities/Vehicle';
import type { Game } from '../src/Game';
import type { Slot } from '../src/game/Slot';
import { Mirror } from '../src/net/Mirror';
import { Prediction } from '../src/net/Prediction';
import type { Snapshot, VehicleRow } from '../src/net/protocol';
import * as snapshot from '../src/net/snapshot';
import { vehicleFlags, vehicleRow } from '../src/net/vehicleRow';

const DRIVER = 9;
const make = (id: string): Vehicle => new Vehicle(123, VEHICLE_BY_ID[id]!, '#ffffff');

/** A vehicle with a different number in every field, so that no two can change places unseen. */
function busy(id: string): Vehicle {
  const v = make(id);
  v.place(1234.56, 789.04, 1.23456);
  Object.assign(v, { vx: 101.26, vy: -52.34, steerAngle: 0.123456, health: 55.6, skid: 0.4567, spin: 0.6543, driver: 'player', driverSlot: DRIVER, sirenOn: true, braking: true });
  Object.assign(v.input, { throttle: 0.7891, steer: -0.3214, brake: 0.2468, pitch: -0.5678 });
  if (v.flight) Object.assign(v.flight, { z: 321.09, vz: -12.34, bank: 0.3456, lever: 0.8642 });
  if (v.hose) Object.assign(v.hose, { on: true, yaw: 1.4567, reach: 245.67 });
  return v;
}

const ROWS: [id: string, json: string][] = [
  ['taxi', '[123,1234.6,789,1.235,101.3,-52.3,0.123,4108,56,0.457,9,0.654,0.789,-0.321,0.247]'],
  // a motorbike's steering is finer
  ['r1', '[123,1234.6,789,1.235,101.3,-52.3,0.12346,4108,56,0.457,9,0.654,0.789,-0.321,0.247]'],
  ['c172', '[123,1234.6,789,1.235,101.3,-52.3,0.123,4108,56,0.457,9,0.654,0.789,-0.321,0.247,321.1,-12.3,0.346,0.864,-0.568]'],
  ['firetruck', '[123,1234.6,789,1.235,101.3,-52.3,0.123,36876,56,0.457,9,0.654,0.789,-0.321,0.247,1.457,245.7]'],
];

/** A browser that knows one vehicle, and the mirror it is told by: only what reading a row touches. */
function browser(id: string, me: number, mine: boolean) {
  const v = make(id);
  const g = { vehicles: [], npcs: [], pickups: [], physics: {}, idsFrom: () => {}, rebuildGrids: () => {} } as unknown as Game;
  const slot = { id: me, driving: null, input: { touch: false }, player: { vehicle: mine ? v : null, walkPhase: 0, wantJump: false } } as unknown as Slot;
  const mirror = new Mirror(g, slot);
  g.vehicles.push(v);
  const inner = mirror as unknown as { vehicles: Map<number, Vehicle>; vehicleRow(row: VehicleRow, t: number): void };
  inner.vehicles.set(v.id, v);
  return { v, g, slot, mirror, hear: (json: string): void => inner.vehicleRow(JSON.parse(json) as VehicleRow, 1) };
}

const SPEED = 101.3 * Math.cos(1.235) - 52.3 * Math.sin(1.235);

describe('a vehicle\'s row', () => {
  it.each(ROWS)('%s is written to the byte', (id, json) => {
    expect(JSON.stringify(vehicleRow(busy(id)))).toBe(json);
  });

  it.each(ROWS)('%s is drawn as told when another drives it', (id, json) => {
    const { v, mirror, hear } = browser(id, 1, false);
    hear(json);
    mirror.place(0, 1 / 60);
    expect(v).toMatchObject({
      x: 1234.6, y: 789, angle: 1.235, vx: 101.3, vy: -52.3, steerAngle: id === 'r1' ? 0.12346 : 0.123,
      health: 56, skid: 0.457, driver: 'player', driverSlot: DRIVER, sirenOn: true, braking: true,
      // only which way it is driven: the exact controls and the spin are `Prediction`'s
      spin: 0, input: { throttle: 1, steer: 0, brake: 0, pitch: v.flight ? -0.568 : 0 },
    });
    expect(v.speed).toBeCloseTo(SPEED, 9);
    if (v.flight) expect(v.flight).toMatchObject({ z: 321.1, pz: 321.1, vz: -12.3, bank: 0.346, pbank: 0.346, lever: 0.864 });
    if (v.hose) expect(v.hose).toMatchObject({ on: true, yaw: 1.457, pyaw: 1.457, wantYaw: 1.457, reach: 245.7, wantReach: 245.7 });
  });

  it.each(ROWS)('%s goes on from its exact state when this player drives it', (id, json) => {
    const { v, g, slot, mirror, hear } = browser(id, DRIVER, true);
    const aimed = v.hose && { on: v.hose.on, wantYaw: v.hose.wantYaw, wantReach: v.hose.wantReach };
    const prediction = new Prediction(g, slot, mirror);
    hear(json);
    prediction.rewind({ ack: 0 } as Snapshot, 1 / 60, true);
    expect(prediction.group).toEqual([v]);
    expect(v).toMatchObject({
      x: 1234.6, y: 789, angle: 1.235, vx: 101.3, vy: -52.3, steerAngle: id === 'r1' ? 0.12346 : 0.123,
      health: 56, spin: 0.654, omega: 0.654, input: { throttle: 0.789, steer: -0.321, brake: 0.247, pitch: v.flight ? -0.568 : 0 },
      // how hard its tyres slide is worked out here
      skid: 0,
    });
    expect(v.speed).toBeCloseTo(SPEED, 9);
    if (v.flight) expect(v.flight).toMatchObject({ z: 321.1, pz: 321.1, vz: -12.3, bank: 0.346, pbank: 0.346, lever: 0.864 });
    // where the cannon is aimed, and whether it sprays, stays this browser's
    if (v.hose) expect(v.hose).toMatchObject({ ...aimed, yaw: 1.457, pyaw: 1.457, reach: 245.7 });
  });

  const FLAGS: [what: string, set: (v: Vehicle) => void, bits: number][] = [
    ['nothing', () => {}, 0],
    ['a wreck', (v) => (v.wreck = true), 1],
    ['on fire', (v) => (v.onFire = true), 2],
    ['the siren', (v) => (v.sirenOn = true), 4],
    ['braking', (v) => (v.braking = true), 8],
    ['the handbrake', (v) => (v.input.handbrake = true), 16],
    ['the horn', (v) => (v.hornTimer = 0.1), 32],
    ['parked', (v) => (v.parked = true), 64],
    ['a player\'s own', (v) => (v.playerOwned = true), 128],
    ['police', (v) => (v.brain = makeBrain('pursuit', 'police')), 256],
    ['a crew', (v) => (v.brain = makeBrain('pursuit', 'gang')), 512],
    ['driven by the game', (v) => (v.driver = 'ai'), 1024],
    ['persistent', (v) => (v.persistent = true), 2048],
    ['forward', (v) => (v.input.throttle = 0.06), 4096],
    ['backward', (v) => (v.input.throttle = -0.06), 8192],
    ['hardly any throttle', (v) => (v.input.throttle = 0.05), 0],
    ['fallen', (v) => (v.fallen = true), 16384],
    ['spraying', (v) => (v.hose!.on = true), 32768],
    ['a burning wreck', (v) => (v.wreck = !!(v.fire = 1)), 65537],
  ];
  it.each(FLAGS)('flags: %s', (_, set, bits) => {
    const v = make('firetruck');
    set(v);
    expect(vehicleFlags(v)).toBe(bits);
  });

  it('is still found where it was', () => {
    expect(snapshot.vehicleRow).toBe(vehicleRow);
    expect(snapshot.vehicleFlags).toBe(vehicleFlags);
  });
});

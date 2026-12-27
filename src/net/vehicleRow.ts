import type { Vehicle } from '../entities/Vehicle';
import { VF, VF_LEVEL_SHIFT } from './protocol';
import type { VehicleRow } from './protocol';
import { r1, r3, r5 } from './round';

/**
 * Where each field of a `VehicleRow` sits. Readers take fields from the row by these names
 * (`row[VR.angle]`), which makes no object for each car of each snapshot. The end of the row
 * is a plane's flight or a fire engine's hose: look at `v.flight` / `v.hose` before reading it.
 */
export const VR = {
  id: 0, x: 1, y: 2, angle: 3, vx: 4, vy: 5, steerAngle: 6, flags: 7, health: 8, skid: 9, driverSlot: 10,
  spin: 11, throttle: 12, steer: 13, brake: 14,
  // a plane's end (`Flight`, and its pitch control)
  flightZ: 15, flightVz: 16, bank: 17, lever: 18, pitch: 19,
  // a fire engine's end (`Hose`), in the same places
  hoseYaw: 15, hoseReach: 16,
} as const;

/** What is on or off about a vehicle, as the bits of `VF`. */
export function vehicleFlags(v: Vehicle): number {
  const f = v.brain?.faction;
  return (
    (v.wreck ? VF.wreck : 0) | (v.onFire ? VF.onFire : 0) | (v.sirenOn ? VF.siren : 0) | (v.braking ? VF.braking : 0) |
    (v.input.handbrake ? VF.handbrake : 0) | (v.hornTimer > 0 ? VF.horn : 0) | (v.parked ? VF.parked : 0) |
    (v.playerOwned ? VF.playerOwned : 0) | (f === 'police' ? VF.police : 0) | (f === 'gang' ? VF.crew : 0) |
    (v.driver === 'ai' ? VF.ai : 0) | (v.persistent ? VF.persistent : 0) | (v.input.throttle > 0.05 ? VF.throttle : 0) |
    (v.input.throttle < -0.05 ? VF.reverse : 0) | (v.fallen ? VF.fallen : 0) | (v.hose?.on ? VF.spray : 0) | (v.wreck && v.fire > 0 ? VF.burning : 0) |
    (v.level << VF_LEVEL_SHIFT)
  );
}

/** A vehicle as the line carries it, in the order of `VR`. */
export function vehicleRow(v: Vehicle): VehicleRow {
  const row: VehicleRow = [
    // a motorbike's front wheel turns a few thousandths of a radian at speed, and its lean is worked out from it
    v.id, r1(v.x), r1(v.y), r3(v.angle), r1(v.vx), r1(v.vy), v.def.bike ? r5(v.steerAngle) : r3(v.steerAngle), vehicleFlags(v), Math.round(v.health), r3(v.skid), v.driverSlot,
    r3(v.spin), r3(v.input.throttle), r3(v.input.steer), r3(v.input.brake),
  ];
  const f = v.flight;
  if (f) row.push(r1(f.z), r1(f.vz), r3(f.bank), r3(f.lever), r3(v.input.pitch));
  else if (v.hose) row.push(r3(v.hose.yaw), r1(v.hose.reach));
  return row;
}

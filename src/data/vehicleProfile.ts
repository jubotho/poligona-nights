import type { VehicleClass } from './quests';
import type { VehicleDef } from './vehicles';

/** What a vehicle is, for the counts: a car, a motorbike, a van or a lorry, a plane. */
export const VEHICLE_KINDS = ['car', 'bike', 'lorry', 'plane'] as const;
export type VehicleKind = (typeof VEHICLE_KINDS)[number];

/** What a model is, worked out from its definition. It is never saved or sent. */
export interface VehicleProfile {
  /** The physics it moves by: on its wheels, leaning (`entities/bikeRide.ts`) or flying (`entities/flight.ts`). */
  readonly movement: 'road' | 'bike' | 'flight';
  /** What a quest step calls it (`by`). */
  readonly questClass: VehicleClass;
  /** What the stats count it as (`drive.kind.<kind>`). */
  readonly statsKind: VehicleKind;
  /** What the end of its network row holds (`vehicleRow` in `net/vehicleRow.ts`). */
  readonly netTail: 'none' | 'flight' | 'hose';
}

/** The stats keep vans and lorries together. */
const STATS_KIND: Record<VehicleClass, VehicleKind> = { car: 'car', van: 'lorry', truck: 'lorry', bike: 'bike', plane: 'plane' };

/** Its class when the definition names none (`VehicleDef.category`). */
function classOf(d: VehicleDef): VehicleClass {
  if (d.plane) return 'plane';
  if (d.bike) return 'bike';
  const body = d.style.shape?.kind;
  return body === 'van' ? 'van' : body === 'truck' || body === 'trailer' || body === 'bus' ? 'truck' : 'car';
}

/** Kept by definition, not by id: a test may change a copy of a registered model. */
const profiles = new WeakMap<VehicleDef, VehicleProfile>();

/** The profile of a model, made once: asking again in a step leaves nothing behind. */
export function vehicleProfile(d: VehicleDef): VehicleProfile {
  let p = profiles.get(d);
  if (!p) {
    const questClass = d.category ?? classOf(d);
    p = {
      movement: d.plane ? 'flight' : d.bike ? 'bike' : 'road',
      questClass,
      statsKind: STATS_KIND[questClass],
      netTail: d.plane ? 'flight' : d.hose ? 'hose' : 'none',
    };
    profiles.set(d, Object.freeze(p));
  }
  return p;
}

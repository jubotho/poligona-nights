import { trimMaterial } from './carLook';
import { box } from './parts';
import type { FeatureCtx } from './vehicleModel';

/**
 * WORKING VEHICLE PARTS — a lorry's mirrors and sun visor, named in a vehicle's
 * `features` like any other part (VEHICLE_FEATURES_3D). Static, merged into the
 * vehicle's few draw calls.
 */

const DARK = '#17181b';

export const HEAVY_PARTS: Record<string, (c: FeatureCtx) => void> = {
  /** Tall mirrors on arms at the cab's front corners. */
  truckMirrors: (c) => {
    const m = trimMaterial(DARK);
    const x = c.cowlX - 0.18;
    const y = c.beltY + 0.42;
    for (const side of [-1, 1]) {
      box(c.group, m, 0.05, 0.05, 0.3, x, y + 0.2, side * (c.W / 2 + 0.1));
      box(c.group, m, 0.09, 0.55, 0.24, x, y, side * (c.W / 2 + 0.26));
    }
  },
  /** A sun visor over the windscreen. */
  sunVisor: (c) => {
    const x = c.roof1 - 0.05;
    const visor = box(c.group, trimMaterial(DARK), 0.4, 0.05, c.W * 0.92, x, c.topAt(x - 0.3) + 0.04, 0);
    visor.rotation.z = -0.12;
  },
};

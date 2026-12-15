import * as THREE from 'three';
import { trimMaterial } from './carLook';
import { box } from './parts';
import type { FeatureCtx } from './vehicleModel';

/**
 * SPORTS CAR PARTS — wings, spoilers, exhaust tips, diffusers, splitters, side intakes
 * and bonnet vents, named in a vehicle's `features` like any other part
 * (VEHICLE_FEATURES_3D). They sit on the real body: `topAt`, `noseX` and `tailX` say
 * where its surface is. Static parts, merged into the car's few draw calls.
 */

const CARBON = '#15161a';
const PIPE = '#b9bdc2';
const SOOT = '#0b0b0c';
/** An exhaust tip: a short tube along the car (x), radius 1 (scaled per car). */
const TIP = new THREE.CylinderGeometry(1, 1, 0.12, 14).rotateZ(Math.PI / 2);
const BORE = new THREE.CylinderGeometry(0.78, 0.78, 0.125, 14).rotateZ(Math.PI / 2);

/** The slope of the body's top at x, as an angle (for parts laid on the bonnet or the deck). */
function slope(c: FeatureCtx, x: number): number {
  return Math.atan2(c.topAt(x + 0.1) - c.topAt(x - 0.1), 0.2);
}

/** A rear wing `lift` metres above the deck on two struts, `chord` deep. */
function wing(c: FeatureCtx, lift: number, chord: number): void {
  const m = trimMaterial(CARBON);
  const x = c.tailX(c.rearY) + 0.12 + chord / 2;
  const base = c.topAt(x);
  const y = base + lift;
  const span = c.W * 0.86;
  const blade = box(c.group, m, chord, 0.035, span, x, y, 0);
  blade.rotation.z = 0.08;
  for (const side of [-1, 1]) {
    box(c.group, m, chord * 0.9, 0.12, 0.02, x, y + 0.02, side * (span / 2 + 0.01));
    box(c.group, m, 0.08, lift, 0.025, x + 0.02, base + lift / 2, side * c.W * 0.26);
  }
}

/** Exhaust tips across the back, `y` metres up, at each offset `zs` from the middle. */
function pipes(c: FeatureCtx, y: number, zs: number[], r = 0.045): void {
  const tip = trimMaterial(PIPE),
    bore = trimMaterial(SOOT);
  const x = c.tailX(y) - 0.02;
  for (const z of zs) {
    for (const [g, m] of [[TIP, tip], [BORE, bore]] as const) {
      const mesh = new THREE.Mesh(g, m);
      mesh.scale.set(1, r, r);
      mesh.position.set(x - (g === BORE ? 0.004 : 0), y, z);
      c.group.add(mesh);
    }
  }
}

export const SPORT_PARTS: Record<string, (c: FeatureCtx) => void> = {
  /** A tall rear wing on struts (track cars). */
  wing: (c) => wing(c, 0.26, 0.3),
  /** A low wing just above the boot lid. */
  lowWing: (c) => wing(c, 0.12, 0.22),
  /** A lip spoiler kicked up at the very end of the boot or the tailgate. */
  ducktail: (c) => {
    const x = c.tailX(c.rearY + 0.08) + 0.06;
    const lip = box(c.group, trimMaterial(CARBON), 0.14, 0.04, c.W * 0.78, x, c.topAt(x + 0.05) + 0.015, 0);
    lip.rotation.z = -0.35;
  },
  /** Two round tips, one at each corner of the bumper. */
  twinPipes: (c) => pipes(c, 0.3, [-1, 1].map((s) => s * (c.W / 2 - 0.32)), 0.055),
  /** Two tips at each corner. */
  quadPipes: (c) => pipes(c, 0.3, [-1, 1].flatMap((s) => [s * (c.W / 2 - 0.28), s * (c.W / 2 - 0.42)])),
  /** A pair of tips in the middle of the diffuser. */
  centrePipes: (c) => pipes(c, 0.3, [-0.09, 0.09], 0.05),
  /** A pair of tips high up between the tail lamps (mid-engined cars). */
  highPipes: (c) => pipes(c, c.rearY - 0.1, [-0.11, 0.11], 0.05),
  /** A dark diffuser under the rear bumper with upright fins. */
  diffuser: (c) => {
    const m = trimMaterial(CARBON);
    const x = c.tailX(0.26) + 0.08;
    box(c.group, m, 0.22, 0.1, c.W * 0.62, x, 0.23, 0);
    for (let k = -2; k <= 2; k++) box(c.group, m, 0.24, 0.13, 0.015, x - 0.01, 0.22, k * c.W * 0.11);
  },
  /** A dark splitter lip low across the nose. */
  splitter: (c) => {
    box(c.group, trimMaterial(CARBON), 0.16, 0.03, c.W * 0.86, c.noseX(0.24) - 0.04, 0.2, 0);
  },
  /** Air intakes in the flanks ahead of the rear wheels (mid-engined cars). */
  sideIntakes: (c) => {
    const m = trimMaterial(SOOT);
    const r = c.wheels[0]!.radius;
    const x = -c.axle + r + 0.42;
    for (const side of [-1, 1]) {
      const scoop = box(c.group, m, 0.62, 0.2, 0.02, x, 0.62, side * (c.W / 2 + 0.004));
      scoop.rotation.z = -0.18;
    }
  },
  /** Two dark vents in the bonnet. */
  hoodVents: (c) => {
    const m = trimMaterial(SOOT);
    const x = c.cowlX + 0.45;
    const a = slope(c, x);
    for (const side of [-1, 1]) {
      const vent = box(c.group, m, 0.34, 0.02, 0.2, x, c.topAt(x) + 0.006, side * 0.3);
      vent.rotation.z = a;
    }
  },
};

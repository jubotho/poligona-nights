import type { BodyShape, VehicleDef } from '../../data/vehicles';
import { HEAVY_KINDS, heavyProfile } from './heavyShape';

/** A point of a side silhouette: [fraction of the length from the rear bumper (0) to the front (1), metres above the road]. */
export type ProfilePoint = [number, number];

/** The side view of a body, worked out from its `BodyShape`. */
export interface SideProfile {
  /** Painted body up to the window line, closed outline with a flat bottom (wheel arches are cut from it). */
  body: ProfilePoint[];
  /** Windows: from the window line up to the roof, closed outline. */
  glass: ProfilePoint[];
  /** Roof panel on top of the glass, closed outline. */
  roof: ProfilePoint[];
  /** Glasshouse width as a fraction of the body width. */
  glassWidth: number;
  /** Thin parts on both flanks: pillars and window chrome on the glasshouse, door seams and handles on the body. */
  sides: { pts: ProfilePoint[]; color: string; on?: 'glass' | 'body' }[];
  /** Radius of the body's corners seen from above (m). */
  corner: number;
  lamps: { front: number; rear: number };
  /** Along the body (fractions): foot of the rear window, roof panel, foot of the windscreen. */
  marks: { glassRear: number; roofRear: number; roofFront: number; cowl: number };
  /** The front door's rear and front seams along the body (fractions); none on a body with no such door. */
  door?: [number, number];
  /** More slabs across the body: a truck's cargo box and chassis, a trailer's underframe (`width`: fraction of the body's). */
  parts?: { pts: ProfilePoint[]; color: string; width: number }[];
  /** Flat flanks, as on vans and trucks (cars' sides curve). */
  straight?: boolean;
  /**
   * Heights of the dark bumper band and the number plate at each end (cars: 0.36 and
   * by the lamps); an end that is null (a trailer's front, a
   * bus at its joint) has no lamps, plate or bumper.
   */
  ends?: { front: { bumper: number; plate: number } | null; rear: { bumper: number; plate: number } | null };
}

const cache = new WeakMap<VehicleDef, SideProfile | null>();

/** The side silhouette of a vehicle with a `style.shape`, or null for box-built ones. */
export function sideProfile(def: VehicleDef): SideProfile | null {
  let p = cache.get(def);
  if (p === undefined) {
    const s = def.style.shape;
    const args = [def.length, def.style.height ?? 1.45, def.style.wheelbase ?? def.length * 0.6] as const;
    p = !s ? null : HEAVY_KINDS.has(s.kind) ? heavyProfile(s, ...args, wheelRadius(def), def.style.axles) : build(s, ...args);
    cache.set(def, p);
  }
  return p;
}

/** Wheel radius (m): bigger under taller bodies. */
export function wheelRadius(def: VehicleDef): number {
  if (def.style.shape?.wheel) return def.style.shape.wheel;
  return 0.34 * Math.sqrt((def.style.height ?? 1.4) / 1.4);
}

function build(s: BodyShape, L: number, H: number, wb: number): SideProfile {
  const f = (x: number, y: number): ProfilePoint => [x / L, y];
  const { ground: g, nose: n, belt: b } = s;
  const cowl = L - s.bonnet;
  const aTop = cowl - s.windscreen;
  const rearBelt = b + s.beltRise;
  const glassFoot = s.deck > 0 ? s.deck : s.kind === 'estate' || s.kind === 'suv' ? 0.06 : 0.09;
  const roofRear = glassFoot + s.rearWindow;
  // the roof drops a little toward the back, more on saloons
  const drop = s.kind === 'coupe' ? 0.12 : s.kind === 'sedan' || s.kind === 'liftback' ? 0.09 : s.kind === 'hatch' ? 0.05 : 0.03;
  const top = H - 0.045;
  const rearTop = top - drop;
  const beltAt = (x: number): number => b + (s.beltRise * (cowl - x)) / (cowl - glassFoot);

  const tail =
    s.deck > 0
      ? [f(0.05, rearBelt - 0.03), f(0.0, rearBelt - 0.2)] // boot lid falling to the bumper
      : [f(0.035, rearBelt + 0.01), f(0.0, rearBelt - 0.22)];
  const body = [
    f(0.06, g),
    f(L - 0.08, g),
    f(L - 0.01, g + 0.12),
    f(L, (g + n) / 2),
    f(L - 0.015, n - 0.07),
    f(L - 0.09, n),
    f(L - 0.45 * s.bonnet, n + (b - n) * 0.72),
    f(cowl, b),
    f(glassFoot, rearBelt),
    ...tail,
    f(0.0, g + 0.18),
  ];
  const glass = [f(glassFoot, rearBelt), f(cowl, b), f(aTop, top - 0.02), f(roofRear, rearTop - 0.02)];
  const roof = [
    f(roofRear - 0.02, rearTop - 0.05),
    f(aTop + 0.02, top - 0.05),
    f(aTop + 0.1, top),
    f(roofRear + 0.08, rearTop),
  ];

  const sides: SideProfile['sides'] = [];
  const pillar = (x0: number, x1: number, xt0: number, xt1: number, color: string): void => {
    const yt = (x: number): number => rearTop - 0.03 + ((top - rearTop) * (x - roofRear)) / (aTop - roofRear);
    sides.push({ pts: [f(x0, beltAt(x0)), f(x1, beltAt(x1)), f(xt1, yt(xt1)), f(xt0, yt(xt0))], color });
  };
  // A-pillar along the windscreen edge
  pillar(cowl - 0.1, cowl, aTop - 0.03, aTop + 0.04, 'body');
  // B-pillar between the doors; a coupe's one long door ends further back
  const coupe = s.kind === 'coupe';
  const xB = aTop - (aTop - roofRear) * (coupe ? 0.68 : 0.44);
  pillar(xB - 0.04, xB + 0.04, xB - 0.05, xB + 0.03, s.pillars.b);
  // C-pillar at the back, slanting with the rear window
  const cw = s.pillars.cWidth;
  pillar(glassFoot, glassFoot + cw, roofRear, roofRear + Math.max(0.06, cw * 0.55), s.pillars.c);
  if (s.pillars.quarter) {
    const xq = glassFoot + cw + Math.min(0.22, (xB - glassFoot - cw) * 0.3);
    pillar(xq, xq + 0.05, xq + 0.01, xq + 0.06, s.pillars.quarter);
  }
  // door seams and handles: front door from the A-pillar to the B-pillar, rear door to above the rear arch
  const r = s.wheel ?? 0.34 * Math.sqrt(H / 1.4);
  const frontArchRear = (L + wb) / 2 - r - 0.05;
  const rearAxle = (L - wb) / 2;
  const seam = '#0b0c0e';
  const line = (x: number, y0: number, y1: number): void => {
    sides.push({ pts: [f(x - 0.007, y0), f(x + 0.007, y0), f(x + 0.007, y1), f(x - 0.007, y1)], color: seam, on: 'body' });
  };
  const xf = Math.min(cowl - 0.03, frontArchRear - 0.06);
  const xr = Math.max(glassFoot + cw * 0.6, rearAxle + 0.12);
  line(xf, g + 0.07, beltAt(xf) - 0.03);
  line(xB, g + 0.07, beltAt(xB) - 0.03);
  if (!coupe) line(xr, 2 * r + 0.1, beltAt(xr) - 0.03);
  const handle = s.chrome ? '#c9ccd0' : '#2c2e32';
  for (const x of coupe ? [xB + 0.08] : [xB + 0.08, xr + 0.08]) {
    const y = beltAt(x) - 0.11;
    sides.push({ pts: [f(x, y), f(x + 0.19, y), f(x + 0.19, y + 0.035), f(x, y + 0.035)], color: handle, on: 'body' });
  }
  if (s.chrome) {
    sides.push({ pts: [f(glassFoot + 0.02, rearBelt - 0.005), f(cowl - 0.08, b - 0.005), f(cowl - 0.08, b + 0.018), f(glassFoot + 0.02, rearBelt + 0.018)], color: '#c9ccd0' });
    const x0 = roofRear + 0.05,
      x1 = aTop + 0.03;
    sides.push({ pts: [f(x0, rearTop - 0.075), f(x1, top - 0.075), f(x1, top - 0.055), f(x0, rearTop - 0.055)], color: '#c9ccd0' });
  }
  return {
    body, glass, roof, sides, glassWidth: s.tumblehome, lamps: s.lamps, corner: s.corner ?? 0.38,
    marks: { glassRear: glassFoot / L, roofRear: roofRear / L, roofFront: aTop / L, cowl: cowl / L },
    door: [xB / L, xf / L],
  };
}

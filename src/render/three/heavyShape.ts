import type { BodyShape } from '../../data/vehicles';
import type { ProfilePoint, SideProfile } from './vehicleShape';

/**
 * Side views of the working vehicles, from their `BodyShape`: a van (a cab with
 * windows, then the cargo body up to the roof), a truck (a flat-fronted cab over the
 * engine, its cargo box behind on the chassis, or a bare chassis with a fifth wheel for
 * a tractor unit) and a trailer (a box on an underframe, its wheels at the back).
 * Same outlines as a car's (vehicleShape.ts): fractions of the length from the back,
 * metres above the road.
 */
export const HEAVY_KINDS = new Set<BodyShape['kind']>(['van', 'truck', 'trailer']);

const CHASSIS = '#1b1c1f';
const RAIL = '#9aa0a6';
const STRAP = '#2a2c30';

export function heavyProfile(s: BodyShape, L: number, H: number, wb: number, r: number, axles?: number[]): SideProfile {
  const f = (x: number, y: number): ProfilePoint => [x / L, y];
  const rect = (x0: number, y0: number, x1: number, y1: number): ProfilePoint[] => [f(x0, y0), f(x1, y0), f(x1, y1), f(x0, y1)];
  const top = H - 0.045;
  const sides: SideProfile['sides'] = [];
  const parts: NonNullable<SideProfile['parts']> = [];
  /** A thin upright or level strip on the flanks. */
  const strip = (x0: number, y0: number, x1: number, y1: number, color: string, on: 'glass' | 'body' = 'body'): void => {
    sides.push({ pts: rect(x0, y0, x1, y1), color, on });
  };
  const seam = (x: number, y0: number, y1: number): void => strip(x - 0.007, y0, x + 0.007, y1, '#0b0c0e');
  const handle = (x: number, y: number): void => strip(x, y, x + 0.19, y + 0.035, '#2c2e32');
  // the back axle (the rearmost one, or the middle of a group), metres from the back
  const back = axles ? Math.min(...axles) : -wb / 2;
  const rearAxle = L / 2 + back;
  /** A box's sides: rails along the top and the bottom, straps or ribs every metre or so. */
  const boxSides = (x0: number, x1: number, floor: number, roof: number): void => {
    strip(x0 + 0.02, floor, x1 - 0.02, floor + 0.1, RAIL);
    strip(x0 + 0.02, roof - 0.08, x1 - 0.02, roof, RAIL);
    const n = Math.max(2, Math.round((x1 - x0) / 1.1));
    for (let i = 1; i < n; i++) {
      const x = x0 + ((x1 - x0) * i) / n;
      strip(x - 0.02, floor + 0.1, x + 0.02, roof - 0.08, STRAP);
    }
  };
  /** The dark underrun bar across the back. */
  const underrun = (): void => {
    parts.push({ pts: rect(0.02, 0.45, 0.16, 0.62), color: CHASSIS, width: 0.9 });
  };

  if (s.kind === 'trailer') {
    const c = s.cargo ?? { floor: 1.2, top };
    boxSides(0, L, c.floor, c.top);
    parts.push({ pts: rect(0.3, c.floor - 0.24, L - 0.25, c.floor), color: CHASSIS, width: 0.82 });
    // landing legs behind the kingpin
    parts.push({ pts: rect(L - 2.7, 0.12, L - 2.55, c.floor - 0.2), color: CHASSIS, width: 0.8 });
    underrun();
    return {
      body: rect(0, c.floor, L, c.top),
      glass: [],
      roof: [],
      glassWidth: 1,
      sides,
      parts,
      corner: s.corner ?? 0.1,
      lamps: s.lamps,
      marks: { glassRear: 0, roofRear: 0, roofFront: 0, cowl: 1 },
      straight: true,
      ends: { front: null, rear: { bumper: 0.535, plate: c.floor + 0.3 } },
    };
  }

  const { ground: g, belt: b } = s;
  if (s.kind === 'van') {
    const n = s.nose;
    const cowl = L - s.bonnet;
    const aTop = cowl - s.windscreen;
    const xw = Math.max(0.25, aTop - (s.cab?.windows ?? 1));
    const body = [
      f(0.06, g),
      f(L - 0.1, g),
      f(L - 0.01, g + 0.12),
      f(L, (g + n) / 2),
      f(L - 0.02, n - 0.06),
      f(L - 0.1, n),
      f(L - 0.45 * s.bonnet, n + (b - n) * 0.72),
      f(cowl, b),
      f(xw, b),
      f(xw, top - 0.04),
      f(0.1, top - 0.04),
      f(0.0, top - 0.2),
      f(0.0, g + 0.16),
    ];
    // a high roof stands over the windscreen: the glass stops at `cab.height`, painted metal above it
    const gt = Math.min(top - 0.02, s.cab?.glass ?? top);
    const glass = [f(xw, b), f(cowl, b), f(aTop, gt), f(xw, gt)];
    let roof: ProfilePoint[];
    if (gt < top - 0.1) {
      parts.push({ pts: [f(xw, gt - 0.03), f(aTop + 0.03, gt - 0.03), f(aTop - 0.3, top - 0.04), f(xw, top - 0.04)], color: 'body', width: 0.97 });
      roof = [];
    } else roof = [f(xw + 0.02, top - 0.05), f(aTop + 0.02, top - 0.05), f(aTop + 0.12, top), f(xw, top)];
    // A-pillar, then a pillar about every metre along a glazed minibus
    sides.push({ pts: [f(cowl - 0.1, b), f(cowl, b), f(aTop + 0.04, gt - 0.01), f(aTop - 0.03, gt - 0.01)], color: 'body' });
    const xB = aTop - 0.95;
    for (let x = xB; x > xw + 0.4; x -= 1.05) strip(x - 0.045, b, x + 0.045, gt - 0.01, s.pillars.b, 'glass');
    // doors: the cab's, then a sliding door behind it
    const frontArchRear = (L + wb) / 2 - r - 0.05;
    const xf = Math.min(cowl - 0.03, frontArchRear - 0.06);
    seam(xf, g + 0.07, b - 0.03);
    seam(xB, g + 0.07, top - 0.2);
    const slide = xB - 1.3;
    if (slide > rearAxle + r + 0.1) seam(slide, g + 0.07, top - 0.2);
    handle(xB + 0.08, b - 0.12);
    handle(xB - 0.3, b - 0.12);
    return {
      body, glass, roof, glassWidth: s.tumblehome, sides, parts, corner: s.corner ?? 0.22, lamps: s.lamps,
      marks: { glassRear: xw / L, roofRear: (xw + 0.02) / L, roofFront: aTop / L, cowl: cowl / L },
      straight: true,
      ends: { front: { bumper: g + 0.04, plate: g + 0.14 }, rear: { bumper: g + 0.04, plate: Math.max(g + 0.3, s.lamps.rear - 0.3) } },
    };
  }

  // a truck: the cab over the engine, at the front
  const cab = s.cab ?? { windows: 1.2 };
  const cl = cab.length ?? 2.2;
  const hc = (cab.height ?? H) - 0.045;
  const xc = L - cl;
  const xw = L - cab.windows;
  const ws = s.windscreen;
  // the windscreen is about a metre tall; on a high cab painted metal goes on above it
  const gt = Math.min(hc - 0.14, cab.glass ?? b + 1.15);
  const wsAt = ws * ((gt - b) / Math.max(0.01, hc - 0.14 - b));
  const body = [f(xc, g), f(L - 0.06, g), f(L, g + 0.1), f(L, b - 0.06), f(L - 0.03, b), f(xw, b), f(xw, gt)];
  if (gt < hc - 0.2) body.push(f(L - 0.03 - wsAt, gt), f(L - 0.03 - ws, hc - 0.1));
  else body.push(f(xw, hc - 0.1));
  body.push(f(xc, hc - 0.1));
  const glass = [f(xw, b), f(L - 0.03, b), f(L - 0.03 - wsAt, gt), f(xw, gt)];
  const roof = [f(xc + 0.02, hc - 0.12), f(L - 0.06 - ws, hc - 0.12), f(L - 0.12 - ws, hc), f(xc + 0.05, hc)];
  seam(xw - 0.02, g + 0.25, b + 0.1);
  seam(L - 0.12, g + 0.25, b - 0.05);
  handle(xw + 0.08, b - 0.16);
  // the chassis rails from the cab to the back, under the cargo box if there is one
  const c = s.cargo;
  const frame = c ? c.floor : 2 * r + 0.1;
  parts.push({ pts: rect(0.1, frame - 0.3, xc + 0.15, frame), color: CHASSIS, width: 0.7 });
  if (c) {
    const front = xc - 0.12;
    parts.push({ pts: rect(0, c.floor, front, c.top), color: c.color ?? 'body', width: 1 });
    boxSides(0, front, c.floor, c.top);
    underrun();
  } else {
    // a tractor unit: the fifth wheel over the back axle, mudguards over the wheels
    parts.push({ pts: rect(rearAxle - 0.55, frame, rearAxle + 0.55, frame + 0.12), color: CHASSIS, width: 0.8 });
    parts.push({ pts: rect(rearAxle - r - 0.12, 2 * r + 0.04, rearAxle + r + 0.12, 2 * r + 0.12), color: CHASSIS, width: 1 });
    underrun();
  }
  return {
    body, glass, roof, glassWidth: s.tumblehome, sides, parts, corner: s.corner ?? 0.14, lamps: s.lamps,
    marks: { glassRear: xw / L, roofRear: xc / L, roofFront: (L - ws) / L, cowl: 1 },
    straight: true,
    ends: { front: { bumper: g + 0.08, plate: g + 0.3 }, rear: { bumper: 0.535, plate: c ? c.floor + 0.3 : frame - 0.15 } },
  };
}

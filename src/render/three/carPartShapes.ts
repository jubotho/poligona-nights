import type { Plane, Region } from './cut';
import type { FeatureCtx } from './vehicleModel';

type V3 = readonly [number, number, number];

/** A box of what shows where a part is gone (model metres: centre, size, colour). */
export interface DecorBox {
  at: V3;
  size: V3;
  color: string;
}

/** A part of a car's body as the view needs it (model metres: x forward, y up, z to the right). */
export interface PartShape {
  /** The piece of the body that is the part; null: the meshes built for it (`userData.part`). */
  region: Region | null;
  /** Hanging loose: turned by `angle` (radians) about `axis` through `pivot`. */
  loose: { pivot: V3; axis: V3; angle: number };
  /** Which way it is thrown off the car. */
  out: V3;
  /** What is seen behind it once it hangs or is gone. */
  decor: DecorBox[];
}

/** The inner side is above the line through two points of the side view (x, y). */
function above(x0: number, y0: number, x1: number, y1: number): Plane {
  const l = Math.hypot(x1 - x0, y1 - y0) || 1;
  let nx = -(y1 - y0) / l,
    ny = (x1 - x0) / l;
  if (ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  return [nx, ny, 0, nx * x0 + ny * y0];
}

/** The inner side is toward the car's middle from the line through two points of the plan (x, z) on the `side` flank. */
function inboard(x0: number, z0: number, x1: number, z1: number, side: number): Plane {
  const l = Math.hypot(x1 - x0, z1 - z0) || 1;
  let nx = (z1 - z0) / l,
    nz = -(x1 - x0) / l;
  if (nz * side > 0) {
    nx = -nx;
    nz = -nz;
  }
  return [nx, 0, nz, nx * x0 + nz * z0];
}

/** The furthest the body reaches forward (`end` 1) or back (-1) between two heights. */
function reach(c: FeatureCtx, end: number, y0: number, y1: number): number {
  let best = -Infinity;
  for (let i = 0; i <= 6; i++) {
    const y = y0 + ((y1 - y0) * i) / 6;
    best = Math.max(best, end > 0 ? c.noseX(y) : -c.tailX(y));
  }
  return best * end;
}

function bumper(c: FeatureCtx, end: number, flip: number): PartShape | null {
  const lamp = end > 0 ? c.frontY - c.lampH.front / 2 : c.rearY - c.lampH.rear / 2;
  const top = Math.min(lamp - 0.035, c.floor + 0.38);
  if (top - c.floor < 0.15 || !c.wheels.length) return null;
  const tip = reach(c, end, c.floor + 0.02, top);
  const axle = Math.max(...c.wheels.map((w) => w.pivot.position.x * end));
  const depth = Math.min(0.3, tip * end - axle - c.wheels[0]!.radius - 0.13);
  if (depth < 0.12) return null;
  // the cut, a little way in from the tip
  const x = tip - end * depth;
  const decor: DecorBox[] = [{ at: [x + end * 0.09, c.floor + 0.2, 0], size: [0.07, 0.1, c.W - 0.4], color: '#71767c' }];
  if (end > 0) decor.push({ at: [x + 0.03, (c.floor + top) / 2 + 0.04, 0], size: [0.03, top - c.floor - 0.14, c.W * 0.5], color: '#343a40' });
  else decor.push({ at: [x - 0.1, c.floor + 0.1, -flip * c.W * 0.24], size: [0.34, 0.13, 0.22], color: '#4a4e53' });
  return {
    region: [
      [end, 0, 0, end * x],
      [0, -1, 0, -top],
    ],
    // hung by one end: the other drops and swings out
    loose: { pivot: [x, top, flip * c.W * 0.4], axis: [0.83, 0.55 * end, 0], angle: -flip * 0.11 },
    out: [end, 0.2, 0],
    decor,
  };
}

/** A lid on top of the body between two stations, hinged at `hinge` (the bonnet, the boot lid). */
function lid(c: FeatureCtx, hinge: number, lip: number, flip: number, decor: (yt: number) => DecorBox[]): PartShape | null {
  if (Math.abs(lip - hinge) < 0.35) return null;
  const yh = c.topAt(hinge) - 0.07,
    yl = c.topAt(lip) - 0.07;
  const zh = c.W / 2 - 0.19,
    zl = c.W / 2 - 0.27;
  const fwd = Math.sign(lip - hinge);
  return {
    region: [
      [fwd, 0, 0, fwd * hinge],
      [-fwd, 0, 0, -fwd * lip],
      above(hinge, yh, lip, yl),
      inboard(hinge, zh, lip, zl, 1),
      inboard(hinge, -zh, lip, -zl, -1),
    ],
    // popped: up at the lip, on its hinges
    loose: { pivot: [hinge, c.topAt(hinge), 0], axis: [0, 0, 1], angle: fwd * 0.15 },
    out: [-0.5, 1.5, 0.3 * flip],
    decor: decor(Math.min(yh, yl) - 0.08),
  };
}

function door(c: FeatureCtx, side: number): PartShape | null {
  if (!c.doors) return null;
  const [back, front] = c.doors;
  if (front - back < 0.5) return null;
  const z = side * (c.W / 2 - 0.48),
    mid = (back + front) / 2;
  const seat = '#3d3a36';
  return {
    region: [
      [1, 0, 0, back + 0.008],
      [-1, 0, 0, -(front + 0.008)],
      [0, 1, 0, c.floor + 0.07],
      [0, -1, 0, -(c.beltY + 0.2)],
      [0, 0, side, c.W / 2 - 0.16],
    ],
    // ajar on its front hinges
    loose: { pivot: [front, c.beltY * 0.6, side * (c.W / 2)], axis: [0, 1, 0], angle: side * 0.24 },
    out: [0, 0.25, side],
    decor: [
      { at: [mid - 0.08, c.floor + 0.3, z], size: [0.5, 0.14, 0.46], color: seat },
      { at: [mid - 0.36, (c.floor + 0.3 + c.beltY - 0.04) / 2, z], size: [0.12, c.beltY - 0.04 - c.floor - 0.3, 0.46], color: seat },
    ],
  };
}

/**
 * CAR PART SHAPES: where each part of `CAR_PARTS` is on a body, how it hangs when loose,
 * which way it flies and what is seen behind it; null where this body has no such part.
 * `flip` (1 or -1) is the car's own: which end of a bumper lets go first.
 */
export const PART_SHAPES: Record<string, (c: FeatureCtx, flip: number) => PartShape | null> = {
  frontBumper: (c, flip) => bumper(c, 1, flip),
  rearBumper: (c, flip) => bumper(c, -1, flip),
  bonnet: (c, flip) => {
    const hinge = c.cowlX + 0.03,
      lip = c.noseX(c.frontY) - 0.19;
    return lid(c, hinge, lip, flip, (yt) => {
      const yb = c.floor + 0.12,
        len = lip - hinge;
      if (yt - yb < 0.12) return [];
      return [
        { at: [hinge + len * 0.52, (yb + yt) / 2, 0], size: [len * 0.55, yt - yb, c.W * 0.42], color: '#2a2d31' },
        { at: [hinge + len * 0.52, yt + 0.02, 0], size: [len * 0.4, 0.04, c.W * 0.3], color: '#4b5056' },
        { at: [hinge + 0.16, yt - 0.05, flip * c.W * 0.3], size: [0.2, 0.16, 0.16], color: '#1d2f52' },
      ];
    });
  },
  bootLid: (c, flip) => {
    const hinge = c.deckX - 0.03,
      lip = c.tailX(c.rearY) + 0.19;
    return lid(c, hinge, lip, flip, (yt) => {
      const yb = c.floor + 0.1;
      if (yt - yb < 0.3) return [];
      return [{ at: [(hinge + lip) / 2, yb + 0.14, -flip * c.W * 0.12], size: [0.34, 0.24, 0.5], color: '#5a4632' }];
    });
  },
  doorLeft: (c) => door(c, -1),
  doorRight: (c) => door(c, 1),
  mirrorLeft: (c) => mirror(c, -1),
  mirrorRight: (c) => mirror(c, 1),
  wing: (c, flip) => {
    const x = c.tailX(c.rearY) + 0.28;
    // one strut lets go: the blade tips over on the other
    return { region: null, loose: { pivot: [x, c.topAt(x), flip * c.W * 0.26], axis: [1, 0, 0], angle: -flip * 0.1 }, out: [-0.7, 1.2, 0], decor: [] };
  },
};

/** A door mirror: folded back flat when loose. */
function mirror(c: FeatureCtx, side: number): PartShape {
  return { region: null, loose: { pivot: [c.cowlX - 0.17, c.beltY + 0.05, side * (c.W / 2)], axis: [0.25, 1, 0], angle: -side * 1.1 }, out: [0, 0.3, side], decor: [] };
}

/** True when the point lies in the region. */
export function inRegion(r: Region, x: number, y: number, z: number): boolean {
  for (const p of r) if (p[0] * x + p[1] * y + p[2] * z < p[3]) return false;
  return true;
}

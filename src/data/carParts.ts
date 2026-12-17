import type { BodyShape } from './vehicles';

/** A side of a car's outline, seen from above. */
export type CarSide = 'front' | 'rear' | 'left' | 'right';

/**
 * A part of a car's body that a crash can knock loose and then off. Its place in
 * `CAR_PARTS.parts` is its place in `Vehicle.parts`, so the order is never changed: a new
 * part goes at the end (at most 15).
 */
export interface CarPartDef {
  /** Also the name of its shape in the view (`PART_SHAPES`, `render/three/carPartShapes.ts`). */
  id: string;
  /**
   * Where on the outline a knock must land: the side, and the stretch along it (fractions
   * of that side from its middle, -0.5..0.5: along a flank toward the nose, across an end
   * toward the right).
   */
  zone: { side: CarSide; from: number; to: number };
  /** A knock slower than this (m/s along the push) does nothing to it. */
  min: number;
  /** Every this many m/s above `min` take it one stage on: whole, loose, gone. */
  span: number;
  /** Loose, it works itself off while the car goes faster than this (m/s). */
  flies?: number;
  /** Only on a vehicle with one of these `features`. */
  needs?: string[];
  /** Only on these kinds of body (`style.shape.kind`); `box`: a body built of boxes. */
  kinds?: (BodyShape['kind'] | 'box')[];
}

const CARS: CarPartDef['kinds'] = ['hatch', 'estate', 'liftback', 'sedan', 'suv', 'coupe', 'box'];

/**
 * CAR PARTS: what a crash knocks off a car. Looks only, as dents are: a car with no
 * bumper drives as before. The game decides where a crash's damage is worked out
 * (`systems/CarParts.ts`), the shared world tells it with the dents (`net/dentRow.ts`),
 * the view cuts the part out of the body, hangs it while it is loose and drops it on the
 * road when it goes (`render/three/DentedBody.ts`, `Debris3D.ts`). A repair puts them back.
 */
export const CAR_PARTS = {
  parts: [
    { id: 'frontBumper', zone: { side: 'front', from: -0.5, to: 0.5 }, min: 5, span: 6, flies: 30, kinds: [...CARS, 'van'] },
    { id: 'rearBumper', zone: { side: 'rear', from: -0.5, to: 0.5 }, min: 5, span: 6, flies: 30, kinds: [...CARS, 'van'] },
    { id: 'bonnet', zone: { side: 'front', from: -0.4, to: 0.4 }, min: 9, span: 7, flies: 19, kinds: CARS },
    { id: 'bootLid', zone: { side: 'rear', from: -0.4, to: 0.4 }, min: 9, span: 7, flies: 24, kinds: ['sedan', 'liftback', 'coupe', 'box'] },
    { id: 'doorLeft', zone: { side: 'left', from: -0.12, to: 0.22 }, min: 7, span: 6, flies: 26, kinds: CARS },
    { id: 'doorRight', zone: { side: 'right', from: -0.12, to: 0.22 }, min: 7, span: 6, flies: 26, kinds: CARS },
    { id: 'mirrorLeft', zone: { side: 'left', from: 0.02, to: 0.4 }, min: 2.5, span: 3, needs: ['mirrors'] },
    { id: 'mirrorRight', zone: { side: 'right', from: 0.02, to: 0.4 }, min: 2.5, span: 3, needs: ['mirrors'] },
    { id: 'wing', zone: { side: 'rear', from: -0.5, to: 0.5 }, min: 6, span: 5, flies: 34, needs: ['wing', 'lowWing', 'spoiler', 'ducktail'] },
  ] as CarPartDef[],
  /** A knock this near an edge of the outline (m) counts as on that side: a corner is on two. */
  edge: 0.12,
  /** One knock takes a part no more than this many stages on (2: straight off). */
  maxHit: 2,
  /** A loose part going faster than its `flies` is off after this long (s). */
  flyAfter: 3.5,
  /** The fallen parts on the road, in the view alone. */
  debris: {
    /** How long one lies there (s), and how long it takes to sink away after. */
    lasts: 40,
    fade: 1.5,
    /** How many lie about at once (the oldest goes first). */
    most: { computer: 18, phone: 8 },
    /** Thrown off the car: outward and up (m/s), and how fast it tumbles (rad/s). */
    throw: { out: 2.4, up: 2.6, spin: 7 },
    gravity: 9.8,
    /** What it keeps of its speed at each bounce: up, along the road, turning. */
    bounce: { up: 0.32, along: 0.62, spin: 0.5 },
    /** Slower than this (m/s) on the ground, it lies down flat and stays. */
    rest: 0.7,
    /** A car driving over one kicks it along, from this speed (m/s). */
    kick: 3,
  },
};

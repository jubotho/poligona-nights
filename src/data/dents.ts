import type { BodyShape } from './vehicles';

/** How a kind of body takes a dent: how much it gives (1: a car's door) and how high it is hit (m above the road). */
export interface DentKind {
  give: number;
  height: number;
}

/**
 * DENTS: a hit car shows where it was hit. Looks only: a dent changes nothing in how a
 * car drives or how much damage it takes. The game makes them where a crash's damage is
 * worked out (`systems/Dents.ts`, from `PhysicsSystem` and a blast in `CarDamage`), the
 * shared world tells them to the browsers (`net/dentRow.ts`), the view presses them into
 * the body (`render/three/dentShape.ts`, `DentedBody.ts`). Repairs take them out.
 */
export const DENTS = {
  /** An impact slower than this (m/s, along the push) leaves nothing. */
  threshold: 5,
  /** Metres of depth for every m/s above the threshold. */
  scale: 0.016,
  /** The deepest one hit makes, and the deepest a dent grows as more hits deepen it (m). */
  maxHit: 0.2,
  maxDepth: 0.26,
  /** Shallower than this (m) is not worth a dent. */
  minDepth: 0.008,
  /** A car hit by a blast is dented as by an impact this fast (m/s) where the blast is strongest. */
  blast: 17,
  /** How many dents a car keeps: the newest and the deepest. */
  perCar: 5,
  /** A hit nearer a dent's centre than this share of its radius deepens it instead of making another. */
  merge: 0.8,
  /** What share of the shallower of the two the deepened dent gains. */
  deepen: 0.6,
  /** The bowl's radius (m): `base` + `perDepth` × its depth. */
  radius: { base: 0.3, perDepth: 2.5 },
  /** How deep the bowl reaches into the body along the push, against how far across it (1: a round bowl). */
  reach: 0.8,
  /** Unevenness of the metal: ± this share of the depth, in cells of this size (m). */
  noise: { amount: 0.2, cell: 0.22 },
  /** The metal buckles outward in a ring just outside the bowl: its height (share of the depth) and width (share of the radius). */
  buckle: { height: 0.14, width: 0.4 },
  /** No point of the body moves further than this, all dents together (m). */
  maxMove: 0.3,
  /** Above the window line the body gives less, down to this share at the roof. */
  roof: 0.3,
  /** Kept clear round each wheel (m). */
  wheelGap: 0.03,
  /**
   * Round a dent the body is made finer: no edge longer than this share of the dent's
   * radius (within `edge`, m) in the bowl, coarser out over the buckled ring.
   */
  grain: 0.33,
  edge: { min: 0.08, max: 0.26 },
  /**
   * Kinds of body (`style.shape.kind`) and how they dent; `default`: every kind not
   * listed and a body built of boxes.
   */
  kinds: {
    default: { give: 1, height: 0.55 },
    suv: { give: 1, height: 0.62 },
    van: { give: 0.85, height: 0.62 },
    truck: { give: 0.55, height: 0.85 },
    trailer: { give: 0.45, height: 1.5 },
  } as Partial<Record<BodyShape['kind'], DentKind>> & { default: DentKind },
};

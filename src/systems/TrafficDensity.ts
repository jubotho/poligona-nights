import { NearPicker } from '../core/NearPicker';
import type { Vec2 } from '../core/math';
import type { NavEdge } from '../world/NavGraph';

/** The stretch of an edge inside the circle: where it starts / ends (0..1) and how many cars it should carry. */
export interface EdgeShare {
  edge: NavEdge;
  t0: number;
  t1: number;
  cars: number;
}

/** Where along the segment a→b (0..1) it is inside the circle of radius r round c; null when it misses. */
export function insideCircle(a: Vec2, b: Vec2, c: Vec2, r: number): [number, number] | null {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const fx = a.x - c.x,
    fy = a.y - c.y;
  const A = dx * dx + dy * dy;
  if (A === 0) return null;
  const B = 2 * (fx * dx + fy * dy);
  const C = fx * fx + fy * fy - r * r;
  const disc = B * B - 4 * A * C;
  if (disc <= 0) return null;
  const s = Math.sqrt(disc);
  const t0 = Math.max(0, (-B - s) / (2 * A)),
    t1 = Math.min(1, (-B + s) / (2 * A));
  return t1 > t0 ? [t0, t1] : null;
}

/**
 * A set of lanes, findable by place: built once for the whole map and shared by every
 * player's measure of it (on a city, one each would cost the whole map again a player).
 */
export class LaneIndex {
  readonly picker: NearPicker<NavEdge>;
  /** Half the longest edge: a midpoint this far outside a circle can still cross it. */
  readonly reachOut: number;

  constructor(edges: NavEdge[], cell: number) {
    this.picker = new NearPicker(edges, (e) => ({ x: (e.from.x + e.to.x) / 2, y: (e.from.y + e.to.y) / 2 }), cell);
    this.reachOut = edges.reduce((m, e) => Math.max(m, e.length / 2), 0);
  }
}

/**
 * How many moving cars the lanes round a point should carry: each edge's lanes, inside
 * the circle, times the cars per km of lane its road class gets (`perKm` in world px).
 * Measures a fixed set of lanes (a `LaneIndex`, shared); `around` measures one circle and
 * keeps the result, so spawning can pick a lane in proportion to the cars it is short of.
 */
export class TrafficDensity {
  private readonly near: NavEdge[] = [];
  readonly shares: EdgeShare[] = [];
  /** Cars the circle should carry (fractional). */
  target = 0;

  constructor(
    private readonly lanes: LaneIndex,
    /** Cars per world px of lane for an edge; 0 keeps cars off it. */
    private readonly perPx: (e: NavEdge) => number,
  ) {}

  get empty(): boolean {
    return this.lanes.picker.empty;
  }

  /** Measure the circle of radius r round c, times `scale` (the hour of the day). */
  around(c: Vec2, r: number, scale: number): void {
    this.shares.length = 0;
    this.target = 0;
    this.near.length = 0;
    for (const e of this.lanes.picker.within(c.x, c.y, r + this.lanes.reachOut, this.near)) {
      const k = this.perPx(e) * scale;
      if (k <= 0) continue;
      const span = insideCircle(e.from, e.to, c, r);
      if (!span) continue;
      const cars = (span[1] - span[0]) * e.length * e.lanes * k;
      this.shares.push({ edge: e, t0: span[0], t1: span[1], cars });
      this.target += cars;
    }
  }

  /** A lane stretch picked in proportion to the cars it should carry; null when there is none. */
  pick(r: () => number): EdgeShare | null {
    let i = r() * this.target;
    for (const s of this.shares) {
      if (i < s.cars) return s;
      i -= s.cars;
    }
    return this.shares[this.shares.length - 1] ?? null;
  }
}

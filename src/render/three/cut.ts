import type { Soup } from './refine';

/** A plane [ax, ay, az, d]: a point p is on its inner side where a·p ≥ d. */
export type Plane = readonly [number, number, number, number];

/** A convex piece of space: the points on the inner side of every plane. */
export type Region = readonly Plane[];

/** A point counts as on a plane within this (m): no slivers are cut off a corner that lies on it. */
const ON = 1e-6;
/** A triangle smaller than this (m², doubled) is dropped. */
const TINY = 1e-9;

/**
 * Cuts a triangle soup by convex regions: what lies inside region k comes back as
 * `inside[k]`, the rest as `rest`. A triangle a region's faces cross is cut along them
 * (every attribute carried over, normals kept unit), so the cut edge is clean however big
 * the triangles are. A region's planes are taken in order, and a triangle one of them
 * crosses is cut there whether or not it reaches the region; an edge is cut at the same
 * point whichever triangle it belongs to, so the soup stays one skin.
 * `whole(t)`: where triangle `t` goes without being cut (a region's number, -1: the
 * rest), or undefined to cut it as any other.
 *
 * A crash cuts a body in the frame it happens in, so the triangles no plane crosses (nearly
 * all of a body) are only listed by number and copied once at the end, attribute by
 * attribute; only the corners a cut makes are worked out one number at a time.
 */
export function cutSoup(soup: Soup, regions: readonly Region[], whole?: (tri: number) => number | undefined): { rest: Soup; inside: Soup[] } {
  const names = [...soup.keys()];
  const sizes = names.map((n) => soup.get(n)!.size);
  const arrays = names.map((n) => soup.get(n)!.array);
  const offs: number[] = [];
  let stride = 0;
  for (const s of sizes) {
    offs.push(stride);
    stride += s;
  }
  const pAt = offs[names.indexOf('position')]!;
  const nAt = names.includes('normal') ? offs[names.indexOf('normal')]! : -1;
  const pos = soup.get('position')!.array;
  const tris = pos.length / 9;
  // Heap 0 is the rest, heap k + 1 what region k holds. A heap is its triangles in the soup's order: one that goes
  // whole by its number in the soup, one a cut made by its place among the heap's cut ones (-1 - place), three rows
  // of `cuts` (every attribute of a corner side by side).
  const order: number[][] = [[], ...regions.map(() => [])];
  const cuts: number[][] = order.map(() => []);

  /** Corner `c` of the soup as one row of all its numbers. */
  const corner = (c: number): number[] => {
    const v = new Array<number>(stride);
    for (let k = 0; k < names.length; k++) for (let j = 0; j < sizes[k]!; j++) v[offs[k]! + j] = arrays[k]![c * sizes[k]! + j]!;
    return v;
  };
  const emit = (heap: number, poly: number[][]): void => {
    const rows = cuts[heap]!,
      list = order[heap]!;
    const a = poly[0]!;
    for (let i = 1; i + 1 < poly.length; i++) {
      const b = poly[i]!,
        c = poly[i + 1]!;
      const ux = b[pAt]! - a[pAt]!,
        uy = b[pAt + 1]! - a[pAt + 1]!,
        uz = b[pAt + 2]! - a[pAt + 2]!;
      const vx = c[pAt]! - a[pAt]!,
        vy = c[pAt + 1]! - a[pAt + 1]!,
        vz = c[pAt + 2]! - a[pAt + 2]!;
      if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < TINY) continue;
      list.push(-1 - rows.length / (stride * 3));
      for (let j = 0; j < stride; j++) rows.push(a[j]!);
      for (let j = 0; j < stride; j++) rows.push(b[j]!);
      for (let j = 0; j < stride; j++) rows.push(c[j]!);
    }
  };
  const side = (v: number[], p: Plane): number => p[0] * v[pAt]! + p[1] * v[pAt + 1]! + p[2] * v[pAt + 2]! - p[3];
  /** Where the edge a–b crosses the plane: worked out from the lower end, so both triangles of the edge agree. */
  const cross = (a: number[], b: number[], p: Plane): number[] => {
    const swap = a[pAt]! > b[pAt]! || (a[pAt] === b[pAt] && (a[pAt + 1]! > b[pAt + 1]! || (a[pAt + 1] === b[pAt + 1] && a[pAt + 2]! > b[pAt + 2]!)));
    const lo = swap ? b : a,
      hi = swap ? a : b;
    const dl = side(lo, p),
      dh = side(hi, p);
    const t = dl / (dl - dh);
    const v = new Array<number>(stride);
    for (let j = 0; j < stride; j++) v[j] = lo[j]! + (hi[j]! - lo[j]!) * t;
    if (nAt >= 0) {
      const l = Math.hypot(v[nAt]!, v[nAt + 1]!, v[nAt + 2]!) || 1;
      v[nAt]! /= l;
      v[nAt + 1]! /= l;
      v[nAt + 2]! /= l;
    }
    return v;
  };
  /** The parts of a convex polygon on the inner and the outer side of a plane, left in `cut` (null: nothing there). */
  const cut: { inn: number[][] | null; out: number[][] | null } = { inn: null, out: null };
  const d: number[] = [];
  const split = (poly: number[][], p: Plane): void => {
    const n = poly.length;
    let allIn = true,
      allOut = true;
    for (let i = 0; i < n; i++) {
      const x = side(poly[i]!, p);
      d[i] = x;
      if (!(x >= -ON)) allIn = false;
      if (!(x <= ON)) allOut = false;
    }
    if (allIn || allOut) {
      cut.inn = allIn ? poly : null;
      cut.out = allIn ? null : poly;
      return;
    }
    const inn: number[][] = [],
      out: number[][] = [];
    for (let i = 0; i < n; i++) {
      const k = i + 1 === n ? 0 : i + 1;
      const a = poly[i]!,
        b = poly[k]!;
      const da = d[i]!,
        db = d[k]!;
      if (da >= -ON) inn.push(a);
      if (da <= ON) out.push(a);
      if ((da > ON && db < -ON) || (da < -ON && db > ON)) {
        const x = cross(a, b, p);
        inn.push(x);
        out.push(x);
      }
    }
    cut.inn = inn.length >= 3 ? inn : null;
    cut.out = out.length >= 3 ? out : null;
  };
  /**
   * What the planes of a region, taken in order, make of triangle `t` as it is: -1 wholly
   * outside one before any crosses it, 1 inside them all, 0 one of them crosses it. The
   * same answer the cutting below gives, without cutting: a triangle a plane crosses is
   * always cut there, even where it ends up outside the region, so the two triangles of
   * an edge always get the same new point on it (no crack opens when a dent moves them).
   */
  const fate = (t: number, r: Region): number => {
    for (const p of r) {
      let inn = true,
        out = true;
      for (let c = 0; c < 3; c++) {
        const o = (t * 3 + c) * 3;
        const d = p[0] * pos[o]! + p[1] * pos[o + 1]! + p[2] * pos[o + 2]! - p[3];
        if (d < -ON) inn = false;
        if (d > ON) out = false;
      }
      if (out) return -1;
      if (!inn) return 0;
    }
    return 1;
  };
  for (let t = 0; t < tris; t++) {
    const to = whole?.(t);
    if (to !== undefined) {
      order[to >= 0 ? to + 1 : 0]!.push(t);
      continue;
    }
    // the regions it is wholly outside of are skipped; wholly inside one, it is that one's
    let first = 0,
      f = -1;
    while (first < regions.length && (f = fate(t, regions[first]!)) < 0) first++;
    if (first === regions.length || f > 0) {
      order[first === regions.length ? 0 : first + 1]!.push(t);
      continue;
    }
    let pending: number[][][] = [[corner(t * 3), corner(t * 3 + 1), corner(t * 3 + 2)]];
    for (let r = first; r < regions.length && pending.length; r++) {
      const next: number[][][] = [];
      for (const poly of pending) {
        let cur: number[][] | null = poly;
        for (const p of regions[r]!) {
          split(cur, p);
          if (cut.out) next.push(cut.out);
          cur = cut.inn;
          if (!cur) break;
        }
        if (cur) emit(r + 1, cur);
      }
      pending = next;
    }
    for (const poly of pending) emit(0, poly);
  }

  const soupOf = (heap: number): Soup => {
    const list = order[heap]!,
      rows = cuts[heap]!;
    const out: Soup = new Map();
    for (let k = 0; k < names.length; k++) {
      const size = sizes[k]!,
        from = arrays[k]!,
        len = size * 3;
      const a = new Float32Array(list.length * len);
      let w = 0;
      for (let i = 0; i < list.length; i++) {
        const t = list[i]!;
        if (t >= 0) for (let j = t * len; j < t * len + len; j++) a[w++] = from[j]!;
        else for (let c = 0, row = (-1 - t) * 3 * stride + offs[k]!; c < 3; c++, row += stride) for (let j = 0; j < size; j++) a[w++] = rows[row + j]!;
      }
      out.set(names[k]!, { array: a, size });
    }
    return out;
  };
  return { rest: soupOf(0), inside: regions.map((_, k) => soupOf(k + 1)) };
}

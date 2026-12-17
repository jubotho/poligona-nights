/** A triangle soup (three corners a triangle, no index): each attribute's numbers and how many a corner has. */
export type Soup = Map<string, { array: ArrayLike<number>; size: number }>;

/** A soup whose corners at one place share a point: positions by point, the rest by corner. */
export interface Welded {
  points: number[];
  corners: number[];
  attrs: Map<string, { array: ArrayLike<number>; size: number }>;
}

/** Corners at exactly the same place become one point (seams and hard edges stay hard: only positions are shared). */
export function weld(soup: Soup): Welded {
  const pos = soup.get('position');
  if (!pos || pos.size !== 3) throw new Error('weld: a soup needs positions');
  const ids = new Map<string, number>();
  const points: number[] = [];
  const corners: number[] = [];
  const p = pos.array;
  for (let i = 0; i < p.length; i += 3) {
    const key = `${p[i]},${p[i + 1]},${p[i + 2]}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = points.length / 3;
      ids.set(key, id);
      points.push(p[i]!, p[i + 1]!, p[i + 2]!);
    }
    corners.push(id);
  }
  const attrs = new Map([...soup].filter(([name]) => name !== 'position'));
  return { points, corners, attrs };
}

/** Points are numbered below this, so an edge's key (lower × EDGE + upper) is a whole number a double holds exactly. */
const EDGE = 2 ** 26;

/** A finer soup: every attribute by corner (positions too), and which point each corner is at. */
export interface Fine {
  attrs: Map<string, Float32Array>;
  points: number[];
  corners: number[];
}

/**
 * Makes a soup finer where `split` asks, by longest-edge bisection: each round the edges
 * `split` picks are marked, then the longest edge of every triangle with a marked edge
 * too (so triangles get fatter, not thinner), and every triangle is halved across its
 * longest edge and its halves across their marked edges. An edge is cut at one shared
 * point whichever triangle cuts it, so no cracks open when the points are moved
 * afterwards. Rounds go on until nothing is picked, or stop before a round that would
 * take the soup past `maxTris`. Corners in between are the mean of the two ends (normals
 * made unit again).
 */
export function refine(
  w: Welded,
  split: (ax: number, ay: number, az: number, bx: number, by: number, bz: number) => boolean,
  maxTris: number,
): Fine {
  const names = [...w.attrs.keys()];
  const sizes = names.map((n) => w.attrs.get(n)!.size);
  const nAt = names.indexOf('normal');
  const pts = w.points.slice();
  let corners: ArrayLike<number> = w.corners;
  let src: ArrayLike<number>[] = names.map((n) => w.attrs.get(n)!.array);
  let tris = corners.length / 3;
  const len2 = (a: number, b: number): number => {
    const x = pts[a * 3]! - pts[b * 3]!,
      y = pts[a * 3 + 1]! - pts[b * 3 + 1]!,
      z = pts[a * 3 + 2]! - pts[b * 3 + 2]!;
    return x * x + y * y + z * z;
  };
  const key = (a: number, b: number): number => (a < b ? a * EDGE + b : b * EDGE + a);
  /** The point in the middle of an edge, made once. */
  const mids = new Map<number, number>();
  const mid = (a: number, b: number): number => {
    const k = key(a, b);
    let m = mids.get(k);
    if (m === undefined) {
      m = pts.length / 3;
      mids.set(k, m);
      pts.push((pts[a * 3]! + pts[b * 3]!) / 2, (pts[a * 3 + 1]! + pts[b * 3 + 1]!) / 2, (pts[a * 3 + 2]! + pts[b * 3 + 2]!) / 2);
    }
    return m;
  };

  for (let round = 0; round < 48 && pts.length / 3 < EDGE; round++) {
    // each triangle's longest edge (0..2: from corner k to k + 1), ties broken by the edge's key
    const longest = new Uint8Array(tris);
    const asked = new Map<number, boolean>();
    const marked = new Set<number>();
    for (let t = 0; t < tris; t++) {
      let best = -1,
        bestLen = -1,
        bestKey = 0;
      for (let k = 0; k < 3; k++) {
        const a = corners[t * 3 + k]!,
          b = corners[t * 3 + ((k + 1) % 3)]!;
        const l = len2(a, b),
          ek = key(a, b);
        if (l > bestLen || (l === bestLen && ek < bestKey)) {
          best = k;
          bestLen = l;
          bestKey = ek;
        }
        let cut = asked.get(ek);
        if (cut === undefined) {
          const [lo, hi] = a < b ? [a, b] : [b, a];
          cut = split(pts[lo * 3]!, pts[lo * 3 + 1]!, pts[lo * 3 + 2]!, pts[hi * 3]!, pts[hi * 3 + 1]!, pts[hi * 3 + 2]!);
          asked.set(ek, cut);
        }
        if (cut) marked.add(ek);
      }
      longest[t] = best;
    }
    if (!marked.size) break;
    const edgeKey = (t: number, k: number): number => key(corners[t * 3 + (k % 3)]!, corners[t * 3 + ((k + 1) % 3)]!);
    // a triangle with an edge to cut has its longest cut too
    for (let changed = true; changed; ) {
      changed = false;
      for (let t = 0; t < tris; t++) {
        const lk = edgeKey(t, longest[t]!);
        if (marked.has(lk)) continue;
        if (marked.has(edgeKey(t, 0)) || marked.has(edgeKey(t, 1)) || marked.has(edgeKey(t, 2))) {
          marked.add(lk);
          changed = true;
        }
      }
    }
    // a round that would go past the budget is not made: the soup stays as fine as it is
    let next = 0;
    for (let t = 0; t < tris; t++) {
      if (!marked.has(edgeKey(t, longest[t]!))) next++;
      else next += 2 + +marked.has(edgeKey(t, longest[t]! + 1)) + +marked.has(edgeKey(t, longest[t]! + 2));
    }
    if (next > maxTris) break;
    const outCorners: number[] = [];
    const out: number[][] = names.map(() => []);
    /** Corner `c` of the old soup, or the middle of its corners c and d, at point `p`. */
    const put = (p: number, c: number, d: number): void => {
      outCorners.push(p);
      for (let k = 0; k < names.length; k++) {
        const a = src[k]!,
          s = sizes[k]!,
          o = out[k]!;
        if (c === d) for (let j = 0; j < s; j++) o.push(a[c * s + j]!);
        else if (k === nAt) {
          const x = a[c * s]! + a[d * s]!,
            y = a[c * s + 1]! + a[d * s + 1]!,
            z = a[c * s + 2]! + a[d * s + 2]!;
          const l = Math.hypot(x, y, z) || 1;
          o.push(x / l, y / l, z / l);
        } else for (let j = 0; j < s; j++) o.push((a[c * s + j]! + a[d * s + j]!) / 2);
      }
    };
    for (let t = 0; t < tris; t++) {
      const L = longest[t]!;
      // corners (by their index in the old soup): a–b the longest edge, e across it
      const ca = t * 3 + L,
        cb = t * 3 + ((L + 1) % 3),
        ce = t * 3 + ((L + 2) % 3);
      const a = corners[ca]!,
        b = corners[cb]!,
        e = corners[ce]!;
      if (!marked.has(key(a, b))) {
        put(a, ca, ca), put(b, cb, cb), put(e, ce, ce);
        continue;
      }
      const m = mid(a, b);
      // the half a, m, e, cut again across e–a if that is marked
      if (marked.has(key(e, a))) {
        const q = mid(e, a);
        put(m, ca, cb), put(e, ce, ce), put(q, ce, ca);
        put(m, ca, cb), put(q, ce, ca), put(a, ca, ca);
      } else put(a, ca, ca), put(m, ca, cb), put(e, ce, ce);
      // the half m, b, e, cut again across b–e if that is marked
      if (marked.has(key(b, e))) {
        const r = mid(b, e);
        put(m, ca, cb), put(b, cb, cb), put(r, cb, ce);
        put(m, ca, cb), put(r, cb, ce), put(e, ce, ce);
      } else put(m, ca, cb), put(b, cb, cb), put(e, ce, ce);
    }
    corners = outCorners;
    src = out;
    tris = outCorners.length / 3;
  }
  const attrs = new Map<string, Float32Array>();
  const position = new Float32Array(corners.length * 3);
  for (let i = 0; i < corners.length; i++) {
    const p = corners[i]!;
    position[i * 3] = pts[p * 3]!;
    position[i * 3 + 1] = pts[p * 3 + 1]!;
    position[i * 3 + 2] = pts[p * 3 + 2]!;
  }
  attrs.set('position', position);
  names.forEach((n, k) => attrs.set(n, Float32Array.from(src[k]!)));
  return { attrs, points: pts, corners: Array.from(corners) };
}

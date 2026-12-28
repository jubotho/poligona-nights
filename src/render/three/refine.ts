/** A triangle soup (three corners a triangle, no index): each attribute's numbers and how many a corner has. */
export type Soup = Map<string, { array: ArrayLike<number>; size: number }>;

/** A soup whose corners at one place share a point: positions by point, the rest by corner. */
export interface Welded {
  points: number[];
  corners: number[];
  attrs: Map<string, { array: ArrayLike<number>; size: number }>;
}

/** A number's bits, read through here: what the points are told apart by. */
const BITS = new Float64Array(1);
const HALVES = new Uint32Array(BITS.buffer);

/**
 * Corners at exactly the same place become one point (seams and hard edges stay hard: only
 * positions are shared). The points are numbered in the order their first corners come.
 * They are found by their numbers' bits in a table of whole numbers: a crash welds a body
 * in the frame it happens in, and a key written out for every corner cost several times this.
 */
export function weld(soup: Soup): Welded {
  const pos = soup.get('position');
  if (!pos || pos.size !== 3) throw new Error('weld: a soup needs positions');
  const p = pos.array;
  // the table: a point's number plus one (0: nobody yet), never more than half full
  let size = 64;
  while (size < (p.length / 3) * 2) size *= 2;
  const table = new Int32Array(size);
  const points: number[] = [];
  const corners: number[] = [];
  for (let i = 0; i < p.length; i += 3) {
    // -0 is at the same place as 0
    const x = p[i]! + 0,
      y = p[i + 1]! + 0,
      z = p[i + 2]! + 0;
    BITS[0] = x;
    let h = HALVES[0]! ^ Math.imul(HALVES[1]!, 0x9e3779b1);
    BITS[0] = y;
    h = Math.imul(h ^ HALVES[0]!, 0x85ebca6b) ^ Math.imul(HALVES[1]!, 0xc2b2ae35);
    BITS[0] = z;
    h = Math.imul(h ^ HALVES[0]!, 0x27d4eb2f) ^ Math.imul(HALVES[1]!, 0x165667b1);
    let slot = (h ^ (h >>> 15)) & (size - 1);
    let id = -1;
    while (id < 0) {
      const at = table[slot]!;
      if (at === 0) {
        id = points.length / 3;
        table[slot] = id + 1;
        points.push(p[i]!, p[i + 1]!, p[i + 2]!);
      } else if (points[at * 3 - 3] === x && points[at * 3 - 2] === y && points[at * 3 - 1] === z) id = at - 1;
      else slot = (slot + 1) & (size - 1);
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

/** A welded soup as it is, no finer: every attribute by corner, as `refine` gives them. */
export function unrefined(w: Welded): Fine {
  const corners = w.corners,
    pts = w.points;
  const attrs = new Map<string, Float32Array>();
  const position = new Float32Array(corners.length * 3);
  for (let i = 0; i < corners.length; i++) {
    const p = corners[i]!;
    position[i * 3] = pts[p * 3]!;
    position[i * 3 + 1] = pts[p * 3 + 1]!;
    position[i * 3 + 2] = pts[p * 3 + 2]!;
  }
  attrs.set('position', position);
  for (const [name, a] of w.attrs) attrs.set(name, Float32Array.from(a.array));
  return { attrs, points: pts.slice(), corners: corners.slice() };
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
 *
 * `split` must answer the same for the same edge every time: a triangle left whole by a
 * round has had all its edges refused, so it is never asked again. Only the triangles a
 * round made are looked at closely in the next; the rest (most of a car, away from its
 * dents) are passed over by a glance at their points, and copied as they are.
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
  // typed from the start, so a run of triangles left whole is copied at once
  let corners = Uint32Array.from(w.corners);
  let src = names.map((n) => Float64Array.from(w.attrs.get(n)!.array));
  let tris = corners.length / 3;
  /** The triangles the last round made (null: all of them, at first): only they have edges not asked yet. */
  let fresh: Uint8Array | null = null;
  /** Each triangle's longest edge (0..2: from corner k to k + 1); 0 for one copied whole, which is written from its longest edge on. */
  let longest = new Uint8Array(tris);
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
    const marked = new Set<number>();
    /** The points at an end of a marked edge: an edge is marked only if both its ends are, which is quick to see. */
    const ends = new Uint8Array(pts.length / 3);
    const mark = (a: number, b: number): void => {
      marked.add(key(a, b));
      ends[a] = ends[b] = 1;
    };
    const isMarked = (a: number, b: number): boolean => ends[a] === 1 && ends[b] === 1 && marked.has(key(a, b));
    // the longest edge of each new triangle (ties broken by the edge's key), and which of its edges are to be cut
    for (let t = 0; t < tris; t++) {
      if (fresh && !fresh[t]) continue;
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
        // asked of each triangle the edge is on: the answer is the same, and asking is quicker than remembering
        const lo = a < b ? a : b,
          hi = a < b ? b : a;
        if (split(pts[lo * 3]!, pts[lo * 3 + 1]!, pts[lo * 3 + 2]!, pts[hi * 3]!, pts[hi * 3 + 1]!, pts[hi * 3 + 2]!)) mark(a, b);
      }
      longest[t] = best;
    }
    if (!marked.size) break;
    // a triangle with an edge to cut has its longest cut too
    for (let changed = true; changed; ) {
      changed = false;
      for (let t = 0; t < tris; t++) {
        const c0 = corners[t * 3]!,
          c1 = corners[t * 3 + 1]!,
          c2 = corners[t * 3 + 2]!;
        if (ends[c0]! + ends[c1]! + ends[c2]! < 2) continue;
        const L = longest[t]!;
        const a = corners[t * 3 + L]!,
          b = corners[t * 3 + ((L + 1) % 3)]!;
        if (isMarked(a, b)) continue;
        if (isMarked(c0, c1) || isMarked(c1, c2) || isMarked(c2, c0)) {
          mark(a, b);
          changed = true;
        }
      }
    }
    // a round that would go past the budget is not made: the soup stays as fine as it is
    let next = 0;
    for (let t = 0; t < tris; t++) {
      const L = longest[t]!;
      const a = corners[t * 3 + L]!,
        b = corners[t * 3 + ((L + 1) % 3)]!,
        e = corners[t * 3 + ((L + 2) % 3)]!;
      if (!isMarked(a, b)) next++;
      else next += 2 + +isMarked(b, e) + +isMarked(e, a);
    }
    if (next > maxTris) break;
    const outCorners = new Uint32Array(next * 3);
    // doubles, as the numbers are until the end: a middle of middles is rounded once
    const out = sizes.map((s) => new Float64Array(next * 3 * s));
    const made = new Uint8Array(next);
    let n = 0;
    /** Corner `c` of the old soup, or the middle of its corners c and d, at point `p`. */
    const put = (p: number, c: number, d: number): void => {
      outCorners[n] = p;
      for (let k = 0; k < names.length; k++) {
        const a = src[k]!,
          s = sizes[k]!,
          o = out[k]!,
          at = n * s;
        if (c === d) for (let j = 0; j < s; j++) o[at + j] = a[c * s + j]!;
        else if (k === nAt) {
          const x = a[c * s]! + a[d * s]!,
            y = a[c * s + 1]! + a[d * s + 1]!,
            z = a[c * s + 2]! + a[d * s + 2]!;
          const l = Math.hypot(x, y, z) || 1;
          o[at] = x / l;
          o[at + 1] = y / l;
          o[at + 2] = z / l;
        } else for (let j = 0; j < s; j++) o[at + j] = (a[c * s + j]! + a[d * s + j]!) / 2;
      }
      n++;
    };
    for (let t = 0; t < tris; t++) {
      // a run of triangles left whole that are written from their first corner on: copied at once
      let u = t;
      while (u < tris && longest[u] === 0 && !isMarked(corners[u * 3]!, corners[u * 3 + 1]!)) u++;
      if (u > t) {
        outCorners.set(corners.subarray(t * 3, u * 3), n);
        for (let k = 0; k < names.length; k++) out[k]!.set(src[k]!.subarray(t * 3 * sizes[k]!, u * 3 * sizes[k]!), n * sizes[k]!);
        n += (u - t) * 3;
        t = u;
        if (t === tris) break;
      }
      const L = longest[t]!;
      // corners (by their index in the old soup): a–b the longest edge, e across it
      const ca = t * 3 + L,
        cb = t * 3 + ((L + 1) % 3),
        ce = t * 3 + ((L + 2) % 3);
      const a = corners[ca]!,
        b = corners[cb]!,
        e = corners[ce]!;
      if (!isMarked(a, b)) {
        put(a, ca, ca), put(b, cb, cb), put(e, ce, ce);
        continue;
      }
      const first = n / 3;
      const m = mid(a, b);
      // the half a, m, e, cut again across e–a if that is marked
      if (isMarked(e, a)) {
        const q = mid(e, a);
        put(m, ca, cb), put(e, ce, ce), put(q, ce, ca);
        put(m, ca, cb), put(q, ce, ca), put(a, ca, ca);
      } else put(a, ca, ca), put(m, ca, cb), put(e, ce, ce);
      // the half m, b, e, cut again across b–e if that is marked
      if (isMarked(b, e)) {
        const r = mid(b, e);
        put(m, ca, cb), put(b, cb, cb), put(r, cb, ce);
        put(m, ca, cb), put(r, cb, ce), put(e, ce, ce);
      } else put(m, ca, cb), put(b, cb, cb), put(e, ce, ce);
      made.fill(1, first, n / 3);
    }
    corners = outCorners;
    src = out;
    tris = next;
    fresh = made;
    longest = new Uint8Array(tris);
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

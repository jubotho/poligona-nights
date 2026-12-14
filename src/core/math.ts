/** Shared math + geometry helpers. World units are pixels at `M` px per metre. */
export const M = 14;
export const TAU = Math.PI * 2;

export interface Vec2 {
  x: number;
  y: number;
}
export interface AABB {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (t: number): number => {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
};
export const dist = (ax: number, ay: number, bx: number, by: number): number => Math.hypot(bx - ax, by - ay);
export const dist2 = (ax: number, ay: number, bx: number, by: number): number =>
  (bx - ax) * (bx - ax) + (by - ay) * (by - ay);

export function wrapAngle(a: number): number {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
}
/** Signed shortest rotation from `a` to `b`. */
export const angleDiff = (a: number, b: number): number => wrapAngle(b - a);
export const angleLerp = (a: number, b: number, t: number): number => a + wrapAngle(b - a) * t;

export function approach(v: number, target: number, maxDelta: number): number {
  if (v < target) return Math.min(target, v + maxDelta);
  return Math.max(target, v - maxDelta);
}
/** Frame-rate independent exponential smoothing. */
export const damp = (a: number, b: number, lambda: number, dt: number): number =>
  lerp(a, b, 1 - Math.exp(-lambda * dt));

// ---------------------------------------------------------------- randomness
export function hash32(n: number): number {
  n = (n ^ 61) ^ (n >>> 16);
  n = (n + (n << 3)) | 0;
  n ^= n >>> 4;
  n = Math.imul(n, 0x27d4eb2d);
  n ^= n >>> 15;
  return n >>> 0;
}
export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic mulberry32 generator, used for everything baked from the map. */
export class Rng {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0 || 0x9e3779b9;
  }
  next(): number {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number {
    return a + (b - a) * this.next();
  }
  int(a: number, b: number): number {
    return Math.floor(this.range(a, b + 1));
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)] as T;
  }
}

export const rnd = (a = 0, b = 1): number => a + (b - a) * Math.random();
export const rndInt = (a: number, b: number): number => Math.floor(rnd(a, b + 1));
export const chance = (p: number): boolean => Math.random() < p;
export const pick = <T>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)] as T;

export function weightedPick<T>(items: readonly T[], weight: (t: T) => number, r = Math.random()): T | null {
  let total = 0;
  for (const it of items) total += Math.max(0, weight(it));
  if (total <= 0) return null;
  let acc = r * total;
  for (const it of items) {
    acc -= Math.max(0, weight(it));
    if (acc <= 0) return it;
  }
  return items[items.length - 1] ?? null;
}

// ------------------------------------------------------------------ geometry
export function bboxOf(pts: readonly Vec2[]): AABB {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}
export const aabbOverlap = (a: AABB, b: AABB): boolean =>
  a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;

/** Shoelace area; positive when the polygon is clockwise on screen (y down). */
export function signedArea(pts: readonly Vec2[]): number {
  let s = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const a = pts[i]!,
      b = pts[(i + 1) % n]!;
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
}
export function centroid(pts: readonly Vec2[]): Vec2 {
  let cx = 0,
    cy = 0,
    a = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const p = pts[i]!,
      q = pts[(i + 1) % n]!;
    const f = p.x * q.y - q.x * p.y;
    cx += (p.x + q.x) * f;
    cy += (p.y + q.y) * f;
    a += f;
  }
  if (Math.abs(a) < 1e-6) {
    let sx = 0,
      sy = 0;
    for (const p of pts) {
      sx += p.x;
      sy += p.y;
    }
    return { x: sx / pts.length, y: sy / pts.length };
  }
  return { x: cx / (3 * a), y: cy / (3 * a) };
}
export function pointInPolygon(x: number, y: number, pts: readonly Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i]!,
      b = pts[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
/** Parameter (0..1) of the closest point to P on segment AB. */
export function closestT(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax,
    dy = by - ay;
  const l2 = dx * dx + dy * dy;
  if (l2 < 1e-9) return 0;
  return clamp01(((px - ax) * dx + (py - ay) * dy) / l2);
}
export function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const t = closestT(px, py, ax, ay, bx, by);
  return Math.hypot(px - (ax + (bx - ax) * t), py - (ay + (by - ay) * t));
}
/** Intersection parameter along AB (0..1) with segment CD, or -1 when they do not cross. */
export function segmentIntersectT(
  ax: number, ay: number, bx: number, by: number,
  cx: number, cy: number, dx: number, dy: number,
): number {
  const rx = bx - ax,
    ry = by - ay,
    sx = dx - cx,
    sy = dy - cy;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-9) return -1;
  const t = ((cx - ax) * sy - (cy - ay) * sx) / den;
  const u = ((cx - ax) * ry - (cy - ay) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : -1;
}
export function polylineLength(pts: readonly Vec2[]): number {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += dist(pts[i - 1]!.x, pts[i - 1]!.y, pts[i]!.x, pts[i]!.y);
  return l;
}
/** Point + heading at distance `d` along a polyline. */
export function pointAlong(pts: readonly Vec2[], d: number): { x: number; y: number; angle: number } {
  let rem = Math.max(0, d);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!,
      b = pts[i]!;
    const l = dist(a.x, a.y, b.x, b.y);
    if (rem <= l || i === pts.length - 1) {
      const t = l > 0 ? clamp01(rem / l) : 0;
      return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), angle: Math.atan2(b.y - a.y, b.x - a.x) };
    }
    rem -= l;
  }
  const p = pts[0] ?? { x: 0, y: 0 };
  return { x: p.x, y: p.y, angle: 0 };
}
/** Offset a polyline sideways (positive = right of travel direction, y down). */
export function offsetPolyline(pts: readonly Vec2[], d: number): Vec2[] {
  const out: Vec2[] = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i]!;
    const a = pts[Math.max(0, i - 1)]!,
      b = pts[Math.min(n - 1, i + 1)]!;
    let nx = 0,
      ny = 0;
    if (i > 0) {
      const l = dist(a.x, a.y, p.x, p.y) || 1;
      nx += -(p.y - a.y) / l;
      ny += (p.x - a.x) / l;
    }
    if (i < n - 1) {
      const l = dist(p.x, p.y, b.x, b.y) || 1;
      nx += -(b.y - p.y) / l;
      ny += (b.x - p.x) / l;
    }
    const l = Math.hypot(nx, ny) || 1;
    // miter scale: 1/cos(half angle), limited so sharp corners do not spike
    const scale = i > 0 && i < n - 1 ? Math.min(2, 2 / Math.max(0.6, l)) : 1;
    out.push({ x: p.x + (nx / l) * d * scale, y: p.y + (ny / l) * d * scale });
  }
  return out;
}

export function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
/** Mix two #rrggbb colours. */
export function mixHex(a: string, b: string, t: number): string {
  const x = parseInt(a.slice(1), 16),
    y = parseInt(b.slice(1), 16);
  const r = Math.round(lerp((x >> 16) & 255, (y >> 16) & 255, t));
  const g = Math.round(lerp((x >> 8) & 255, (y >> 8) & 255, t));
  const bl = Math.round(lerp(x & 255, y & 255, t));
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1);
}
export const shade = (hex: string, f: number): string => (f >= 0 ? mixHex(hex, '#ffffff', f) : mixHex(hex, '#000000', -f));

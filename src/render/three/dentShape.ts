import { hash32 } from '../../core/math';
import { DENTS } from '../../data/dents';
import type { Dent } from '../../entities/Vehicle';
import { dentRadius } from '../../systems/Dents';
import type { Fine } from './refine';

/**
 * The shape of the dents in a car's body, in its model's frame (metres: x forward, y up,
 * z to the right; the simulation's dent has x forward, y right, z up). Each dent is a bowl
 * pushed in along the push, (1 − r²)² deep at r = distance / radius, uneven by a little
 * value noise of the point's position alone (so every browser, and both copies of a
 * vertex on a seam, move alike), with a low ring buckled outward just outside it. The
 * roof gives less than the sides, no point moves more than `DENTS.maxMove` in all, none
 * into a wheel or below the body's floor.
 */

/** What the dents need to know of a body. */
export interface DentFit {
  /** The window line and the top of the roof (m above the road): above the line the body gives less. */
  belt: number;
  roof: number;
  /** The lowest point of the body: its flat underside, never seen, is not made finer. */
  floor: number;
  /** The wheels: centre (model x, y, z), radius, half the tyre's width. */
  wheels: { x: number; y: number; z: number; r: number; half: number }[];
}

interface Bowl {
  cx: number;
  cy: number;
  cz: number;
  /** The push, level, in the model's frame. */
  ux: number;
  uz: number;
  depth: number;
  /** Radius of the bowl, and of the sphere that holds all it moves. */
  r: number;
  hold: number;
}

/** Value noise in -1..1, smooth, a function of the position alone. */
export function dentNoise(x: number, y: number, z: number): number {
  const c = DENTS.noise.cell;
  const fx = x / c,
    fy = y / c,
    fz = z / c;
  const ix = Math.floor(fx),
    iy = Math.floor(fy),
    iz = Math.floor(fz);
  const sx = ease(fx - ix),
    sy = ease(fy - iy),
    sz = ease(fz - iz);
  const at = (i: number, j: number, k: number): number =>
    hash32((Math.imul(ix + i, 0x8da6b343) ^ Math.imul(iy + j, 0xd8163841) ^ Math.imul(iz + k, 0xcb1ab31f)) | 0) / 0x80000000 - 1;
  const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
  return lerp(
    lerp(lerp(at(0, 0, 0), at(1, 0, 0), sx), lerp(at(0, 1, 0), at(1, 1, 0), sx), sy),
    lerp(lerp(at(0, 0, 1), at(1, 0, 1), sx), lerp(at(0, 1, 1), at(1, 1, 1), sx), sy),
    sz,
  );
}

const ease = (t: number): number => t * t * (3 - 2 * t);

/** Where the soft limit on the total move starts. */
const KNEE = DENTS.maxMove * 0.66;

export class DentField {
  private readonly bowls: Bowl[];
  private readonly out = { x: 0, y: 0, z: 0 };
  private readonly fd = { x: 0, y: 0, z: 0 };

  constructor(
    dents: readonly Dent[],
    private readonly fit: DentFit,
  ) {
    this.bowls = dents.map((d) => {
      const r = dentRadius(d.depth);
      return { cx: d.x, cy: d.z, cz: d.y, ux: Math.cos(d.a), uz: Math.sin(d.a), depth: d.depth, r, hold: r * (1 + DENTS.buckle.width) * Math.max(1, DENTS.reach) };
    });
  }

  /** True when a dent reaches into the box (model metres). */
  touches(min: { x: number; y: number; z: number }, max: { x: number; y: number; z: number }): boolean {
    for (const b of this.bowls) {
      const dx = Math.max(min.x - b.cx, 0, b.cx - max.x),
        dy = Math.max(min.y - b.cy, 0, b.cy - max.y),
        dz = Math.max(min.z - b.cz, 0, b.cz - max.z);
      if (dx * dx + dy * dy + dz * dz < b.hold * b.hold) return true;
    }
    return false;
  }

  /**
   * Whether the edge a–b is to be split to show the dents: longer than the dent near it
   * wants. Depends only on the two ends, in either order.
   */
  split(ax: number, ay: number, az: number, bx: number, by: number, bz: number): boolean {
    // the same sums whichever way round the edge comes
    if (ax > bx || (ax === bx && (ay > by || (ay === by && az > bz)))) {
      [ax, bx] = [bx, ax];
      [ay, by] = [by, ay];
      [az, bz] = [bz, az];
    }
    const ex = bx - ax,
      ey = by - ay,
      ez = bz - az;
    const len2 = ex * ex + ey * ey + ez * ez;
    // the flat underside is never seen: not made finer for its own sake
    const under = this.fit.floor + 0.02;
    if (ay < under && by < under) return false;
    for (const b of this.bowls) {
      const edge = Math.min(DENTS.edge.max, Math.max(DENTS.edge.min, b.r * DENTS.grain));
      if (len2 <= edge * edge) continue;
      const t = len2 > 0 ? Math.min(1, Math.max(0, ((b.cx - ax) * ex + (b.cy - ay) * ey + (b.cz - az) * ez) / len2)) : 0;
      const qx = ax + ex * t - b.cx,
        qy = ay + ey * t - b.cy,
        qz = az + ez * t - b.cz;
      const d = Math.sqrt(qx * qx + qy * qy + qz * qz);
      if (d >= b.hold) continue;
      // fine in the bowl, coarser out over the ring (two and a half times at its edge)
      const k = 1 + 1.5 * Math.max(0, (d - b.r) / (b.hold - b.r));
      if (len2 > edge * edge * k * k) return true;
    }
    return false;
  }

  /** How far the dents move the body's point (x, y, z); the result is reused. */
  move(x: number, y: number, z: number): { x: number; y: number; z: number } {
    const o = this.out;
    let mx = 0,
      mz = 0;
    const ring = DENTS.buckle.width;
    for (const b of this.bowls) {
      const vx = x - b.cx,
        vy = y - b.cy,
        vz = z - b.cz;
      const d2 = vx * vx + vy * vy + vz * vz;
      if (d2 >= b.hold * b.hold) continue;
      const along = vx * b.ux + vz * b.uz;
      const r = Math.sqrt(Math.max(0, d2 - along * along) + (along / DENTS.reach) ** 2) / b.r;
      let h: number;
      if (r < 1) {
        const q = 1 - r * r;
        h = b.depth * q * q * (1 + DENTS.noise.amount * dentNoise(x, y, z));
      } else if (r < 1 + ring) {
        const s = Math.sin((Math.PI * (r - 1)) / ring);
        h = -DENTS.buckle.height * b.depth * s * s;
      } else continue;
      mx += b.ux * h;
      mz += b.uz * h;
    }
    // the roof gives less than the sides
    const f = this.fit;
    if (y > f.belt) {
      const t = Math.min(1, (y - f.belt) / Math.max(0.05, f.roof - f.belt));
      const give = 1 + (DENTS.roof - 1) * ease(t);
      mx *= give;
      mz *= give;
    }
    // all the dents together move a point at most `maxMove`, eased in past the knee
    const m = Math.hypot(mx, mz);
    if (m > KNEE) {
      const k = (KNEE + (DENTS.maxMove - KNEE) * Math.tanh((m - KNEE) / (DENTS.maxMove - KNEE))) / m;
      mx *= k;
      mz *= k;
    }
    // never into a wheel: only as far as its edge
    if (mx !== 0 || mz !== 0) {
      for (const w of f.wheels) {
        if (!this.inWheel(w, x + mx, y, z + mz) || this.inWheel(w, x, y, z)) continue;
        let lo = 0,
          hi = 1;
        for (let i = 0; i < 8; i++) {
          const s = (lo + hi) / 2;
          if (this.inWheel(w, x + mx * s, y, z + mz * s)) hi = s;
          else lo = s;
        }
        mx *= lo;
        mz *= lo;
      }
    }
    // the push is level: nothing goes below the body's floor
    o.x = mx;
    o.y = 0;
    o.z = mz;
    return o;
  }

  private inWheel(w: DentFit['wheels'][number], x: number, y: number, z: number): boolean {
    const g = DENTS.wheelGap;
    if (Math.abs(z - w.z) > w.half + g) return false;
    const dx = x - w.x,
      dy = y - w.y,
      r = w.r + g;
    return dx * dx + dy * dy < r * r;
  }

  /** Inside the sphere of some dent (margin `e`). */
  private near(x: number, y: number, z: number, e: number): boolean {
    for (const b of this.bowls) {
      const dx = x - b.cx,
        dy = y - b.cy,
        dz = z - b.cz,
        h = b.hold + e;
      if (dx * dx + dy * dy + dz * dz < h * h) return true;
    }
    return false;
  }

  /**
   * Presses the dents into a finer soup in place: every point moved, and the normal of
   * each corner there turned as the surface turns (the inverse transpose of the move's
   * Jacobian, by small differences), so hard edges stay hard and smooth panels smooth.
   * Each point is worked out once, however many corners it has. Returns how many points
   * moved and the most one moved (m).
   */
  press(fine: Fine): { moved: number; most: number } {
    const e = 0.004;
    const pts = fine.points;
    const n = pts.length / 3;
    const pos = fine.attrs.get('position')!;
    const nor = fine.attrs.get('normal') ?? null;
    const fd = this.fd;
    /** A column of the Jacobian: the axis itself plus how the move changes along it. */
    const column = (x: number, y: number, z: number, ax: number, ay: number, az: number, out: Float64Array, o: number): void => {
      const p = this.move(x + ax * e, y + ay * e, z + az * e);
      fd.x = p.x;
      fd.y = p.y;
      fd.z = p.z;
      const q = this.move(x - ax * e, y - ay * e, z - az * e);
      out[o] = ax + (fd.x - q.x) / (2 * e);
      out[o + 1] = ay + (fd.y - q.y) / (2 * e);
      out[o + 2] = az + (fd.z - q.z) / (2 * e);
    };
    // each point's move and Jacobian (12 numbers), or none out of the dents' reach
    const at = new Int32Array(n).fill(-1);
    const near: number[] = [];
    for (let p = 0; p < n; p++) if (this.near(pts[p * 3]!, pts[p * 3 + 1]!, pts[p * 3 + 2]!, e)) near.push(p);
    const memo = new Float64Array(near.length * 12);
    let moved = 0,
      most = 0;
    near.forEach((p, k) => {
      const x = pts[p * 3]!,
        y = pts[p * 3 + 1]!,
        z = pts[p * 3 + 2]!;
      const o = k * 12;
      at[p] = o;
      const m = this.move(x, y, z);
      memo[o] = m.x;
      memo[o + 1] = m.y;
      memo[o + 2] = m.z;
      const len = Math.hypot(m.x, m.y, m.z);
      if (len >= 1e-5) {
        moved++;
        if (len > most) most = len;
      }
      if (nor) for (let a = 0; a < 3; a++) column(x, y, z, +(a === 0), +(a === 1), +(a === 2), memo, o + 3 + a * 3);
    });
    for (let i = 0; i < fine.corners.length; i++) {
      const p = fine.corners[i]!;
      const o = at[p]!;
      if (o < 0) continue;
      pos[i * 3] = pts[p * 3]! + memo[o]!;
      pos[i * 3 + 1] = pts[p * 3 + 1]! + memo[o + 1]!;
      pos[i * 3 + 2] = pts[p * 3 + 2]! + memo[o + 2]!;
      if (!nor) continue;
      const j0x = memo[o + 3]!,
        j0y = memo[o + 4]!,
        j0z = memo[o + 5]!;
      const j1x = memo[o + 6]!,
        j1y = memo[o + 7]!,
        j1z = memo[o + 8]!;
      const j2x = memo[o + 9]!,
        j2y = memo[o + 10]!,
        j2z = memo[o + 11]!;
      const nx = nor[i * 3]!,
        ny = nor[i * 3 + 1]!,
        nz = nor[i * 3 + 2]!;
      // n' = nx (j1 × j2) + ny (j2 × j0) + nz (j0 × j1)
      const ox = nx * (j1y * j2z - j1z * j2y) + ny * (j2y * j0z - j2z * j0y) + nz * (j0y * j1z - j0z * j1y);
      const oy = nx * (j1z * j2x - j1x * j2z) + ny * (j2z * j0x - j2x * j0z) + nz * (j0z * j1x - j0x * j1z);
      const oz = nx * (j1x * j2y - j1y * j2x) + ny * (j2x * j0y - j2y * j0x) + nz * (j0x * j1y - j0y * j1x);
      const ol = Math.hypot(ox, oy, oz);
      if (ol > 1e-6) {
        nor[i * 3] = ox / ol;
        nor[i * 3 + 1] = oy / ol;
        nor[i * 3 + 2] = oz / ol;
      }
    }
    return { moved, most };
  }
}

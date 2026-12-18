import { M } from '../../core/math';
import type { Road } from '../../world/OsmParser';

/**
 * Bridges in Google's city seen from above: the deck a bridge's road runs on, apart from
 * the ground under it. Planing the ground (heightField.ts) takes anything narrower than
 * its window for a bump, and a bridge's deck is narrower: left to it, the deck came out
 * now on the deck, now on the ground below, and whatever stood on it jumped up and down.
 * So a bridge is measured along its road: at every step along the middle of the
 * carriageway the median of the heights round it (a car on the deck is outvoted), then
 * smoothed along the road, and the deck is that height right across, out past the road
 * by `DECK.out` (the pavements). Pure: runs in the terrain worker, or on the page.
 */

export const DECK = {
  /** Metres between two measurements along a bridge's road. */
  every: 2,
  /** Radius of the disc measured round each (metres): within the road, at most `reach`. */
  reach: 4,
  inside: 1,
  /** Measurements along the road a median, then a mean, is taken over (each side). */
  along: 2,
  /** How far past the road's edge the deck reaches (pavements, metres). */
  out: 3,
};

/**
 * The bridges' roads, flat, to be sent to a worker with the footprints: `roads` holds
 * first point, point count and half width (world px) per road, `pts` the points.
 */
export interface Bridges {
  roads: Float32Array;
  pts: Float32Array;
}

export function packBridges(roads: readonly Road[]): Bridges {
  // a footbridge is too narrow to measure from above, and what drives under it must never be taken up onto it
  const list = roads.filter((r) => r.bridge && r.drivable && r.pts.length >= 2);
  let count = 0;
  for (const r of list) count += r.pts.length;
  const out = { roads: new Float32Array(list.length * 3), pts: new Float32Array(count * 2) };
  let p = 0;
  list.forEach((r, i) => {
    out.roads.set([p, r.pts.length, r.width / 2], i * 3);
    for (const q of r.pts) {
      out.pts[p * 2] = q.x;
      out.pts[p * 2 + 1] = q.y;
      p++;
    }
  });
  return out;
}

/** The settings of the height image it reads. */
interface ImageCfg {
  size: number;
  texels: number;
}

/**
 * The decks in one height image (red: height, green: something drawn, blue: how coarse
 * its tile is; rows from the south edge, as TerrainMap reads it): per texel, whether a
 * deck lies there (`on`, never ground then), its height and error (Infinity where no
 * deck was measured), in the image's rows. Null when no bridge is in the image.
 */
export function deckImage(px: Float32Array, cfg: ImageCfg, b: Bridges, cx: number, cz: number): { on: Uint8Array; h: Float32Array; e: Float32Array } | null {
  const { size, texels: n } = cfg;
  const cell = size / n;
  const x0 = cx - size / 2,
    zTop = cz + size / 2;
  // metres → texel (column, row): rows run from the south edge
  const col = (x: number): number => (x - x0) / cell - 0.5,
    row = (z: number): number => (zTop - z) / cell - 0.5;
  let on: Uint8Array | null = null;
  let h: Float32Array | null = null,
    e: Float32Array | null = null,
    best: Float32Array | null = null;
  const vals: number[] = [],
    errs: number[] = [];
  for (let r = 0; r < b.roads.length; r += 3) {
    const first = b.roads[r]!,
      count = b.roads[r + 1]!,
      half = b.roads[r + 2]! / M;
    const pts: number[] = [];
    let minX = Infinity,
      maxX = -Infinity,
      minZ = Infinity,
      maxZ = -Infinity;
    for (let i = 0; i < count; i++) {
      const x = b.pts[(first + i) * 2]! / M,
        z = b.pts[(first + i) * 2 + 1]! / M;
      pts.push(x, z);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
    const wide = half + DECK.out;
    if (maxX + wide < x0 || minX - wide > x0 + size || maxZ + wide < cz - size / 2 || minZ - wide > zTop) continue;
    // measure along the middle of the road
    const disc = Math.max(cell, Math.min(DECK.reach, half - DECK.inside));
    const samples: { x: number; z: number; s: number; h: number; e: number }[] = [];
    let s0 = 0;
    for (let i = 0; i + 2 < pts.length; i += 2) {
      const ax = pts[i]!,
        az = pts[i + 1]!,
        bx = pts[i + 2]!,
        bz = pts[i + 3]!;
      const len = Math.hypot(bx - ax, bz - az);
      const steps = Math.max(1, Math.ceil(len / DECK.every));
      for (let k = i === 0 ? 0 : 1; k <= steps; k++) {
        const t = k / steps;
        const x = ax + (bx - ax) * t,
          z = az + (bz - az) * t;
        vals.length = errs.length = 0;
        const ci = col(x),
          cj = row(z),
          rr = disc / cell;
        for (let j = Math.ceil(cj - rr); j <= cj + rr; j++) {
          if (j < 0 || j >= n) continue;
          for (let q = Math.ceil(ci - rr); q <= ci + rr; q++) {
            if (q < 0 || q >= n || (q - ci) ** 2 + (j - cj) ** 2 > rr * rr) continue;
            const kk = (j * n + q) * 4;
            if (px[kk + 1]! <= 0.5) continue;
            vals.push(px[kk]!);
            errs.push(px[kk + 2]!);
          }
        }
        samples.push({ x, z, s: s0 + len * t, h: vals.length ? median(vals) : NaN, e: vals.length ? mean(errs) : Infinity });
      }
      s0 += len;
    }
    // along the road: a median outvotes a car that filled a disc, then a mean takes the ripples
    const med = samples.map((_, i) => {
      vals.length = 0;
      for (let d = -DECK.along; d <= DECK.along; d++) {
        const v = samples[i + d]?.h;
        if (v !== undefined && v === v) vals.push(v);
      }
      return vals.length ? median(vals) : NaN;
    });
    const height = med.map((_, i) => {
      let sum = 0,
        cnt = 0;
      for (let d = -DECK.along; d <= DECK.along; d++) {
        const v = med[i + d];
        if (v !== undefined && v === v) {
          sum += v;
          cnt++;
        }
      }
      return cnt ? sum / cnt : NaN;
    });
    // the deck right across the road and its pavements, from the nearest measurement
    on ??= new Uint8Array(n * n);
    h ??= new Float32Array(n * n);
    e ??= new Float32Array(n * n).fill(Infinity);
    best ??= new Float32Array(n * n).fill(Infinity);
    for (let i = 0; i + 1 < samples.length; i++) {
      const a = samples[i]!,
        c = samples[i + 1]!;
      const ha = height[i]!,
        hc = height[i + 1]!;
      const lo = col(Math.min(a.x, c.x) - wide),
        hi = col(Math.max(a.x, c.x) + wide),
        top = row(Math.max(a.z, c.z) + wide),
        bottom = row(Math.min(a.z, c.z) - wide);
      const dx = c.x - a.x,
        dz = c.z - a.z,
        len2 = dx * dx + dz * dz || 1;
      for (let j = Math.max(0, Math.floor(top)); j <= Math.min(n - 1, Math.ceil(bottom)); j++) {
        for (let q = Math.max(0, Math.floor(lo)); q <= Math.min(n - 1, Math.ceil(hi)); q++) {
          const x = x0 + (q + 0.5) * cell,
            z = zTop - (j + 0.5) * cell;
          const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / len2));
          const d = Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t));
          const k = j * n + q;
          if (d > wide || d >= best[k]!) continue;
          best[k] = d;
          on[k] = 1;
          const v = ha === ha && hc === hc ? ha + (hc - ha) * t : ha === ha ? ha : hc;
          if (v === v) {
            h[k] = v;
            e[k] = t < 0.5 ? a.e : c.e;
          } else e[k] = Infinity;
        }
      }
    }
  }
  return on && h && e ? { on, h, e } : null;
}

function median(v: number[]): number {
  v.sort((a, b) => a - b);
  const m = v.length >> 1;
  return v.length % 2 ? v[m]! : (v[m - 1]! + v[m]!) / 2;
}

function mean(v: number[]): number {
  let s = 0;
  for (const x of v) s += x;
  return s / v.length;
}

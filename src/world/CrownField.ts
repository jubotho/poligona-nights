import { M } from '../core/math';

/** The side of a bucket of the field. */
const BUCKET = 25 * M;

/**
 * Tree crowns packed for the simulation alone: x, y (world px) and radius (m) of each in
 * one Float32Array, sorted into buckets of a dense grid. The game server holds the whole
 * city's this way (millions of crowns in some 35 MB, where objects would take ten times
 * that), to keep the people who ask for a job out from under the trees (`Anchors.open`);
 * a browser holds its streamed cells' crowns as objects in `WorldMap.crownGrid` instead.
 */
export class CrownField {
  private readonly xyr: Float32Array;
  private readonly start: Int32Array;
  private readonly x0: number;
  private readonly y0: number;
  private readonly nx: number;
  private readonly ny: number;
  /** The widest crown's radius (m): how far round a spot to look. */
  private readonly maxR: number;
  readonly count: number;

  /** `flat`: x, y, r of each crown, one after another. */
  constructor(flat: ArrayLike<number>) {
    const n = Math.floor(flat.length / 3);
    this.count = n;
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity,
      maxR = 0;
    for (let i = 0; i < n; i++) {
      const x = flat[i * 3]!,
        y = flat[i * 3 + 1]!;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (flat[i * 3 + 2]! > maxR) maxR = flat[i * 3 + 2]!;
    }
    if (!n) minX = minY = maxX = maxY = 0;
    this.x0 = minX;
    this.y0 = minY;
    this.nx = Math.max(1, Math.ceil((maxX - minX) / BUCKET) + 1);
    this.ny = Math.max(1, Math.ceil((maxY - minY) / BUCKET) + 1);
    this.maxR = maxR;
    // counted into buckets, then laid out bucket by bucket
    const cells = this.nx * this.ny;
    const start = new Int32Array(cells + 1);
    const bucket = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const b = this.bucketOf(flat[i * 3]!, flat[i * 3 + 1]!);
      bucket[i] = b;
      start[b + 1]!++;
    }
    for (let b = 0; b < cells; b++) start[b + 1]! += start[b]!;
    const fill = start.slice(0, cells);
    const xyr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const at = fill[bucket[i]!]!++ * 3;
      xyr[at] = flat[i * 3]!;
      xyr[at + 1] = flat[i * 3 + 1]!;
      xyr[at + 2] = flat[i * 3 + 2]!;
    }
    this.xyr = xyr;
    this.start = start;
  }

  private bucketOf(x: number, y: number): number {
    const bx = Math.min(this.nx - 1, Math.max(0, Math.floor((x - this.x0) / BUCKET)));
    const by = Math.min(this.ny - 1, Math.max(0, Math.floor((y - this.y0) / BUCKET)));
    return by * this.nx + bx;
  }

  /** Is (x, y) within `gap` (world px) of a crown's edge? */
  near(x: number, y: number, gap: number): boolean {
    if (!this.count) return false;
    const reach = gap + this.maxR * M;
    const bx0 = Math.floor((x - reach - this.x0) / BUCKET),
      bx1 = Math.floor((x + reach - this.x0) / BUCKET);
    const by0 = Math.floor((y - reach - this.y0) / BUCKET),
      by1 = Math.floor((y + reach - this.y0) / BUCKET);
    const xyr = this.xyr;
    for (let by = Math.max(0, by0); by <= Math.min(this.ny - 1, by1); by++) {
      for (let bx = Math.max(0, bx0); bx <= Math.min(this.nx - 1, bx1); bx++) {
        const b = by * this.nx + bx;
        for (let i = this.start[b]!; i < this.start[b + 1]!; i++) {
          const cx = xyr[i * 3]!,
            cy = xyr[i * 3 + 1]!,
            r = xyr[i * 3 + 2]! * M;
          if (Math.hypot(cx - x, cy - y) < r + gap) return true;
        }
      }
    }
    return false;
  }
}

/** Cells per chunk side: the grid is kept in square chunks, made where it is measured. */
const CHUNK = 64;

interface Chunk {
  h: Float32Array;
  /** How far off each height may be (metres); Infinity where nothing is known yet. */
  e: Float32Array;
}

/**
 * The ground of the map round the player, filled in as it is measured and then kept
 * (until the player is far from it: `forget`): a cell
 * is only rewritten by a measurement clearly better than the one it holds (from finer
 * tiles), never by a coarser one, so once a place has been seen sharply its ground
 * stays put. Pure data, no rendering; cell (i, j) spans x ∈ [i, i + 1) × cell metres,
 * z (south) likewise.
 */
export class GroundGrid {
  private chunks = new Map<number, Chunk>();
  /** Where nothing is known yet: kept at the ground last measured round the player (`TerrainMap`). */
  fallback = 0;
  /** The chunk asked for last: a car's four corners, one puff of smoke after another, are mostly in the same one. */
  private lastKey = NaN;
  private last: Chunk | null = null;

  constructor(readonly cell: number) {}

  private chunk(i: number, j: number, make: boolean): Chunk | null {
    const key = (Math.floor(i / CHUNK) + 32768) * 65536 + (Math.floor(j / CHUNK) + 32768);
    if (key === this.lastKey) return this.last;
    let c = this.chunks.get(key);
    if (!c && make) {
      c = { h: new Float32Array(CHUNK * CHUNK), e: new Float32Array(CHUNK * CHUNK).fill(Infinity) };
      this.chunks.set(key, c);
    }
    if (!c) return null;
    this.lastKey = key;
    this.last = c;
    return c;
  }

  private at(i: number, j: number): number {
    return (j - Math.floor(j / CHUNK) * CHUNK) * CHUNK + (i - Math.floor(i / CHUNK) * CHUNK);
  }

  /** Height of a cell, or NaN when it has not been measured. */
  get(i: number, j: number): number {
    const c = this.chunk(i, j, false);
    if (!c) return NaN;
    const k = this.at(i, j);
    return c.e[k] === Infinity ? NaN : c.h[k]!;
  }

  /**
   * Writes a w × w block of measurements, rows from north to south, whose north-west cell
   * is (i0, j0). A cell takes the new height only where its error is clearly smaller.
   * Returns how many cells changed.
   */
  merge(i0: number, j0: number, w: number, h: Float32Array, e: Float32Array): number {
    let changed = 0;
    for (let r = 0; r < w; r++) {
      const j = j0 + r;
      // a row crosses a chunk border every CHUNK cells: look the chunk up once per run
      for (let q = 0; q < w; ) {
        const i = i0 + q;
        const end = Math.min(w, q + CHUNK - (i - Math.floor(i / CHUNK) * CHUNK));
        // a run with nothing measured (all of a deck's image but the bridge) makes no chunk
        let any = false;
        for (let t = q; t < end && !any; t++) any = e[r * w + t]! < Infinity;
        if (!any) {
          q = end;
          continue;
        }
        const c = this.chunk(i, j, true)!;
        for (let k = this.at(i, j); q < end; q++, k++) {
          const err = e[r * w + q]!;
          if (!(err < c.e[k]! * 0.9)) continue;
          c.e[k] = err;
          c.h[k] = h[r * w + q]!;
          changed++;
        }
      }
    }
    return changed;
  }

  /**
   * Lets go of the ground further than `r` metres from a point (the player): on a map the
   * size of a city what was measured far behind would only pile up. Returns the chunks gone.
   */
  forget(x: number, z: number, r: number): number {
    const side = CHUNK * this.cell;
    let gone = 0;
    for (const key of this.chunks.keys()) {
      const ci = Math.floor(key / 65536) - 32768,
        cj = (key % 65536) - 32768;
      const dx = Math.max(ci * side - x, 0, x - (ci + 1) * side),
        dz = Math.max(cj * side - z, 0, z - (cj + 1) * side);
      if (dx * dx + dz * dz <= r * r) continue;
      this.chunks.delete(key);
      gone++;
    }
    if (gone) this.lastKey = NaN;
    return gone;
  }

  /**
   * Ground height at a point (metres), between the four nearest measured cells; `none` where none is (the fallback).
   * Asked many times a frame (every corner of every car, every puff of smoke), so it allocates nothing and looks
   * its chunk up once.
   */
  heightAt(x: number, z: number, none = this.fallback): number {
    const fi = x / this.cell - 0.5,
      fj = z / this.cell - 0.5;
    const i = Math.floor(fi),
      j = Math.floor(fj);
    const u = fi - i,
      v = fj - j;
    const a = i - Math.floor(i / CHUNK) * CHUNK,
      b = j - Math.floor(j / CHUNK) * CHUNK;
    let h00: number, h10: number, h01: number, h11: number;
    if (a < CHUNK - 1 && b < CHUNK - 1) {
      // the four cells are in one chunk, as they nearly always are
      const c = this.chunk(i, j, false);
      if (!c) return none;
      const k = b * CHUNK + a;
      h00 = c.e[k] === Infinity ? NaN : c.h[k]!;
      h10 = c.e[k + 1] === Infinity ? NaN : c.h[k + 1]!;
      h01 = c.e[k + CHUNK] === Infinity ? NaN : c.h[k + CHUNK]!;
      h11 = c.e[k + CHUNK + 1] === Infinity ? NaN : c.h[k + CHUNK + 1]!;
    } else {
      h00 = this.get(i, j);
      h10 = this.get(i + 1, j);
      h01 = this.get(i, j + 1);
      h11 = this.get(i + 1, j + 1);
    }
    let sum = 0,
      wsum = 0;
    let w = (1 - u) * (1 - v);
    if (h00 === h00 && w > 0) {
      sum += h00 * w;
      wsum += w;
    }
    w = u * (1 - v);
    if (h10 === h10 && w > 0) {
      sum += h10 * w;
      wsum += w;
    }
    w = (1 - u) * v;
    if (h01 === h01 && w > 0) {
      sum += h01 * w;
      wsum += w;
    }
    w = u * v;
    if (h11 === h11 && w > 0) {
      sum += h11 * w;
      wsum += w;
    }
    return wsum > 1e-6 ? sum / wsum : none;
  }

  /** A w × w window of heights, rows from south to north, whose south-west cell is (i0, j0). */
  window(i0: number, j0: number, w: number, out: Float32Array): Float32Array {
    for (let r = 0; r < w; r++) {
      for (let q = 0; q < w; q++) {
        const h = this.get(i0 + q, j0 - r);
        out[r * w + q] = h === h ? h : this.fallback;
      }
    }
    return out;
  }
}

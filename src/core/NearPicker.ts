import type { Vec2 } from './math';

/**
 * Picks random items near a point out of a big, fixed set (road edges, parking
 * spots): items are bucketed into coarse cells once, and a pick only looks at the
 * cells around the point. Spawning near the player then costs the same on a map
 * of any size, where picking from the whole set would almost always land far away.
 */
export class NearPicker<T> {
  private cells = new Map<number, T[]>();
  private found: T[][] = [];

  constructor(
    items: Iterable<T>,
    at: (t: T) => Vec2,
    /** Cell size in world px. */
    private readonly cell: number,
  ) {
    for (const t of items) {
      const p = at(t);
      const k = this.key(Math.floor(p.x / cell), Math.floor(p.y / cell));
      let list = this.cells.get(k);
      if (!list) this.cells.set(k, (list = []));
      list.push(t);
    }
  }

  private key(cx: number, cy: number): number {
    return (cx + 32768) * 65536 + (cy + 32768);
  }

  get empty(): boolean {
    return this.cells.size === 0;
  }

  /** Every item in the cells within `radius` of (x, y) (some may be a little further), into `out`. */
  within(x: number, y: number, radius: number, out: T[]): T[] {
    const c = this.cell;
    for (let cx = Math.floor((x - radius) / c); cx <= Math.floor((x + radius) / c); cx++) {
      for (let cy = Math.floor((y - radius) / c); cy <= Math.floor((y + radius) / c); cy++) {
        const list = this.cells.get(this.key(cx, cy));
        if (list) for (const t of list) out.push(t);
      }
    }
    return out;
  }

  /** A random item from the cells within `radius` of (x, y), every item equally likely; null when there are none. */
  pick(x: number, y: number, radius: number, r: () => number = Math.random): T | null {
    const c = this.cell;
    const found = this.found;
    found.length = 0;
    let total = 0;
    for (let cx = Math.floor((x - radius) / c); cx <= Math.floor((x + radius) / c); cx++) {
      for (let cy = Math.floor((y - radius) / c); cy <= Math.floor((y + radius) / c); cy++) {
        const list = this.cells.get(this.key(cx, cy));
        if (!list) continue;
        found.push(list);
        total += list.length;
      }
    }
    if (total === 0) return null;
    let i = Math.floor(r() * total);
    for (const list of found) {
      if (i < list.length) return list[i]!;
      i -= list.length;
    }
    return null;
  }
}

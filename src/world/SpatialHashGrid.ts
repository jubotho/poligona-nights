/**
 * A cell: its items are `items[0 .. n)`, each with its record beside it in `held` (so a
 * query looks nothing up for an item it meets); a cell of an older `gen` than its grid's is empty.
 */
interface Cell<T> {
  items: T[];
  held: Held[];
  n: number;
  gen: number;
}

/** An item as the grid holds it: the cells it lies in, when it was last found by a query, and in which `gen` it was put in. */
interface Held {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  stamp: number;
  gen: number;
}

/** After this many `clear`s the grid lets go of the cells and items that were not put in again since the last. */
const SWEEP_EVERY = 600;

/**
 * Uniform spatial hash used as the broad phase for collisions, ray casts and
 * frustum culling. Items are stored by AABB and may span several cells.
 *
 * The grids of what moves are emptied and filled again every step (`Game.rebuildGrids`),
 * so that costs no memory: `clear` only starts a new generation, and the cells and the
 * records of the items are used again by the next `insert`s. (Emptied for real and filled
 * anew, the grids left megabytes a second behind for the collector, whose full run stops
 * the whole world.) What is no longer put in is let go of now and then (`SWEEP_EVERY`).
 */
export class SpatialHashGrid<T> {
  readonly cellSize: number;
  private readonly inv: number;
  private cells = new Map<number, Cell<T>>();
  private held = new Map<T, Held>();
  private stamp = 0;
  private gen = 0;
  private count = 0;
  private clears = 0;

  constructor(cellSize: number) {
    if (!(cellSize > 0)) throw new Error('cellSize must be positive');
    this.cellSize = cellSize;
    this.inv = 1 / cellSize;
  }

  get size(): number {
    return this.count;
  }

  private key(cx: number, cy: number): number {
    // 16 bits per axis is plenty: ±32768 cells
    return (cx + 32768) * 65536 + (cy + 32768);
  }

  insert(item: T, minX: number, minY: number, maxX: number, maxY: number): void {
    const gen = this.gen;
    let h = this.held.get(item);
    if (h && h.gen === gen) this.take(item, h);
    const x0 = Math.floor(minX * this.inv),
      y0 = Math.floor(minY * this.inv);
    const x1 = Math.floor(maxX * this.inv),
      y1 = Math.floor(maxY * this.inv);
    if (!h) this.held.set(item, (h = { x0, y0, x1, y1, stamp: 0, gen }));
    else {
      h.x0 = x0;
      h.y0 = y0;
      h.x1 = x1;
      h.y1 = y1;
      h.gen = gen;
    }
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const k = this.key(cx, cy);
        let cell = this.cells.get(k);
        if (!cell) this.cells.set(k, (cell = { items: [], held: [], n: 0, gen }));
        else if (cell.gen !== gen) {
          cell.gen = gen;
          cell.n = 0;
        }
        cell.items[cell.n] = item;
        cell.held[cell.n++] = h;
      }
    }
    this.count++;
  }

  /** Out of its cells (it is in the grid, in this generation). */
  private take(item: T, h: Held): void {
    const gen = this.gen;
    for (let cx = h.x0; cx <= h.x1; cx++) {
      for (let cy = h.y0; cy <= h.y1; cy++) {
        const k = this.key(cx, cy);
        const cell = this.cells.get(k);
        if (!cell || cell.gen !== gen) continue;
        const i = cell.items.lastIndexOf(item, cell.n - 1);
        if (i >= 0) {
          cell.items[i] = cell.items[cell.n - 1] as T;
          cell.held[i] = cell.held[cell.n - 1] as Held;
          cell.items.length = cell.held.length = --cell.n;
        }
        if (cell.n === 0) this.cells.delete(k);
      }
    }
    this.count--;
  }

  remove(item: T): boolean {
    const h = this.held.get(item);
    if (!h) return false;
    this.held.delete(item);
    if (h.gen !== this.gen) return false;
    this.take(item, h);
    return true;
  }

  update(item: T, minX: number, minY: number, maxX: number, maxY: number): void {
    this.insert(item, minX, minY, maxX, maxY);
  }

  clear(): void {
    // what was not put in again since the last sweep is let go: cells nobody stands in any more, items that are gone
    if (++this.clears % SWEEP_EVERY === 0) {
      const gen = this.gen;
      for (const [k, cell] of this.cells) {
        if (cell.gen !== gen) this.cells.delete(k);
        else if (cell.items.length > cell.n) cell.items.length = cell.held.length = cell.n;
      }
      for (const [item, h] of this.held) if (h.gen !== gen) this.held.delete(item);
    }
    this.gen++;
    this.count = 0;
  }

  /** Collect every item whose cells overlap the rectangle (each item once). */
  query(minX: number, minY: number, maxX: number, maxY: number, out: T[] = []): T[] {
    const stamp = ++this.stamp;
    const gen = this.gen;
    const x0 = Math.floor(minX * this.inv),
      y0 = Math.floor(minY * this.inv);
    const x1 = Math.floor(maxX * this.inv),
      y1 = Math.floor(maxY * this.inv);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const cell = this.cells.get(this.key(cx, cy));
        if (!cell || cell.gen !== gen) continue;
        const items = cell.items,
          held = cell.held;
        for (let i = 0, n = cell.n; i < n; i++) {
          const h = held[i] as Held;
          if (h.stamp === stamp) continue;
          h.stamp = stamp;
          out.push(items[i] as T);
        }
      }
    }
    return out;
  }

  queryRadius(x: number, y: number, r: number, out: T[] = []): T[] {
    return this.query(x - r, y - r, x + r, y + r, out);
  }
}

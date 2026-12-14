/**
 * Uniform spatial hash used as the broad phase for collisions, ray casts and
 * frustum culling. Items are stored by AABB and may span several cells.
 */
export class SpatialHashGrid<T> {
  readonly cellSize: number;
  private readonly inv: number;
  private cells = new Map<number, T[]>();
  private itemCells = new Map<T, number[]>();
  private stamps = new Map<T, number>();
  private stamp = 0;

  constructor(cellSize: number) {
    if (!(cellSize > 0)) throw new Error('cellSize must be positive');
    this.cellSize = cellSize;
    this.inv = 1 / cellSize;
  }

  get size(): number {
    return this.itemCells.size;
  }

  private key(cx: number, cy: number): number {
    // 16 bits per axis is plenty: ±32768 cells
    return (cx + 32768) * 65536 + (cy + 32768);
  }

  insert(item: T, minX: number, minY: number, maxX: number, maxY: number): void {
    if (this.itemCells.has(item)) this.remove(item);
    const x0 = Math.floor(minX * this.inv),
      y0 = Math.floor(minY * this.inv);
    const x1 = Math.floor(maxX * this.inv),
      y1 = Math.floor(maxY * this.inv);
    const keys: number[] = [];
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const k = this.key(cx, cy);
        let cell = this.cells.get(k);
        if (!cell) this.cells.set(k, (cell = []));
        cell.push(item);
        keys.push(k);
      }
    }
    this.itemCells.set(item, keys);
  }

  remove(item: T): boolean {
    const keys = this.itemCells.get(item);
    if (!keys) return false;
    for (const k of keys) {
      const cell = this.cells.get(k);
      if (!cell) continue;
      const i = cell.indexOf(item);
      if (i >= 0) {
        cell[i] = cell[cell.length - 1] as T;
        cell.pop();
      }
      if (cell.length === 0) this.cells.delete(k);
    }
    this.itemCells.delete(item);
    this.stamps.delete(item);
    return true;
  }

  update(item: T, minX: number, minY: number, maxX: number, maxY: number): void {
    this.insert(item, minX, minY, maxX, maxY);
  }

  clear(): void {
    this.cells.clear();
    this.itemCells.clear();
    this.stamps.clear();
  }

  /** Collect every item whose cells overlap the rectangle (each item once). */
  query(minX: number, minY: number, maxX: number, maxY: number, out: T[] = []): T[] {
    const stamp = ++this.stamp;
    const x0 = Math.floor(minX * this.inv),
      y0 = Math.floor(minY * this.inv);
    const x1 = Math.floor(maxX * this.inv),
      y1 = Math.floor(maxY * this.inv);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const cell = this.cells.get(this.key(cx, cy));
        if (!cell) continue;
        for (let i = 0; i < cell.length; i++) {
          const it = cell[i] as T;
          if (this.stamps.get(it) === stamp) continue;
          this.stamps.set(it, stamp);
          out.push(it);
        }
      }
    }
    return out;
  }

  queryRadius(x: number, y: number, r: number, out: T[] = []): T[] {
    return this.query(x - r, y - r, x + r, y + r, out);
  }
}

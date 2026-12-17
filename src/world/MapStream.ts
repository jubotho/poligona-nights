import { M } from '../core/math';
import { cellKey, decodeCell } from './MapData';
import type { CellRows, MapIndex } from './MapData';
import type { WorldMap } from './WorldMap';

/** How much of the map is held round a point (`MAP_CELLS` in src/data/map.ts), in metres. */
export interface StreamConfig {
  hold: number;
  release: number;
  /** Cells asked for at once, and cells put into the world in one go. */
  parallel: number;
  perFrame: number;
  /** Metres round the player within which a missing cell makes the map `settling` (none: never). */
  ground?: number;
}

/** Updates before a cell that could not be had is asked for again (a few seconds of frames). */
const RETRY_AFTER = 240;

/**
 * Keeps a streamed `WorldMap` holding the cells round a point that moves (the player):
 * asks for the ones coming into reach, nearest first, gives them to the world a few at a
 * time, and lets go of the ones left behind. A browser in the shared world runs one
 * (`main.ts`); how a cell is fetched is the caller's (`MapLoader`).
 */
export class MapStream {
  private readonly size: number;
  private readonly known: Set<string>;
  private readonly at = new Map<string, [number, number]>();
  private readonly loading = new Set<string>();
  private readonly arrived = new Map<string, CellRows>();
  /** Cells that could not be had, and the update they may be asked for again at. */
  private readonly failed = new Map<string, number>();
  private readonly want: string[] = [];
  private ticks = 0;

  constructor(
    private readonly world: WorldMap,
    index: Pick<MapIndex, 'cell' | 'cells'>,
    private readonly load: (key: string) => Promise<CellRows | null>,
    private readonly cfg: StreamConfig,
  ) {
    this.size = index.cell * M;
    this.known = new Set(index.cells);
    for (const key of index.cells) {
      const [cx, cy] = key.split('_').map(Number) as [number, number];
      this.at.set(key, [cx, cy]);
    }
  }

  /** Cells asked for and not yet in the world. */
  get pending(): number {
    return this.loading.size + this.arrived.size;
  }

  /** How far a cell is from a point (world px): 0 inside it. */
  private dist(key: string, x: number, y: number): number {
    const c = this.at.get(key);
    if (!c) return Infinity;
    const dx = Math.max(c[0] * this.size - x, 0, x - (c[0] + 1) * this.size),
      dy = Math.max(c[1] * this.size - y, 0, y - (c[1] + 1) * this.size);
    return Math.hypot(dx, dy);
  }

  /** The map's cells within `r` px of a point, nearest first (into `this.want`). */
  private wanted(x: number, y: number, r: number): string[] {
    const want = this.want;
    want.length = 0;
    const s = this.size;
    for (let cx = Math.floor((x - r) / s); cx <= Math.floor((x + r) / s); cx++) {
      for (let cy = Math.floor((y - r) / s); cy <= Math.floor((y + r) / s); cy++) {
        const key = cellKey(cx, cy);
        if (this.known.has(key) && this.dist(key, x, y) <= r) want.push(key);
      }
    }
    return want.sort((a, b) => this.dist(a, x, y) - this.dist(b, x, y));
  }

  /** Everything within reach of the point is in the world. */
  ready(x: number, y: number): boolean {
    for (const key of this.wanted(x, y, this.cfg.hold * M)) if (!this.world.hasCell(key)) return false;
    return true;
  }

  /** Once a frame, with where the player is (world px). */
  update(x: number, y: number): void {
    const { world, cfg } = this;
    this.ticks++;
    const want = this.wanted(x, y, cfg.hold * M);
    const release = cfg.release * M;
    // a cell that came too late for where the player now is, is let go at once
    for (const key of this.arrived.keys()) if (this.dist(key, x, y) > release) this.arrived.delete(key);
    // what has come goes into the world, nearest first, a few a frame (each costs a moment);
    // then what came after the player turned away from it, which is still within what is kept
    let given = 0;
    for (const key of want) {
      if (given >= cfg.perFrame) break;
      const rows = this.arrived.get(key);
      if (!rows) continue;
      this.arrived.delete(key);
      world.addCell(key, decodeCell(rows));
      given++;
    }
    for (const [key, rows] of this.arrived) {
      if (given >= cfg.perFrame) break;
      this.arrived.delete(key);
      world.addCell(key, decodeCell(rows));
      given++;
    }
    // (`want` is nearest first)
    const ground = (cfg.ground ?? 0) * M;
    world.settling = want.some((key) => !world.hasCell(key) && this.dist(key, x, y) <= ground);
    for (const key of want) {
      if (this.loading.size >= cfg.parallel) break;
      if (world.hasCell(key) || this.loading.has(key) || this.arrived.has(key) || (this.failed.get(key) ?? 0) > this.ticks) continue;
      this.ask(key);
    }
    // what is left behind goes, one a frame
    for (const key of world.cellKeys) {
      if (this.dist(key, x, y) <= release) continue;
      world.removeCell(key);
      break;
    }
  }

  private ask(key: string): void {
    this.loading.add(key);
    this.load(key)
      .catch(() => null)
      .then((rows) => {
        this.loading.delete(key);
        if (rows) this.arrived.set(key, rows);
        else this.failed.set(key, this.ticks + RETRY_AFTER);
      });
  }

  /**
   * Resolves once everything within reach of the point is in the world (the start of a
   * game); `wait` gives the loads a moment between tries. Gives up after `tries` and
   * plays on with what there is: the rest comes as it can.
   */
  async settle(x: number, y: number, wait: () => Promise<void>, tries = 600): Promise<boolean> {
    for (let i = 0; i < tries; i++) {
      this.update(x, y);
      if (this.ready(x, y)) return true;
      await wait();
    }
    return false;
  }
}

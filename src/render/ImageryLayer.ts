import type { AABB } from '../core/math';
import { ImageryGrid } from '../world/Imagery';
import type { ImageryLevel, ImageryManifest } from '../world/Imagery';

const IDLE = 0,
  QUEUED = 1,
  LOADING = 2,
  READY = 3,
  FAILED = 4;

export interface ImageryTile {
  z: number;
  x: number;
  y: number;
  state: number;
  bmp: ImageBitmap | null;
  /** Frame it was last asked for (drives load priority and eviction). */
  used: number;
  /** One of the coarse tiles loaded up front and never let go: the instant fallback. */
  keep: boolean;
  /** Loads that failed on the way (not a 404) since it last loaded, and the frame it may be asked for again. */
  tries: number;
  retryAt: number;
}

/**
 * Tiles on their way at once. Every load goes through this, the up-front ones too: a city
 * asked for all at once (thousands) and the browser refused most of them, and with them
 * whatever else the page asked for then (ERR_INSUFFICIENT_RESOURCES).
 */
export const MAX_PARALLEL = 6;
const MAX_READY = 420;
/**
 * The coarsest levels are loaded up front and kept, as an instant fallback, while all of
 * them together are at most this many tiles (a district's two coarsest: about a hundred).
 * A city's are thousands: there they load only when a view asks, as every other level.
 */
export const PREFETCH_MAX = 128;
/** Frames to wait before asking again for a tile that would not load, twice as long each time, at most `RETRY_MOST`. */
const RETRY_FIRST = 120;
const RETRY_MOST = 3600;

/**
 * Streams the baked aerial imagery: tiles are decoded off the main thread the
 * first time a view needs them, coarse levels stand in while fine ones load,
 * and tiles nobody has looked at for a while are released again. A tile the
 * server does not have (404) is never asked for again; one that failed on the
 * way (a dropped line, a busy browser) is, a while later.
 */
export class ImageryLayer {
  readonly grid: ImageryGrid;
  private tiles = new Map<number, ImageryTile>();
  private queue: ImageryTile[] = [];
  /** The kept coarse tiles still to load, coarsest first: started only when no view waits for a tile. */
  private prefetch: ImageryTile[] = [];
  private loading = 0;
  private readyCount = 0;
  private frame = 0;
  private at: AABB = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  /** Called whenever a tile finishes decoding (the 3D renderer repaints its ground from this). */
  onTile: ((t: ImageryTile) => void) | null = null;

  constructor(
    manifest: ImageryManifest,
    private readonly baseUrl: string,
  ) {
    this.grid = new ImageryGrid(manifest);
    let count = 0;
    for (const level of this.grid.levels) {
      count += level.cols * level.rows;
      if (count > PREFETCH_MAX) break;
      for (let y = level.range.y0; y <= level.range.y1; y++) {
        for (let x = level.range.x0; x <= level.range.x1; x++) {
          const t = this.tile(level.z, x, y);
          t.keep = true;
          this.prefetch.push(t);
        }
      }
    }
    this.prefetch.reverse(); // popped from the end: coarsest first
  }

  private key(z: number, x: number, y: number): number {
    return (z * 4194304 + x) * 4194304 + y;
  }

  private tile(z: number, x: number, y: number): ImageryTile {
    const k = this.key(z, x, y);
    let t = this.tiles.get(k);
    if (!t) this.tiles.set(k, (t = { z, x, y, state: IDLE, bmp: null, used: this.frame, keep: false, tries: 0, retryAt: 0 }));
    return t;
  }

  /** The decoded tile, or null while it is on its way (asking counts as a request). */
  request(z: number, x: number, y: number): ImageryTile | null {
    const t = this.tile(z, x, y);
    t.used = this.frame;
    if (t.state === READY) return t;
    if (t.state === IDLE && this.frame >= t.retryAt) {
      t.state = QUEUED;
      this.queue.push(t);
    }
    return null;
  }

  /** Tiles on their way now (never more than `MAX_PARALLEL`). */
  get inFlight(): number {
    return this.loading;
  }

  private peek(z: number, x: number, y: number): ImageryTile | null {
    const t = this.tiles.get(this.key(z, x, y));
    if (!t || t.state !== READY) return null;
    t.used = this.frame;
    return t;
  }

  private start(t: ImageryTile): void {
    t.state = LOADING;
    this.loading++;
    void this.load(t).finally(() => this.loading--);
  }

  private async load(t: ImageryTile): Promise<void> {
    let blob: Blob;
    try {
      const res = await fetch(`${this.baseUrl}imagery/${t.z}/${t.x}_${t.y}.jpg`);
      if (res.status === 404) {
        t.state = FAILED; // the photos have a hole here: the coarser tile stands in for good
        return;
      }
      if (!res.ok) throw new Error(String(res.status));
      blob = await res.blob();
    } catch {
      // a dropped line, a browser too busy, a server starting again: ask later
      t.tries++;
      t.retryAt = this.frame + Math.min(RETRY_MOST, RETRY_FIRST * 2 ** (t.tries - 1));
      t.state = IDLE;
      if (t.keep) this.prefetch.unshift(t);
      return;
    }
    try {
      t.bmp = await createImageBitmap(blob);
    } catch {
      t.state = FAILED; // a broken file: asking again brings the same
      return;
    }
    t.state = READY;
    t.tries = 0;
    this.readyCount++;
    this.onTile?.(t);
  }

  /**
   * Once per rendered frame: start queued loads (newest requests first), then the kept
   * coarse tiles while no view waits for one, and trim the cache.
   */
  beginFrame(): void {
    this.frame++;
    while (this.loading < MAX_PARALLEL && this.queue.length > 0) {
      const t = this.queue.pop()!;
      if (t.state !== QUEUED) continue;
      if (t.used < this.frame - 30) {
        t.state = IDLE; // nobody wants it any more
        continue;
      }
      this.start(t);
    }
    while (this.loading < MAX_PARALLEL && this.queue.length === 0 && this.prefetch.length > 0) {
      const t = this.prefetch[this.prefetch.length - 1]!;
      if (t.state !== IDLE) {
        this.prefetch.pop(); // a view asked for it first
        continue;
      }
      if (this.frame < t.retryAt) break;
      this.prefetch.pop();
      this.start(t);
    }
    if (this.queue.length > 600) {
      for (const t of this.queue.splice(0, 300)) if (t.state === QUEUED) t.state = IDLE;
    }
    if (this.readyCount > MAX_READY && this.frame % 120 === 0) this.evict();
  }

  private evict(): void {
    const old: ImageryTile[] = [];
    for (const t of this.tiles.values()) if (t.state === READY && !t.keep && t.used < this.frame - 600) old.push(t);
    old.sort((a, b) => a.used - b.used);
    for (const t of old) {
      if (this.readyCount <= MAX_READY * 0.75) break;
      t.bmp?.close();
      t.bmp = null;
      t.state = IDLE;
      this.readyCount--;
    }
  }

  /** True once every tile the view needs at this scale has been decoded. */
  settled(view: AABB, screenPxPerWorldPx: number): boolean {
    const level = this.grid.pickLevel(screenPxPerWorldPx);
    const cov = this.grid.cover(level, view);
    if (!cov) return true;
    for (let r = cov.r0; r <= cov.r1; r++) {
      for (let c = cov.c0; c <= cov.c1; c++) if (!this.request(level.z, level.range.x0 + c, level.range.y0 + r)) return false;
    }
    return true;
  }

  /**
   * Paint the imagery covering `view` in world coordinates. `dx, dy` slide the
   * picture (used to pull a leaning rooftop back over its footprint).
   */
  draw(ctx: CanvasRenderingContext2D, view: AABB, screenPxPerWorldPx: number, dx = 0, dy = 0): void {
    const level = this.grid.pickLevel(screenPxPerWorldPx);
    const src: AABB = dx === 0 && dy === 0 ? view : { minX: view.minX - dx, minY: view.minY - dy, maxX: view.maxX - dx, maxY: view.maxY - dy };
    const cov = this.grid.cover(level, src);
    if (!cov) return;
    // neighbours overlap by a hair so no seams show under fractional transforms
    const pad = 0.75 / screenPxPerWorldPx;
    const prev = ctx.imageSmoothingQuality;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const at = this.at;
    for (let r = cov.r0; r <= cov.r1; r++) {
      for (let c = cov.c0; c <= cov.c1; c++) {
        const { minX: x0, minY: y0, maxX: x1, maxY: y1 } = this.grid.rect(level, c, r, at);
        if (y1 <= src.minY || y0 >= src.maxY || x1 <= src.minX || x0 >= src.maxX) continue;
        const tx = level.range.x0 + c,
          ty = level.range.y0 + r;
        const t = this.request(level.z, tx, ty);
        if (t) ctx.drawImage(t.bmp!, x0 + dx, y0 + dy, x1 - x0 + pad, y1 - y0 + pad);
        else this.drawFallback(ctx, level, tx, ty, x0 + dx, y0 + dy, x1 - x0 + pad, y1 - y0 + pad);
      }
    }
    ctx.imageSmoothingQuality = prev;
  }

  /** While a tile loads, show the matching piece of the nearest coarser tile that is ready. */
  private drawFallback(ctx: CanvasRenderingContext2D, level: ImageryLevel, tx: number, ty: number, x: number, y: number, w: number, h: number): void {
    const size = this.grid.tileSize;
    for (let dz = 1; dz <= 6; dz++) {
      const az = level.z - dz;
      if (!this.grid.level(az)) return;
      const ax = tx >> dz,
        ay = ty >> dz;
      // ask for the direct parent too, so zooming out never waits on the fine level
      const a = dz === 1 ? this.request(az, ax, ay) : this.peek(az, ax, ay);
      if (!a) continue;
      const n = 2 ** dz;
      const s = size / n;
      ctx.drawImage(a.bmp!, (tx - ax * n) * s, (ty - ay * n) * s, s, s, x, y, w, h);
      return;
    }
  }
}

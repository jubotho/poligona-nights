import * as THREE from 'three';
import type { AABB, Vec2 } from '../../core/math';
import { S } from './util';

/**
 * Streams the 3D world in square cells, so a big map costs what the camera sees:
 * cells under the view are built at once (nothing pops in on screen), a ring
 * around it a few per frame (ready before the camera gets there), and cells far
 * behind are taken down again. Each layer (ground, buildings, trees, lamps)
 * brings its own builder; the data stays whole, only its 3D meshes come and go.
 */

/** Cell size in metres. */
export const CELL = 200;

const key = (cx: number, cz: number): number => (cx + 32768) * 65536 + (cz + 32768);
/** The cell holding a point given in world px. */
export const cellKeyAt = (x: number, y: number): number => key(Math.floor((x * S) / CELL), Math.floor((y * S) / CELL));

/** Sorts items into cells by a world-px position; done once, the lists are plain data. */
export function bucketByCell<T>(items: Iterable<T>, at: (t: T) => Vec2): Map<number, T[]> {
  const out = new Map<number, T[]>();
  for (const t of items) {
    const p = at(t);
    const k = cellKeyAt(p.x, p.y);
    let list = out.get(k);
    if (!list) out.set(k, (list = []));
    list.push(t);
  }
  return out;
}

/**
 * Cuts a polyline (world px) where it crosses from one cell into another; each
 * segment goes to the cell of its midpoint and neighbouring pieces share their end point.
 */
export function splitByCell(pts: readonly Vec2[], emit: (cell: number, piece: Vec2[]) => void): void {
  let piece: Vec2[] = [];
  let cur = -1;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!,
      b = pts[i + 1]!;
    const k = cellKeyAt((a.x + b.x) / 2, (a.y + b.y) / 2);
    if (k !== cur) {
      if (piece.length > 1) emit(cur, piece);
      piece = [a];
      cur = k;
    }
    piece.push(b);
  }
  if (piece.length > 1) emit(cur, piece);
}

/** Frees the geometry under an object; shared geometry (userData.shared) and materials are the layer's. */
export function disposeGeometry(o: THREE.Object3D): void {
  o.traverse((m) => {
    const g = (m as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    if (g && !g.userData.shared) g.dispose();
  });
}

export interface StreamOptions {
  /** Metres around the view that are built ahead, a few cells per frame. */
  margin: number;
  /** Metres around the view beyond which built cells are taken down. */
  keep: number;
  /** Ahead-of-time cells built per frame. */
  perFrame: number;
  /**
   * Milliseconds of building per frame. Cells on screen are built nearest first until
   * it is spent (at least one per frame), so a jump across the map (respawn, a new
   * game) fills in over a few frames instead of freezing one.
   */
  budget: number;
}

const DEFAULTS: StreamOptions = { margin: 160, keep: 360, perFrame: 2, budget: 4 };

export class CellStreamer {
  private loaded = new Map<number, THREE.Object3D | null>();
  private wanted: { k: number; d: number; cx: number; cz: number }[] = [];
  private readonly opts: StreamOptions;

  constructor(
    private readonly parent: THREE.Object3D,
    /** Builds one cell from its rectangle in world px; null when the cell is empty. */
    private readonly build: (cell: number, rect: AABB) => THREE.Object3D | null,
    /** Takes a cell down (default: free its geometry). */
    private readonly drop: (cell: number, o: THREE.Object3D) => void = (_c, o) => disposeGeometry(o),
    opts: Partial<StreamOptions> = {},
  ) {
    this.opts = { ...DEFAULTS, ...opts };
  }

  get count(): number {
    return this.loaded.size;
  }

  /** `view`: what the camera sees on the ground, in metres. */
  update(view: AABB): void {
    const { margin, keep, perFrame } = this.opts;
    // (perFrame and budget both bound the work of one frame)
    const x0 = Math.floor((view.minX - margin) / CELL),
      x1 = Math.floor((view.maxX + margin) / CELL),
      z0 = Math.floor((view.minY - margin) / CELL),
      z1 = Math.floor((view.maxY + margin) / CELL);
    const midX = (view.minX + view.maxX) / 2,
      midZ = (view.minY + view.maxY) / 2;
    const wanted = this.wanted;
    wanted.length = 0;
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const k = key(cx, cz);
        if (this.loaded.has(k)) continue;
        // distance from the cell to the view: 0 when they overlap
        const dx = Math.max(cx * CELL - view.maxX, 0, view.minX - (cx + 1) * CELL),
          dz = Math.max(cz * CELL - view.maxY, 0, view.minY - (cz + 1) * CELL);
        wanted.push({ k, d: Math.hypot(dx, dz) * 1e4 + Math.hypot((cx + 0.5) * CELL - midX, (cz + 0.5) * CELL - midZ), cx, cz });
      }
    }
    wanted.sort((a, b) => a.d - b.d);
    let ahead = 0;
    const t0 = performance.now();
    for (const w of wanted) {
      const onScreen = w.d < 1e4;
      if (!onScreen && ahead++ >= perFrame) break;
      if (w !== wanted[0] && performance.now() - t0 > this.opts.budget) break;
      const px = CELL / S;
      const obj = this.build(w.k, { minX: w.cx * px, minY: w.cz * px, maxX: (w.cx + 1) * px, maxY: (w.cz + 1) * px });
      if (obj) this.parent.add(obj);
      this.loaded.set(w.k, obj);
    }
    // take down what is well behind
    for (const [k, obj] of this.loaded) {
      const cx = Math.floor(k / 65536) - 32768,
        cz = (k % 65536) - 32768;
      const dx = Math.max(cx * CELL - view.maxX, 0, view.minX - (cx + 1) * CELL),
        dz = Math.max(cz * CELL - view.maxY, 0, view.minY - (cz + 1) * CELL);
      if (Math.hypot(dx, dz) <= keep) continue;
      if (obj) {
        this.parent.remove(obj);
        this.drop(k, obj);
      }
      this.loaded.delete(k);
    }
  }
}

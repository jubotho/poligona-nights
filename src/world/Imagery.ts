import { M } from '../core/math';
import type { AABB } from '../core/math';
import { MAP_CENTER, project } from './GeoProjection';
import type { WorldExtras } from './WorldMap';

/** Inclusive range of slippy-map tiles baked for one zoom level. */
export interface TileRange {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** `public/imagery/manifest.json`, written by `npm run fetch-imagery`. */
export interface ImageryManifest {
  version: number;
  source: string;
  attribution: string;
  tileSize: number;
  levels: Record<string, TileRange>;
  /** Metres to shift the imagery east / south so it lines up with the street data. */
  offset?: [number, number];
  /** Metres a rooftop appears displaced east / south per metre of building height. */
  lean?: [number, number];
}

/** `public/imagery/canopy.json`: tree crowns found in the imagery, as [lat, lon, radius m]. */
export interface CanopyData {
  trees: [number, number, number][];
}

/** `public/imagery/cars.json`: parked cars found in the imagery, as [lat, lon, heading° clockwise from north]. */
export interface PhotoCarsData {
  cars: [number, number, number][];
}

/** The parked cars and tree crowns found in the photos, where they stand on the map: what a map is built with. */
export function photoExtras(cars: PhotoCarsData | null, canopy: CanopyData | null): Pick<WorldExtras, 'photoCars' | 'crowns'> {
  return {
    // heading clockwise from north → angle from east, y south
    photoCars: cars?.cars?.map(([lat, lon, h]) => ({ ...project(lat, lon), angle: ((h - 90) * Math.PI) / 180 })),
    crowns: canopy?.trees?.map(([lat, lon, r]) => ({ ...project(lat, lon), r })),
  };
}

const DEG = Math.PI / 180;
/** Web-Mercator tile edge → degrees. */
export const tileLon = (x: number, z: number): number => (x / 2 ** z) * 360 - 180;
export const tileLat = (y: number, z: number): number => Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) / DEG;

export interface ImageryLevel {
  z: number;
  range: TileRange;
  cols: number;
  rows: number;
  /**
   * World x of every tile column edge (cols + 1 entries) and world y of every row edge, as
   * they run through the map centre: good for finding the tiles under a view. Where one
   * tile really lies: `ImageryGrid.rect`.
   */
  colX: Float64Array;
  rowY: Float64Array;
  /** World pixels covered by one imagery texel. */
  texel: number;
}

/**
 * Where every baked imagery tile sits in world space. Pure maths, no DOM: the
 * renderers ask it which tiles cover a view and at which level of detail.
 */
export class ImageryGrid {
  readonly levels: ImageryLevel[] = [];
  readonly attribution: string;
  readonly tileSize: number;
  /** World pixels a rooftop is displaced in the imagery per metre of height. */
  readonly leanX: number;
  readonly leanY: number;
  private readonly ox: number;
  private readonly oy: number;

  constructor(manifest: ImageryManifest) {
    this.attribution = manifest.attribution;
    this.tileSize = manifest.tileSize;
    const ox = (this.ox = (manifest.offset?.[0] ?? 0) * M),
      oy = (this.oy = (manifest.offset?.[1] ?? 0) * M);
    this.leanX = (manifest.lean?.[0] ?? 0) * M;
    this.leanY = (manifest.lean?.[1] ?? 0) * M;
    for (const key of Object.keys(manifest.levels)) {
      const z = Number(key);
      const range = manifest.levels[key]!;
      const cols = range.x1 - range.x0 + 1,
        rows = range.y1 - range.y0 + 1;
      const colX = new Float64Array(cols + 1),
        rowY = new Float64Array(rows + 1);
      for (let i = 0; i <= cols; i++) colX[i] = project(MAP_CENTER.lat, tileLon(range.x0 + i, z)).x + ox;
      for (let j = 0; j <= rows; j++) rowY[j] = project(tileLat(range.y0 + j, z), MAP_CENTER.lon).y + oy;
      this.levels.push({ z, range, cols, rows, colX, rowY, texel: (colX[cols]! - colX[0]!) / (cols * manifest.tileSize) });
    }
    this.levels.sort((a, b) => a.z - b.z);
  }

  get coarsest(): ImageryLevel {
    return this.levels[0]!;
  }
  get finest(): ImageryLevel {
    return this.levels[this.levels.length - 1]!;
  }

  level(z: number): ImageryLevel | null {
    for (const l of this.levels) if (l.z === z) return l;
    return null;
  }

  /** Coarsest level that still gives about one texel per screen pixel at this scale. */
  pickLevel(screenPxPerWorldPx: number): ImageryLevel {
    for (const l of this.levels) if (l.texel * screenPxPerWorldPx <= 1.5) return l;
    return this.finest;
  }

  /** Tile index range (level-local, inclusive) overlapping a world rectangle; null when outside. */
  cover(level: ImageryLevel, view: AABB): { c0: number; c1: number; r0: number; r1: number } | null {
    const { colX, rowY, cols, rows } = level;
    if (view.maxX <= colX[0]! || view.minX >= colX[cols]! || view.maxY <= rowY[0]! || view.minY >= rowY[rows]!) return null;
    const w = (colX[cols]! - colX[0]!) / cols,
      h = (rowY[rows]! - rowY[0]!) / rows;
    // rows are very slightly uneven (Mercator) and the flat map bends rows and columns a
    // little away from the centre, so widen by one and let the caller test edges (`rect`)
    const c0 = Math.max(0, Math.floor((view.minX - colX[0]!) / w) - 1),
      c1 = Math.min(cols - 1, Math.floor((view.maxX - colX[0]!) / w) + 1),
      r0 = Math.max(0, Math.floor((view.minY - rowY[0]!) / h) - 1),
      r1 = Math.min(rows - 1, Math.floor((view.maxY - rowY[0]!) / h) + 1);
    return { c0, c1, r0, r1 };
  }

  /**
   * Where the tile in column `c`, row `r` of a level lies on the flat map (into `out`). The
   * map is the plane touching the Earth at its centre, so away from the centre a tile is
   * not exactly where its row and column cross: by half a metre at the edge of the
   * district, by many metres across a city. Neighbours in a row share their edge.
   */
  rect(level: ImageryLevel, c: number, r: number, out: AABB): AABB {
    const z = level.z;
    const west = tileLon(level.range.x0 + c, z),
      east = tileLon(level.range.x0 + c + 1, z),
      north = tileLat(level.range.y0 + r, z),
      south = tileLat(level.range.y0 + r + 1, z);
    const nw = project(north, west),
      ne = project(north, east),
      sw = project(south, west),
      se = project(south, east);
    out.minX = (nw.x + sw.x) / 2 + this.ox;
    out.maxX = (ne.x + se.x) / 2 + this.ox;
    out.minY = (nw.y + ne.y) / 2 + this.oy;
    out.maxY = (sw.y + se.y) / 2 + this.oy;
    return out;
  }

  /** Full world rectangle covered by the imagery. */
  get bounds(): AABB {
    const l = this.finest;
    return { minX: l.colX[0]!, minY: l.rowY[0]!, maxX: l.colX[l.cols]!, maxY: l.rowY[l.rows]! };
  }
}

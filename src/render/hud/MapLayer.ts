import type { AABB, Vec2 } from '../../core/math';
import type { OverviewRoad } from '../../world/MapData';
import type { Building, LandArea, Road } from '../../world/OsmParser';
import type { WorldMap } from '../../world/WorldMap';
import type { ImageryLayer } from '../ImageryLayer';

/** How far past a view its streets are looked for, as a part of the view's width. */
const KEPT_ROUND = 0.2;

/** Whether a street, as wide as it is, reaches into the view (the box the map's grid knows it by: `WorldMap.indexRoad`). */
function reaches(r: Road, view: AABB): boolean {
  const h = r.width / 2;
  return r.bbox.minX - h <= view.maxX && r.bbox.maxX + h >= view.minX && r.bbox.minY - h <= view.maxY && r.bbox.maxY + h >= view.minY;
}

const meets = (a: AABB, b: AABB): boolean => a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;

function trace(path: Path2D, pts: readonly Vec2[], close: boolean): void {
  pts.forEach((p, i) => (i === 0 ? path.moveTo(p.x, p.y) : path.lineTo(p.x, p.y)));
  if (close) path.closePath();
}

const AREA_FILL: Partial<Record<LandArea['kind'], string>> = {
  grass: '#12331f', park: '#12331f', scrub: '#12331f', pitch: '#12331f',
  parking: '#19213a', construction: '#2a2418', water: '#143a55',
};
const ROAD_COLOR: Record<string, string> = {
  trunk: '#ffb347', primary: '#ffd27a', secondary: '#b9c8ea', tertiary: '#8b9cc4', residential: '#5c6b90',
  link: '#b98a45', service: '#2e3a58', track: '#2e3a58', foot: '#1f2a44',
};
const PHOTO_ROAD_COLOR: Record<string, string> = {
  trunk: 'rgba(255,190,90,0.85)', primary: 'rgba(255,214,130,0.8)', secondary: 'rgba(255,255,255,0.72)',
  tertiary: 'rgba(255,255,255,0.62)', residential: 'rgba(255,255,255,0.5)', link: 'rgba(255,200,120,0.6)',
  service: 'rgba(255,255,255,0.22)', track: 'rgba(255,255,255,0.2)',
};

/**
 * The flat map of the district, used by the minimap and the Tab map: the aerial
 * photos with the streets traced over them, or a blueprint-style vector map when the
 * photos have not been baked. A street's, building's or area's path is built the first
 * time it is drawn and goes with it when the map lets its cell go; the caller sets up
 * the world → screen transform and `scale` (screen px per world px).
 */
export class MapLayer {
  private paths = new WeakMap<object, Path2D>();
  /** The streets found last (`roadsIn`): in which box, of which state of the map, for views no narrower than `least`. */
  private kept: { rev: number; minX: number; minY: number; maxX: number; maxY: number; least: number; roads: Road[] } | null = null;
  private tmpAreas: LandArea[] = [];
  private tmpBuildings: Building[] = [];
  private tmpFar: OverviewRoad[] = [];

  constructor(
    private readonly world: WorldMap,
    /** Aerial photos of the district, when they have been baked. */
    readonly imagery: ImageryLayer | null,
  ) {}

  private path(of: { pts: readonly Vec2[] }, close: boolean): Path2D {
    let p = this.paths.get(of);
    if (!p) {
      trace((p = new Path2D()), of.pts, close);
      this.paths.set(of, p);
    }
    return p;
  }

  /**
   * The streets to draw in `view`, in the order to draw them. Looked for a little wider
   * than asked and kept: a view that slides along (the minimap's, every frame) lies within
   * what was searched last for a second or so, and searching and sorting them again each
   * frame was a third of what the minimap cost. Kept only while the map holds the same
   * cells. Whoever draws passes over the ones that do not reach into its view (`reaches`).
   */
  private roadsIn(view: AABB): Road[] {
    const k = this.kept;
    if (k && k.rev === this.world.rev && view.minX >= k.minX && view.minY >= k.minY && view.maxX <= k.maxX && view.maxY <= k.maxY && view.maxX - view.minX >= k.least) return k.roads;
    const round = (view.maxX - view.minX) * KEPT_ROUND;
    const minX = view.minX - round,
      minY = view.minY - round,
      maxX = view.maxX + round,
      maxY = view.maxY + round;
    // lesser streets under greater ones, bridges over their own class
    const roads = this.world.roadGrid.query(minX, minY, maxX, maxY, []).sort((a, b) => a.rank - b.rank || Number(a.bridge) - Number(b.bridge) || a.id - b.id);
    // a view much smaller than the one searched (the minimap's after the whole map's) is searched for itself
    this.kept = { rev: this.world.rev, minX, minY, maxX, maxY, least: (view.maxX - view.minX) / 2, roads };
    return roads;
  }

  /** The main streets of the whole map (its overview) in the view that this browser holds no cell of. */
  private farRoads(view: AABB): OverviewRoad[] {
    const out = this.tmpFar;
    out.length = 0;
    for (const r of this.world.overview?.roads ?? []) if (meets(r.bbox, view) && !this.world.holds(r.id)) out.push(r);
    return out.sort((a, b) => a.rank - b.rank || a.id - b.id);
  }

  private buildingsIn(view: AABB): Building[] {
    return this.world.buildingGrid.query(view.minX, view.minY, view.maxX, view.maxY, (this.tmpBuildings.length = 0, this.tmpBuildings));
  }

  draw(ctx: CanvasRenderingContext2D, view: AABB, scale: number, detailed: boolean): void {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (!this.imagery) return this.drawVector(ctx, view, scale, detailed);
    // a map wider than the photos: the drawn map shows where they end
    const b = this.imagery.grid.bounds;
    if (view.minX < b.minX || view.minY < b.minY || view.maxX > b.maxX || view.maxY > b.maxY) this.drawVector(ctx, view, scale, detailed);
    if (view.maxX > b.minX && view.minX < b.maxX && view.maxY > b.minY && view.minY < b.maxY) {
      const seen: AABB = { minX: Math.max(view.minX, b.minX), minY: Math.max(view.minY, b.minY), maxX: Math.min(view.maxX, b.maxX), maxY: Math.min(view.maxY, b.maxY) };
      ctx.save();
      ctx.beginPath();
      ctx.rect(seen.minX, seen.minY, seen.maxX - seen.minX, seen.maxY - seen.minY);
      ctx.clip();
      this.drawPhoto(ctx, seen, scale, detailed);
      ctx.restore();
    }
  }

  /**
   * The streets in `view` as wire: one colour, a greater street a little thicker, each at least
   * `least` pixels wide. For a picture that is not a map (the flight down the line between
   * phone booths); the caller has set the transform, `scale` pixels to a world unit. Only what
   * `near` takes, by the box round it (a view is a box along the axes, the picture may be a
   * strip across it). `blocks`: the buildings' outlines too, in that colour.
   */
  wire(ctx: CanvasRenderingContext2D, view: AABB, scale: number, color: string, least: number, near: (box: AABB) => boolean, blocks?: string): void {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (blocks) {
      ctx.strokeStyle = blocks;
      ctx.lineWidth = 1 / scale;
      for (const b of this.buildingsIn(view)) if (!b.canopy && near(b.bbox)) ctx.stroke(this.path(b, true));
    }
    ctx.strokeStyle = color;
    for (const r of this.farRoads(view)) {
      if (!near(r.bbox)) continue;
      ctx.lineWidth = Math.max(r.width * 0.5, (least * 1.4) / scale);
      ctx.stroke(this.path(r, false));
    }
    for (const r of this.roadsIn(view)) {
      if (r.foot || !r.drivable || !reaches(r, view) || !near(r.bbox)) continue;
      ctx.lineWidth = Math.max(r.width * 0.5, (r.rank >= 5 ? least * 1.4 : least) / scale);
      ctx.stroke(this.path(r, false));
    }
  }

  /** Satellite-style map: the photos, calmed down, with a thin trace down each street. */
  private drawPhoto(ctx: CanvasRenderingContext2D, view: AABB, scale: number, detailed: boolean): void {
    this.imagery!.draw(ctx, view, scale);
    ctx.fillStyle = 'rgba(6,9,20,0.3)';
    ctx.fillRect(view.minX, view.minY, view.maxX - view.minX, view.maxY - view.minY);
    for (const r of this.farRoads(view)) {
      ctx.strokeStyle = PHOTO_ROAD_COLOR[r.cls] ?? 'rgba(255,255,255,0.5)';
      ctx.lineWidth = Math.max(r.width * 0.34, (r.rank >= 7 ? 2.4 : 1.5) / scale);
      ctx.stroke(this.path(r, false));
    }
    for (const r of this.roadsIn(view)) {
      if (r.foot || !r.drivable || !reaches(r, view)) continue;
      if ((r.cls === 'service' || r.cls === 'track') && (!detailed || scale < 0.09)) continue;
      ctx.strokeStyle = PHOTO_ROAD_COLOR[r.cls] ?? 'rgba(255,255,255,0.5)';
      ctx.lineWidth = Math.max(r.width * (r.rank >= 6 ? 0.34 : 0.22), (r.rank >= 7 ? 2.4 : r.rank >= 5 ? 1.5 : 1) / scale);
      ctx.stroke(this.path(r, false));
    }
    if (!detailed || scale < 0.12) return;
    ctx.strokeStyle = 'rgba(120,220,255,0.5)';
    ctx.lineWidth = 1.2 / scale;
    for (const b of this.buildingsIn(view)) if (!b.canopy) ctx.stroke(this.path(b, true));
  }

  /** No photos: land use, roads by class and building footprints. */
  private drawVector(ctx: CanvasRenderingContext2D, view: AABB, scale: number, detailed: boolean): void {
    // where this browser holds no cells: the whole map from far off, under what it does hold
    for (const a of this.world.overview?.areas ?? []) {
      const fill = AREA_FILL[a.kind];
      if (!fill || !meets(a.bbox, view) || this.world.holds(a.id, true)) continue;
      ctx.fillStyle = fill;
      ctx.fill(this.path(a, true));
    }
    const areas = this.world.areaGrid.query(view.minX, view.minY, view.maxX, view.maxY, (this.tmpAreas.length = 0, this.tmpAreas));
    areas.sort((a, b) => a.id - b.id);
    for (const a of areas) {
      const fill = AREA_FILL[a.kind];
      if (!fill) continue;
      ctx.fillStyle = fill;
      ctx.fill(this.path(a, true));
    }
    for (const r of this.farRoads(view)) {
      ctx.strokeStyle = ROAD_COLOR[r.cls] ?? '#5c6b90';
      ctx.lineWidth = Math.max(r.width, (r.rank >= 7 ? 2.6 : 1.6) / scale);
      ctx.stroke(this.path(r, false));
    }
    for (const r of this.roadsIn(view)) {
      if (!reaches(r, view) || (r.foot && (!detailed || scale < 0.09))) continue;
      if ((r.cls === 'service' || r.cls === 'track') && scale < 0.045) continue;
      ctx.strokeStyle = ROAD_COLOR[r.cls] ?? '#5c6b90';
      ctx.lineWidth = Math.max(r.foot ? r.width * 0.6 : r.width, (r.rank >= 7 ? 2.6 : r.rank >= 5 ? 1.6 : 1) / scale);
      ctx.stroke(this.path(r, false));
    }
    ctx.fillStyle = '#232d4d';
    ctx.strokeStyle = '#4558a0';
    ctx.lineWidth = 1 / scale;
    for (const b of this.buildingsIn(view)) {
      if (b.canopy) continue;
      ctx.fill(this.path(b, true));
      if (detailed) ctx.stroke(this.path(b, true));
    }
  }
}

import type { AABB, Vec2 } from '../../core/math';
import type { Building, LandArea, Road } from '../../world/OsmParser';
import type { WorldMap } from '../../world/WorldMap';
import type { ImageryLayer } from '../ImageryLayer';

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
 * photos have not been baked. Paths are built once; the caller sets up the
 * world → screen transform and `scale` (screen px per world px).
 */
export class MapLayer {
  private roads: Path2D[] = [];
  private order: number[] = [];
  private buildings: Path2D[] = [];
  private areas: Path2D[] = [];
  private tmpRoads: Road[] = [];
  private tmpAreas: LandArea[] = [];
  private tmpBuildings: Building[] = [];

  constructor(
    private readonly world: WorldMap,
    /** Aerial photos of the district, when they have been baked. */
    readonly imagery: ImageryLayer | null,
  ) {
    for (const r of world.roads) {
      trace((this.roads[r.id] = new Path2D()), r.pts, false);
      this.order[r.id] = r.rank * 100000 + (r.bridge ? 50000 : 0) + r.id;
    }
    for (const b of world.buildings) trace((this.buildings[b.id] = new Path2D()), b.pts, true);
    for (const a of world.areas) trace((this.areas[a.id] = new Path2D()), a.pts, true);
  }

  private roadsIn(view: AABB): Road[] {
    const roads = this.world.roadGrid.query(view.minX, view.minY, view.maxX, view.maxY, (this.tmpRoads.length = 0, this.tmpRoads));
    return roads.sort((a, b) => this.order[a.id]! - this.order[b.id]!);
  }

  private buildingsIn(view: AABB): Building[] {
    return this.world.buildingGrid.query(view.minX, view.minY, view.maxX, view.maxY, (this.tmpBuildings.length = 0, this.tmpBuildings));
  }

  draw(ctx: CanvasRenderingContext2D, view: AABB, scale: number, detailed: boolean): void {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (this.imagery) this.drawPhoto(ctx, view, scale, detailed);
    else this.drawVector(ctx, view, scale, detailed);
  }

  /** Satellite-style map: the photos, calmed down, with a thin trace down each street. */
  private drawPhoto(ctx: CanvasRenderingContext2D, view: AABB, scale: number, detailed: boolean): void {
    this.imagery!.draw(ctx, view, scale);
    ctx.fillStyle = 'rgba(6,9,20,0.3)';
    ctx.fillRect(view.minX, view.minY, view.maxX - view.minX, view.maxY - view.minY);
    for (const r of this.roadsIn(view)) {
      if (r.foot || !r.drivable) continue;
      if ((r.cls === 'service' || r.cls === 'track') && (!detailed || scale < 0.09)) continue;
      ctx.strokeStyle = PHOTO_ROAD_COLOR[r.cls] ?? 'rgba(255,255,255,0.5)';
      ctx.lineWidth = Math.max(r.width * (r.rank >= 6 ? 0.34 : 0.22), (r.rank >= 7 ? 2.4 : r.rank >= 5 ? 1.5 : 1) / scale);
      ctx.stroke(this.roads[r.id]!);
    }
    if (!detailed || scale < 0.12) return;
    ctx.strokeStyle = 'rgba(120,220,255,0.5)';
    ctx.lineWidth = 1.2 / scale;
    for (const b of this.buildingsIn(view)) if (!b.canopy) ctx.stroke(this.buildings[b.id]!);
  }

  /** No photos: land use, roads by class and building footprints. */
  private drawVector(ctx: CanvasRenderingContext2D, view: AABB, scale: number, detailed: boolean): void {
    const areas = this.world.areaGrid.query(view.minX, view.minY, view.maxX, view.maxY, (this.tmpAreas.length = 0, this.tmpAreas));
    areas.sort((a, b) => a.id - b.id);
    for (const a of areas) {
      const fill = AREA_FILL[a.kind];
      if (!fill) continue;
      ctx.fillStyle = fill;
      ctx.fill(this.areas[a.id]!);
    }
    for (const r of this.roadsIn(view)) {
      if (r.foot && (!detailed || scale < 0.09)) continue;
      if ((r.cls === 'service' || r.cls === 'track') && scale < 0.045) continue;
      ctx.strokeStyle = ROAD_COLOR[r.cls] ?? '#5c6b90';
      ctx.lineWidth = Math.max(r.foot ? r.width * 0.6 : r.width, (r.rank >= 7 ? 2.6 : r.rank >= 5 ? 1.6 : 1) / scale);
      ctx.stroke(this.roads[r.id]!);
    }
    ctx.fillStyle = '#232d4d';
    ctx.strokeStyle = '#4558a0';
    ctx.lineWidth = 1 / scale;
    for (const b of this.buildingsIn(view)) {
      if (b.canopy) continue;
      ctx.fill(this.buildings[b.id]!);
      if (detailed) ctx.stroke(this.buildings[b.id]!);
    }
  }
}

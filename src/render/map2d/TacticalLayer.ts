import type { AABB } from '../../core/math';
import type { Building, LandArea, Road } from '../../world/OsmParser';
import type { MapContext } from './MapContext';
/** The flat map used by the minimap and the Tab map. */
export class TacticalLayer {
  private tmpRoads: Road[] = [];
  private tmpAreas: LandArea[] = [];
  private tmpBuildings: Building[] = [];

  constructor(private readonly m: MapContext) {}

  /**
   * Blueprint-style vector map used by the minimap and the full-screen map.
   * The caller sets up the world→screen transform; `scale` is px per world px.
   */
  drawTactical(ctx: CanvasRenderingContext2D, view: AABB, scale: number, detailed: boolean): void {
    const world = this.m.world;
    if (this.m.imagery) return this.drawPhotoMap(ctx, view, scale, detailed);
    const areas = world.areaGrid.query(view.minX, view.minY, view.maxX, view.maxY, (this.tmpAreas.length = 0, this.tmpAreas));
    areas.sort((a, b) => a.id - b.id);
    for (const a of areas) {
      const fill = a.kind === 'grass' || a.kind === 'park' || a.kind === 'scrub' || a.kind === 'pitch' ? '#12331f'
        : a.kind === 'parking' ? '#19213a' : a.kind === 'construction' ? '#2a2418' : a.kind === 'water' ? '#143a55' : '';
      if (!fill) continue;
      ctx.fillStyle = fill;
      ctx.fill(this.m.geo.areas[a.id]!.path);
    }
    const roads = world.roadGrid.query(view.minX, view.minY, view.maxX, view.maxY, (this.tmpRoads.length = 0, this.tmpRoads));
    roads.sort((a, b) => this.m.geo.roads[a.id]!.order - this.m.geo.roads[b.id]!.order);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const colors: Record<string, string> = {
      trunk: '#ffb347', primary: '#ffd27a', secondary: '#b9c8ea', tertiary: '#8b9cc4', residential: '#5c6b90',
      link: '#b98a45', service: '#2e3a58', track: '#2e3a58', foot: '#1f2a44',
    };
    for (const r of roads) {
      if (r.foot && (!detailed || scale < 0.09)) continue;
      if ((r.cls === 'service' || r.cls === 'track') && scale < 0.045) continue;
      ctx.strokeStyle = colors[r.cls] ?? '#5c6b90';
      ctx.lineWidth = Math.max(r.foot ? r.width * 0.6 : r.width, (r.rank >= 7 ? 2.6 : r.rank >= 5 ? 1.6 : 1) / scale);
      ctx.stroke(this.m.geo.roads[r.id]!.path);
    }
    const buildings = world.buildingGrid.query(view.minX, view.minY, view.maxX, view.maxY, (this.tmpBuildings.length = 0, this.tmpBuildings));
    ctx.fillStyle = '#232d4d';
    ctx.strokeStyle = '#4558a0';
    ctx.lineWidth = 1 / scale;
    for (const b of buildings) {
      if (b.canopy) continue;
      const g = this.m.geo.buildings[b.id]!;
      ctx.fill(g.path);
      if (detailed) ctx.stroke(g.path);
    }
  }

  /** Satellite-style map: the aerial photos with the street network traced over them. */
  private drawPhotoMap(ctx: CanvasRenderingContext2D, view: AABB, scale: number, detailed: boolean): void {
    const world = this.m.world;
    this.m.imagery!.draw(ctx, view, scale);
    // calm the photo down a little so routes and markers stand out
    ctx.fillStyle = 'rgba(6,9,20,0.3)';
    ctx.fillRect(view.minX, view.minY, view.maxX - view.minX, view.maxY - view.minY);
    const roads = world.roadGrid.query(view.minX, view.minY, view.maxX, view.maxY, (this.tmpRoads.length = 0, this.tmpRoads));
    roads.sort((a, b) => this.m.geo.roads[a.id]!.order - this.m.geo.roads[b.id]!.order);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const colors: Record<string, string> = {
      trunk: 'rgba(255,190,90,0.85)', primary: 'rgba(255,214,130,0.8)', secondary: 'rgba(255,255,255,0.72)',
      tertiary: 'rgba(255,255,255,0.62)', residential: 'rgba(255,255,255,0.5)', link: 'rgba(255,200,120,0.6)',
      service: 'rgba(255,255,255,0.22)', track: 'rgba(255,255,255,0.2)',
    };
    for (const r of roads) {
      if (r.foot || !r.drivable) continue;
      if ((r.cls === 'service' || r.cls === 'track') && (!detailed || scale < 0.09)) continue;
      ctx.strokeStyle = colors[r.cls] ?? 'rgba(255,255,255,0.5)';
      // a thin trace down the middle of the photographed street, never hiding it
      ctx.lineWidth = Math.max(r.width * (r.rank >= 6 ? 0.34 : 0.22), (r.rank >= 7 ? 2.4 : r.rank >= 5 ? 1.5 : 1) / scale);
      ctx.stroke(this.m.geo.roads[r.id]!.path);
    }
    if (!detailed || scale < 0.12) return;
    const buildings = world.buildingGrid.query(view.minX, view.minY, view.maxX, view.maxY, (this.tmpBuildings.length = 0, this.tmpBuildings));
    ctx.strokeStyle = 'rgba(120,220,255,0.5)';
    ctx.lineWidth = 1.2 / scale;
    for (const b of buildings) if (!b.canopy) ctx.stroke(this.m.geo.buildings[b.id]!.path);
  }
}

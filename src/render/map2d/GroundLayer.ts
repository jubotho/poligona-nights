import { M } from '../../core/math';
import type { AABB } from '../../core/math';
import type { LandArea, Road } from '../../world/OsmParser';
import type { MapContext } from './MapContext';
import { AREA_STYLE, BASE_GROUND, MARK, SIDEWALK } from './style';
/** The ground: land use or aerial photo, kerbed roads with lane paint, crosswalks, street names. */
export class GroundLayer {
  private tmpRoads: Road[] = [];
  private tmpAreas: LandArea[] = [];
  /** Roads the last frame actually drew (after culling). */
  drawnRoads = 0;

  constructor(private readonly m: MapContext) {}

  drawGround(ctx: CanvasRenderingContext2D, view: AABB, scale = 1): void {
    this.m.frame.scale = scale;
    if (this.m.imagery) return this.drawPhotoGround(ctx, view, scale);
    const tex = this.m.tex;
    const world = this.m.world;
    ctx.fillStyle = tex.pattern(BASE_GROUND);
    ctx.fillRect(view.minX, view.minY, view.maxX - view.minX, view.maxY - view.minY);

    const areas = world.areaGrid.query(view.minX, view.minY, view.maxX, view.maxY, (this.tmpAreas.length = 0, this.tmpAreas));
    areas.sort((a, b) => a.id - b.id); // parse order = big zones first
    ctx.lineJoin = 'round';
    for (const a of areas) {
      const style = AREA_STYLE[a.kind];
      const g = this.m.geo.areas[a.id]!;
      ctx.fillStyle = tex.pattern(style.tex);
      ctx.fill(g.path);
      if (style.edge) {
        ctx.strokeStyle = style.edge;
        ctx.lineWidth = a.kind === 'pitch' || a.kind === 'playground' ? 3 : 2;
        ctx.stroke(g.path);
      }
      if (g.bays) {
        ctx.strokeStyle = 'rgba(226,222,208,0.62)';
        ctx.lineWidth = 1.7;
        ctx.stroke(g.bays);
      }
    }

    const margin = 8 * M;
    const roads = world.roadGrid.query(view.minX - margin, view.minY - margin, view.maxX + margin, view.maxY + margin, (this.tmpRoads.length = 0, this.tmpRoads));
    roads.sort((a, b) => this.m.geo.roads[a.id]!.order - this.m.geo.roads[b.id]!.order);
    this.drawnRoads = roads.length;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // footways
    ctx.strokeStyle = 'rgba(52,48,40,0.38)';
    for (const r of roads) {
      if (!r.foot) continue;
      ctx.lineWidth = r.width + 2.4;
      ctx.stroke(this.m.geo.roads[r.id]!.path);
    }
    ctx.strokeStyle = tex.pattern('paving');
    for (const r of roads) {
      if (!r.foot) continue;
      ctx.lineWidth = r.width;
      ctx.stroke(this.m.geo.roads[r.id]!.path);
    }
    // pavements: drawn for every street first so they merge at corners
    ctx.strokeStyle = 'rgba(40,36,30,0.4)';
    for (const r of roads) {
      if (r.rank < 5 || r.construction || r.unpaved || r.bridge) continue;
      ctx.lineWidth = r.width + SIDEWALK * 2 + 3;
      ctx.stroke(this.m.geo.roads[r.id]!.path);
    }
    ctx.strokeStyle = tex.pattern('sidewalk');
    for (const r of roads) {
      if (r.rank < 5 || r.construction || r.unpaved || r.bridge) continue;
      ctx.lineWidth = r.width + SIDEWALK * 2;
      ctx.stroke(this.m.geo.roads[r.id]!.path);
    }
    // raised kerbs
    ctx.strokeStyle = '#cdc8ba';
    for (const r of roads) {
      if (r.rank < 4 || r.construction || r.unpaved || r.bridge) continue;
      ctx.lineWidth = r.width + 0.7 * M;
      ctx.stroke(this.m.geo.roads[r.id]!.path);
    }
    ctx.strokeStyle = 'rgba(22,22,26,0.6)';
    for (const r of roads) {
      if (!r.drivable || (r.rank >= 4 && !r.construction) || r.bridge) continue;
      ctx.lineWidth = r.width + 2.6;
      ctx.stroke(this.m.geo.roads[r.id]!.path);
    }
    // carriageways, small roads first
    for (const r of roads) {
      if (!r.drivable || r.bridge) continue;
      ctx.strokeStyle = this.surface(r);
      ctx.lineWidth = r.width;
      ctx.stroke(this.m.geo.roads[r.id]!.path);
    }
    this.paint(ctx, roads, view, false);

    // overpasses ride above everything else on the ground
    let bridges = false;
    for (const r of roads) if (r.bridge && r.drivable) bridges = true;
    if (bridges) {
      ctx.lineCap = 'butt';
      ctx.strokeStyle = 'rgba(10,8,24,0.3)';
      for (const r of roads) {
        if (!r.bridge || !r.drivable) continue;
        ctx.lineWidth = r.width + 3.4 * M;
        ctx.stroke(this.m.geo.roads[r.id]!.path);
      }
      ctx.strokeStyle = '#b9b5aa';
      for (const r of roads) {
        if (!r.bridge || !r.drivable) continue;
        ctx.lineWidth = r.width + 1.3 * M;
        ctx.stroke(this.m.geo.roads[r.id]!.path);
      }
      for (const r of roads) {
        if (!r.bridge || !r.drivable) continue;
        ctx.strokeStyle = this.surface(r);
        ctx.lineWidth = r.width;
        ctx.stroke(this.m.geo.roads[r.id]!.path);
      }
      this.paint(ctx, roads, view, true);
    }
    this.drawStreetLabels(ctx, view);
  }

  /**
   * Ground from the aerial photos: the real car parks, paths and lawns. Streets
   * get a light tarmac wash and their paint so they still read as drivable.
   */
  private drawPhotoGround(ctx: CanvasRenderingContext2D, view: AABB, scale: number): void {
    const world = this.m.world;
    const img = this.m.imagery!;
    const w = view.maxX - view.minX,
      h = view.maxY - view.minY;
    ctx.fillStyle = '#4a4b44';
    ctx.fillRect(view.minX, view.minY, w, h);
    img.draw(ctx, view, scale);
    if (scale > 0.45) {
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = Math.min(0.62, (scale - 0.45) * 0.6);
      ctx.fillStyle = this.m.tex.pattern('grain');
      ctx.fillRect(view.minX, view.minY, w, h);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    const margin = 8 * M;
    const roads = world.roadGrid.query(view.minX - margin, view.minY - margin, view.maxX + margin, view.maxY + margin, (this.tmpRoads.length = 0, this.tmpRoads));
    roads.sort((a, b) => this.m.geo.roads[a.id]!.order - this.m.geo.roads[b.id]!.order);
    this.drawnRoads = roads.length;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // crisp kerbs and tarmac on real streets (this also hides the cars frozen in the photo);
    // yards, car parks and tracks keep their photographed surface under a light wash
    ctx.strokeStyle = 'rgba(206,200,186,0.6)';
    for (const r of roads) {
      if (!r.drivable || r.rank < 4 || r.construction || r.unpaved) continue;
      ctx.lineWidth = r.width + 0.55 * M;
      ctx.stroke(this.m.geo.roads[r.id]!.path);
    }
    for (const r of roads) {
      if (!r.drivable) continue;
      // dirt tracks stay exactly as photographed
      if (r.unpaved) continue;
      ctx.globalAlpha = r.construction || r.cls === 'track' ? 0.14 : r.rank >= 4 ? 0.8 : 0.3;
      ctx.strokeStyle = this.surface(r);
      ctx.lineWidth = r.width;
      ctx.stroke(this.m.geo.roads[r.id]!.path);
    }
    ctx.globalAlpha = 1;
    this.paint(ctx, roads, view, false);
    this.paint(ctx, roads, view, true);
    this.drawStreetLabels(ctx, view);
  }

  /** Street names lettered on the carriageway. */
  drawStreetLabels(ctx: CanvasRenderingContext2D, view: AABB): void {
    const pad = 40 * M;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const l of this.m.world.streetLabels) {
      if (l.x < view.minX - pad || l.x > view.maxX + pad || l.y < view.minY - pad || l.y > view.maxY + pad) continue;
      ctx.save();
      ctx.translate(l.x, l.y);
      ctx.rotate(l.angle);
      ctx.font = `800 ${l.size}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`;
      const text = l.text.toUpperCase();
      ctx.strokeStyle = 'rgba(12,12,18,0.5)';
      ctx.lineWidth = l.size * 0.16;
      ctx.strokeText(text, 0, 0);
      ctx.fillStyle = 'rgba(255,250,232,0.78)';
      ctx.fillText(text, 0, 0);
      ctx.restore();
    }
  }

  private surface(r: Road): CanvasPattern | string {
    if (r.construction || r.unpaved) return this.m.tex.pattern('dirt');
    if (r.cls === 'track') return '#7c6f58';
    if (r.cls === 'trunk' || r.cls === 'primary') return this.m.tex.pattern('asphaltDark');
    if (r.cls === 'service') return this.m.tex.pattern('asphaltLight');
    return this.m.tex.pattern('asphalt');
  }

  /** Lane paint, weathering, crosswalks and stop lines. */
  private paint(ctx: CanvasRenderingContext2D, roads: Road[], view: AABB, bridges: boolean): void {
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    ctx.fillStyle = 'rgba(0,0,0,0.13)';
    for (const r of roads) {
      const g = this.m.geo.roads[r.id]!;
      if (r.bridge === bridges && g.patches) ctx.fill(g.patches);
    }
    ctx.fillStyle = 'rgba(16,16,20,0.55)';
    ctx.strokeStyle = 'rgba(120,120,128,0.5)';
    ctx.lineWidth = 1;
    for (const r of roads) {
      const g = this.m.geo.roads[r.id]!;
      if (r.bridge !== bridges || !g.manholes) continue;
      ctx.fill(g.manholes);
      ctx.stroke(g.manholes);
    }
    ctx.strokeStyle = MARK;
    ctx.lineWidth = 0.16 * M;
    for (const r of roads) {
      const g = this.m.geo.roads[r.id]!;
      if (r.bridge === bridges && g.solid) ctx.stroke(g.solid);
    }
    ctx.setLineDash([3 * M, 5 * M]);
    for (const r of roads) {
      const g = this.m.geo.roads[r.id]!;
      if (r.bridge !== bridges || !g.dashed) continue;
      ctx.globalAlpha = r.rank >= 6 ? 1 : 0.6;
      ctx.stroke(g.dashed);
    }
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 0.13 * M;
    for (const r of roads) {
      const g = this.m.geo.roads[r.id]!;
      if (r.bridge === bridges && g.edge) ctx.stroke(g.edge);
    }
    ctx.globalAlpha = 1;
    if (bridges) return;
    const pad = 12 * M;
    ctx.fillStyle = 'rgba(240,236,224,0.86)';
    for (const [c, path] of this.m.geo.crosswalkPaths) {
      if (c.x < view.minX - pad || c.x > view.maxX + pad || c.y < view.minY - pad || c.y > view.maxY + pad) continue;
      ctx.fill(path);
    }
    for (const [s, path] of this.m.geo.stopLinePaths) {
      if (s.x < view.minX - pad || s.x > view.maxX + pad || s.y < view.minY - pad || s.y > view.maxY + pad) continue;
      ctx.fill(path);
    }
  }
}

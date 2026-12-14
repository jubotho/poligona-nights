import type { AABB } from '../../core/math';
import type { TimePreset } from '../../data/timeOfDay';
import type { Building } from '../../world/OsmParser';
import type { Tree } from '../../world/WorldMap';
import type { MapContext } from './MapContext';
/** Drop shadows of buildings and trees for the current sun. */
export class ShadowLayer {
  private tmpBuildings: Building[] = [];
  private tmpTrees: Tree[] = [];

  constructor(private readonly m: MapContext) {}

  /** One union path for every building shadow, so overlapping shadows never double up. */
  drawShadows(ctx: CanvasRenderingContext2D, view: AABB, preset: TimePreset): void {
    const world = this.m.world;
    const [sx, sy] = preset.shadowDir;
    const len = preset.shadowLen;
    const pad = 90 * len;
    const list = world.buildingGrid.query(view.minX - pad, view.minY - pad, view.maxX + pad, view.maxY + pad, (this.tmpBuildings.length = 0, this.tmpBuildings));
    const img = this.m.imagery;
    if (img && (img.grid.leanX !== 0 || img.grid.leanY !== 0)) {
      // aerial photos show tall buildings leaning: shade the strip where the photographed
      // rooftop spills past the footprint, so it reads as shadow instead of a second roof
      this.sweep(ctx, list, img.grid.leanX, img.grid.leanY, 200);
      ctx.fillStyle = 'rgba(14,16,24,0.62)';
      ctx.fill();
    }
    this.sweep(ctx, list, sx * len, sy * len, 70);
    // photographed shadows are already on the ground under the daytime ones
    ctx.globalAlpha = img && preset.lights === 0 ? 0.45 : 1;
    ctx.fillStyle = preset.shadowColor;
    ctx.fill();
    ctx.globalAlpha = 1;

    // trees and lamp posts
    const blob = this.m.tex.shadowBlob();
    const trees = world.treeGrid.query(view.minX - pad, view.minY - pad, view.maxX + pad, view.maxY + pad, (this.tmpTrees.length = 0, this.tmpTrees));
    ctx.globalAlpha = preset.id === 'night' ? 0.3 : 0.5;
    for (const t of trees) {
      const d = t.height * len * 0.55;
      const r = t.r * 1.15;
      ctx.drawImage(blob, t.x + sx * d - r, t.y + sy * d - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
  }

  /**
   * Trace (without filling) the area swept by every footprint when it slides
   * (perM × height). All quads are wound the same way, so one fill unions them.
   */
  private sweep(ctx: CanvasRenderingContext2D, list: Building[], perMX: number, perMY: number, maxHeight: number): void {
    ctx.beginPath();
    for (const b of list) {
      const h = Math.min(b.height, maxHeight);
      const dx = perMX * h,
        dy = perMY * h;
      const pts = b.pts,
        n = pts.length;
      if (b.canopy) {
        // a canopy floats: its shadow is just the shifted outline
        ctx.moveTo(pts[0]!.x + dx, pts[0]!.y + dy);
        for (let i = 1; i < n; i++) ctx.lineTo(pts[i]!.x + dx, pts[i]!.y + dy);
        ctx.closePath();
        continue;
      }
      ctx.moveTo(pts[0]!.x + dx, pts[0]!.y + dy);
      for (let i = 1; i < n; i++) ctx.lineTo(pts[i]!.x + dx, pts[i]!.y + dy);
      ctx.closePath();
      for (let i = 0; i < n; i++) {
        const a = pts[i]!,
          c = pts[(i + 1) % n]!;
        // keep every quad clockwise so the non-zero fill rule unions them
        const cross = (c.x - a.x) * dy - (c.y - a.y) * dx;
        if (cross > 0) {
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(c.x, c.y);
          ctx.lineTo(c.x + dx, c.y + dy);
          ctx.lineTo(a.x + dx, a.y + dy);
        } else {
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(a.x + dx, a.y + dy);
          ctx.lineTo(c.x + dx, c.y + dy);
          ctx.lineTo(c.x, c.y);
        }
        ctx.closePath();
      }
    }
  }
}

import { M, TAU, dist } from '../../core/math';
import type { AABB } from '../../core/math';
import type { Lamp, Tree } from '../../world/WorldMap';
import type { MapContext } from './MapContext';
import { heightFactor } from './style';
/** Trees and street lamps. */
export class PropsLayer {
  private tmpTrees: Tree[] = [];
  private tmpLamps: Lamp[] = [];

  constructor(private readonly m: MapContext) {}

  drawTrees(ctx: CanvasRenderingContext2D, view: AABB, camX: number, camY: number, focusX: number, focusY: number): void {
    const pad = 5 * M;
    const trees = this.m.world.treeGrid.query(view.minX - pad, view.minY - pad, view.maxX + pad, view.maxY + pad, (this.tmpTrees.length = 0, this.tmpTrees));
    for (const t of trees) {
      const s = heightFactor(t.height);
      const x = t.x + (t.x - camX) * s,
        y = t.y + (t.y - camY) * s;
      // trunk
      ctx.fillStyle = '#4a3a2a';
      ctx.beginPath();
      ctx.arc(t.x, t.y, 0.26 * M, 0, TAU);
      ctx.fill();
      // fade the canopy when the player is underneath
      const under = dist(focusX, focusY, x, y) < t.r * 1.1;
      ctx.globalAlpha = under ? 0.45 : 1;
      ctx.drawImage(this.m.tex.tree(t.variant), x - t.r * 1.25, y - t.r * 1.25, t.r * 2.5, t.r * 2.5);
    }
    ctx.globalAlpha = 1;
  }

  drawLamps(ctx: CanvasRenderingContext2D, view: AABB, camX: number, camY: number, lit: boolean): void {
    const pad = 4 * M;
    const lamps = this.m.world.lampGrid.query(view.minX - pad, view.minY - pad, view.maxX + pad, view.maxY + pad, (this.tmpLamps.length = 0, this.tmpLamps));
    const s = heightFactor(8.5);
    ctx.lineCap = 'round';
    for (const l of lamps) {
      const hx = l.hx + (l.hx - camX) * s,
        hy = l.hy + (l.hy - camY) * s;
      ctx.strokeStyle = '#3a3d44';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(l.x, l.y);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      ctx.fillStyle = '#2b2d33';
      ctx.beginPath();
      ctx.arc(l.x, l.y, 2.4, 0, TAU);
      ctx.fill();
      ctx.fillStyle = lit ? '#fff3c4' : '#c9ccd2';
      ctx.beginPath();
      ctx.arc(hx, hy, 3, 0, TAU);
      ctx.fill();
    }
  }

  /** Visible lamp heads (for the lighting pass). */
  visibleLamps(view: AABB, out: Lamp[]): Lamp[] {
    out.length = 0;
    return this.m.world.lampGrid.query(view.minX - 12 * M, view.minY - 12 * M, view.maxX + 12 * M, view.maxY + 12 * M, out);
  }
}

import type { AABB } from '../../core/math';
import { M, TAU, clamp, clamp01, hash32, lerp, pointInPolygon, shade } from '../../core/math';
import { WINDOW_STYLE } from '../../data/buildingLook';
import type { TimePreset } from '../../data/timeOfDay';
import { TIME_PRESETS } from '../../data/timeOfDay';
import type { Building } from '../../world/OsmParser';
import type { MapContext } from './MapContext';
import { CANOPY_FASCIA } from './style';
import type { BuildingGfx, RoofDetail } from './style';
/** 2.5D buildings: walls swept toward the camera, roofs (photographed when available) that slide away with height, lit windows at night. */
export class BuildingLayer {
  private tmpBuildings: Building[] = [];
  private drawn: Building[] = [];
  /** Buildings the last frame actually drew (after culling). */
  drawnBuildings = 0;
  /** Lit-window strokes gathered while drawing buildings, painted after the lighting pass. */
  litWindows: Path2D[] = [];
  private edgeBuf = new Float64Array(9 * 64);
  private edgeOrder: number[] = [];
  private roofView: AABB = { minX: 0, minY: 0, maxX: 0, maxY: 0 };

  constructor(private readonly m: MapContext) {}

  /**
   * 2.5D extrusion: the roof is the footprint scaled away from the camera centre
   * by (1 + heightFactor). Buildings are painted far → near and, inside each one,
   * camera-facing walls far → near, then the roof on top.
   */
  drawBuildings(ctx: CanvasRenderingContext2D, view: AABB, camX: number, camY: number, presetIndex: number, focusX: number, focusY: number): void {
    const preset = TIME_PRESETS[presetIndex]!;
    const padX = (view.maxX - view.minX) * 0.32,
      padY = (view.maxY - view.minY) * 0.32;
    const list = this.m.world.buildingGrid.query(view.minX - padX, view.minY - padY, view.maxX + padX, view.maxY + padY, (this.tmpBuildings.length = 0, this.tmpBuildings));
    const key = (b: Building): number => {
      const dx = Math.max(b.bbox.minX - camX, 0, camX - b.bbox.maxX),
        dy = Math.max(b.bbox.minY - camY, 0, camY - b.bbox.maxY);
      return dx * dx + dy * dy;
    };
    list.sort((a, b) => key(b) - key(a) || b.id - a.id);
    this.litWindows = [new Path2D(), new Path2D(), new Path2D(), new Path2D(), new Path2D(), new Path2D()];
    this.drawn.length = 0;
    const litFrac = preset.lights > 0 ? preset.windowsLit : 0;

    for (const b of list) {
      const g = this.m.geo.buildings[b.id]!;
      const s = 1 + g.hf;
      // roof bbox on screen: skip when it cannot reach the view
      const rMinX = camX + (b.bbox.minX - camX) * s,
        rMaxX = camX + (b.bbox.maxX - camX) * s,
        rMinY = camY + (b.bbox.minY - camY) * s,
        rMaxY = camY + (b.bbox.maxY - camY) * s;
      if (Math.min(b.bbox.minX, rMinX) > view.maxX || Math.max(b.bbox.maxX, rMaxX) < view.minX) continue;
      if (Math.min(b.bbox.minY, rMinY) > view.maxY || Math.max(b.bbox.maxY, rMaxY) < view.minY) continue;

      this.drawn.push(b);
      if (!b.canopy) this.drawWalls(ctx, b, g, camX, camY, presetIndex, litFrac);
      this.drawRoof(ctx, b, g, camX, camY, s, preset, focusX, focusY);
    }
    this.drawnBuildings = this.drawn.length;
  }

  /**
   * Night lighting helper: street-level lights (headlights, lamp pools) must not
   * spill onto rooftops, so roofs are reset to the ambient colour in the light layer.
   */
  maskRoofs(l: CanvasRenderingContext2D, camX: number, camY: number, color: string): void {
    l.fillStyle = color;
    for (const b of this.drawn) {
      if (b.canopy) continue;
      const g = this.m.geo.buildings[b.id]!;
      if (g.hf < 0.03) continue;
      const s = 1 + g.hf;
      l.save();
      l.transform(s, 0, 0, s, camX * (1 - s), camY * (1 - s));
      l.fill(g.path);
      l.restore();
    }
  }

  private wallColorsFor(b: Building, g: BuildingGfx, presetIndex: number): string[] {
    let colors = g.wallColors[presetIndex];
    if (!colors) {
      const preset = TIME_PRESETS[presetIndex]!;
      const sl = Math.hypot(preset.shadowDir[0], preset.shadowDir[1]) || 1;
      const sx = -preset.shadowDir[0] / sl,
        sy = -preset.shadowDir[1] / sl; // direction toward the sun
      colors = [];
      for (let i = 0; i < b.pts.length; i++) {
        const lit = clamp01(0.5 + 0.62 * (g.normals[i * 2]! * sx + g.normals[i * 2 + 1]! * sy));
        colors.push(shade(g.wall, lerp(preset.wallShade, preset.wallLit, lit)));
      }
      g.wallColors[presetIndex] = colors;
    }
    return colors;
  }

  private drawWalls(ctx: CanvasRenderingContext2D, b: Building, g: BuildingGfx, camX: number, camY: number, presetIndex: number, litFrac: number): void {
    const pts = b.pts,
      n = pts.length;
    const hf = g.hf;
    if (this.edgeBuf.length < n * 9) this.edgeBuf = new Float64Array(n * 9 * 2);
    const buf = this.edgeBuf;
    const order = this.edgeOrder;
    order.length = 0;
    let tallest = 0;
    for (let i = 0; i < n; i++) {
      const a = pts[i]!,
        c = pts[(i + 1) % n]!;
      // only walls whose outside faces the camera centre are visible
      const facing = (camX - a.x) * g.normals[i * 2]! + (camY - a.y) * g.normals[i * 2 + 1]!;
      if (facing <= 0) continue;
      const ax2 = a.x + (a.x - camX) * hf,
        ay2 = a.y + (a.y - camY) * hf,
        cx2 = c.x + (c.x - camX) * hf,
        cy2 = c.y + (c.y - camY) * hf;
      const h = (Math.hypot(ax2 - a.x, ay2 - a.y) + Math.hypot(cx2 - c.x, cy2 - c.y)) / 2;
      if (h < 1.2) continue;
      const o = i * 9;
      buf[o] = a.x;
      buf[o + 1] = a.y;
      buf[o + 2] = c.x;
      buf[o + 3] = c.y;
      buf[o + 4] = ax2;
      buf[o + 5] = ay2;
      buf[o + 6] = cx2;
      buf[o + 7] = cy2;
      const mx = (a.x + c.x) / 2 - camX,
        my = (a.y + c.y) / 2 - camY;
      buf[o + 8] = mx * mx + my * my;
      order.push(i);
      if (h > tallest) tallest = h;
    }
    if (order.length === 0) return;
    order.sort((p, q) => buf[q * 9 + 8]! - buf[p * 9 + 8]!);
    const colors = this.wallColorsFor(b, g, presetIndex);
    for (const i of order) {
      const o = i * 9;
      ctx.fillStyle = colors[i]!;
      ctx.beginPath();
      ctx.moveTo(buf[o]!, buf[o + 1]!);
      ctx.lineTo(buf[o + 2]!, buf[o + 3]!);
      ctx.lineTo(buf[o + 6]!, buf[o + 7]!);
      ctx.lineTo(buf[o + 4]!, buf[o + 5]!);
      ctx.closePath();
      ctx.fill();
    }
    // windows: glass bands per storey, cut into panes by wall-coloured piers.
    // Both sets of lines are interpolated between the footprint and the roof edge,
    // so the grid stays aligned in perspective.
    if (b.kind === 'utility') return this.eaves(ctx, order, buf);
    const levels = Math.min(b.levels, 14);
    const style = WINDOW_STYLE[b.kind] ?? WINDOW_STYLE.generic!;
    const pitch = style.pitch * M;
    ctx.lineCap = 'butt';
    for (const i of order) {
      const o = i * 9;
      const ax = buf[o]!, ay = buf[o + 1]!, cx = buf[o + 2]!, cy = buf[o + 3]!;
      const ax2 = buf[o + 4]!, ay2 = buf[o + 5]!, cx2 = buf[o + 6]!, cy2 = buf[o + 7]!;
      const len = Math.hypot(cx - ax, cy - ay);
      const per = (Math.hypot(ax2 - ax, ay2 - ay) + Math.hypot(cx2 - cx, cy2 - cy)) / 2 / levels;
      if (len < 3.2 * M || per < 2.4) continue;
      const m = Math.min(0.4, (0.7 * M) / len); // blank wall at each corner
      const nW = Math.max(1, Math.round((len * (1 - 2 * m)) / pitch));
      // glass bands
      ctx.beginPath();
      for (let k = 0; k < levels; k++) {
        const t = (k + 0.5) / levels;
        const lx = lerp(ax, ax2, t), ly = lerp(ay, ay2, t), rx = lerp(cx, cx2, t), ry = lerp(cy, cy2, t);
        ctx.moveTo(lerp(lx, rx, m), lerp(ly, ry, m));
        ctx.lineTo(lerp(lx, rx, 1 - m), lerp(ly, ry, 1 - m));
      }
      ctx.strokeStyle = g.glass;
      const thick = clamp(per * style.band, 1, 9);
      ctx.lineWidth = thick;
      ctx.stroke();
      // piers between panes (skip when they would be sub-pixel noise)
      const pierW = (len * (1 - 2 * m) / nW) * style.pier;
      if (nW > 1 && pierW > 1.2 && nW <= 80) {
        ctx.beginPath();
        for (let j = 1; j < nW; j++) {
          const u = m + ((1 - 2 * m) * j) / nW;
          const bx = lerp(ax, cx, u), by = lerp(ay, cy, u), tx = lerp(ax2, cx2, u), ty = lerp(ay2, cy2, u);
          ctx.moveTo(bx, by);
          ctx.lineTo(tx, ty);
        }
        ctx.strokeStyle = colors[i]!;
        ctx.lineWidth = pierW;
        ctx.stroke();
      }
      // lit panes for dusk / night (painted later, above the darkness layer)
      if (litFrac > 0 && per > 3) {
        const bucket = thick > 3.4 ? 3 : 0;
        for (let k = 0; k < levels; k++) {
          const t = (k + 0.5) / levels;
          const lx = lerp(ax, ax2, t), ly = lerp(ay, ay2, t), rx = lerp(cx, cx2, t), ry = lerp(cy, cy2, t);
          for (let j = 0; j < nW; j++) {
            const h = hash32(b.seed + i * 7919 + k * 131 + j * 17);
            if ((h % 1000) / 1000 >= litFrac) continue;
            const u0 = m + ((1 - 2 * m) * (j + style.pier * 0.5)) / nW,
              u1 = m + ((1 - 2 * m) * (j + 1 - style.pier * 0.5)) / nW;
            const lp = this.litWindows[bucket + ((h >>> 10) % 3)]!;
            lp.moveTo(lerp(lx, rx, u0), lerp(ly, ry, u0));
            lp.lineTo(lerp(lx, rx, u1), lerp(ly, ry, u1));
          }
        }
      }
    }
    this.eaves(ctx, order, buf);
  }

  /** Crisp ground line where each visible wall meets the street. */
  private eaves(ctx: CanvasRenderingContext2D, order: number[], buf: Float64Array): void {
    ctx.strokeStyle = 'rgba(0,0,0,0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const i of order) {
      const o = i * 9;
      ctx.moveTo(buf[o]!, buf[o + 1]!);
      ctx.lineTo(buf[o + 2]!, buf[o + 3]!);
    }
    ctx.stroke();
  }

  private drawRoof(
    ctx: CanvasRenderingContext2D, b: Building, g: BuildingGfx, camX: number, camY: number, s: number,
    preset: TimePreset, focusX: number, focusY: number,
  ): void {
    ctx.save();
    ctx.transform(s, 0, 0, s, camX * (1 - s), camY * (1 - s));
    if (b.canopy) {
      // open shelter: see-through when the player walks under it
      const under = pointInPolygon(focusX, focusY, b.pts);
      ctx.globalAlpha = under ? 0.35 : 0.92;
      ctx.fillStyle = g.roof;
      ctx.fill(g.path);
      ctx.save();
      ctx.clip(g.path);
      ctx.strokeStyle = CANOPY_FASCIA[b.seed % CANOPY_FASCIA.length]!;
      ctx.lineWidth = 2.2 * M;
      ctx.stroke(g.path);
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 0.5 * M;
      ctx.stroke(g.path);
      ctx.restore();
      ctx.strokeStyle = 'rgba(20,16,30,0.6)';
      ctx.lineWidth = 1.4;
      ctx.stroke(g.path);
      ctx.restore();
      return;
    }
    ctx.fillStyle = g.roof;
    ctx.fill(g.path);
    ctx.save();
    ctx.clip(g.path);
    const img = this.m.imagery;
    if (img) {
      // the real rooftop: the photo, slid back by how far this building leans in it
      const rv = this.roofView;
      rv.minX = b.bbox.minX;
      rv.minY = b.bbox.minY;
      rv.maxX = b.bbox.maxX;
      rv.maxY = b.bbox.maxY;
      img.draw(ctx, rv, this.m.frame.scale * s, -img.grid.leanX * b.height, -img.grid.leanY * b.height);
      ctx.strokeStyle = 'rgba(0,0,0,0.22)';
      ctx.lineWidth = 0.7 * M;
      ctx.stroke(g.path);
    } else {
      ctx.fillStyle = this.m.tex.pattern(g.tex, g.axis);
      ctx.fill(g.path);
    }
    if (img) {
      // nothing procedural on a photographed roof
    } else if (g.pitched) {
      // two slopes: darken the half facing away from the sun, then draw the ridge
      const c = Math.cos(g.axis),
        sn = Math.sin(g.axis);
      const side = -sn * -preset.shadowDir[0] + c * -preset.shadowDir[1] > 0 ? -1 : 1;
      const far = 4000;
      ctx.fillStyle = 'rgba(0,0,0,0.24)';
      ctx.beginPath();
      ctx.moveTo(b.center.x - c * far, b.center.y - sn * far);
      ctx.lineTo(b.center.x + c * far, b.center.y + sn * far);
      ctx.lineTo(b.center.x + c * far - sn * far * side, b.center.y + sn * far + c * far * side);
      ctx.lineTo(b.center.x - c * far - sn * far * side, b.center.y - sn * far + c * far * side);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,235,210,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(b.center.x - c * far, b.center.y - sn * far);
      ctx.lineTo(b.center.x + c * far, b.center.y + sn * far);
      ctx.stroke();
    } else {
      // parapet: light rim just inside the roof edge, darker gutter inside that
      ctx.strokeStyle = 'rgba(0,0,0,0.3)';
      ctx.lineWidth = 0.95 * M;
      ctx.stroke(g.path);
      ctx.strokeStyle = g.rim;
      ctx.lineWidth = 0.6 * M;
      ctx.stroke(g.path);
    }
    if (!img) for (const d of g.details) this.drawDetail(ctx, d, preset);
    if (g.label) {
      ctx.translate(b.center.x, b.center.y);
      let a = g.axis;
      if (a > Math.PI / 2) a -= Math.PI;
      if (a < -Math.PI / 2) a += Math.PI;
      ctx.rotate(a);
      ctx.font = `800 ${g.labelSize}px "Arial Narrow", "Helvetica Neue", Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      if (img) {
        // photos are busy: letter the name on a dark plate so it stays readable
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(10,10,16,0.62)';
        ctx.lineWidth = g.labelSize * 0.22;
        ctx.strokeText(g.label, 0, 0);
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
      } else {
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.fillText(g.label, 2, 3);
        ctx.fillStyle = 'rgba(255,255,255,0.62)';
      }
      ctx.fillText(g.label, 0, 0);
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(12,10,18,0.55)';
    ctx.lineWidth = 1.3;
    ctx.lineJoin = 'round';
    ctx.stroke(g.path);
    ctx.restore();
  }

  private drawDetail(ctx: CanvasRenderingContext2D, d: RoofDetail, preset: TimePreset): void {
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.rot);
    const w = d.w,
      h = d.h;
    const sh = (): void => {
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(-w / 2 + 3, -h / 2 + 3, w, h);
    };
    switch (d.kind) {
      case 'hvac':
        sh();
        ctx.fillStyle = '#c3c7cc';
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.strokeStyle = '#7d8288';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(-w / 2, -h / 2, w, h);
        ctx.fillStyle = '#4c5158';
        ctx.beginPath();
        ctx.arc(0, 0, Math.min(w, h) * 0.32, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#9aa0a8';
        ctx.beginPath();
        ctx.moveTo(-Math.min(w, h) * 0.3, 0);
        ctx.lineTo(Math.min(w, h) * 0.3, 0);
        ctx.moveTo(0, -Math.min(w, h) * 0.3);
        ctx.lineTo(0, Math.min(w, h) * 0.3);
        ctx.stroke();
        break;
      case 'skylight':
        ctx.fillStyle = '#e4e6e8';
        ctx.fillRect(-w / 2 - 1.5, -h / 2 - 1.5, w + 3, h + 3);
        ctx.fillStyle = preset.lights > 0 ? '#ffe7a6' : '#8fbdd4';
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.strokeStyle = 'rgba(255,255,255,0.6)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(0, -h / 2);
        ctx.lineTo(0, h / 2);
        ctx.stroke();
        break;
      case 'vent':
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath();
        ctx.arc(2, 2, w / 2, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#9da2a8';
        ctx.beginPath();
        ctx.arc(0, 0, w / 2, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#33363b';
        ctx.beginPath();
        ctx.arc(0, 0, w * 0.26, 0, TAU);
        ctx.fill();
        break;
      case 'stair':
        sh();
        ctx.fillStyle = '#8f8b84';
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.fillRect(-w / 2, -h / 2, w, h * 0.3);
        ctx.fillStyle = '#3b3d42';
        ctx.fillRect(w / 2 - 5, -h * 0.2, 4, h * 0.4);
        break;
      case 'tank':
        ctx.fillStyle = 'rgba(0,0,0,0.3)';
        ctx.beginPath();
        ctx.arc(3, 3, w / 2, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#7d8a94';
        ctx.beginPath();
        ctx.arc(0, 0, w / 2, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#aab4bc';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, w * 0.3, 0, TAU);
        ctx.stroke();
        break;
      case 'solar':
        ctx.fillStyle = '#1d2b4a';
        ctx.fillRect(-w / 2, -h / 2, w, h);
        ctx.strokeStyle = 'rgba(140,170,230,0.6)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        for (let i = 1; i < 4; i++) {
          ctx.moveTo(-w / 2 + (w * i) / 4, -h / 2);
          ctx.lineTo(-w / 2 + (w * i) / 4, h / 2);
        }
        ctx.moveTo(-w / 2, 0);
        ctx.lineTo(w / 2, 0);
        ctx.stroke();
        break;
      case 'helipad':
        ctx.fillStyle = 'rgba(40,44,50,0.85)';
        ctx.beginPath();
        ctx.arc(0, 0, w / 2, 0, TAU);
        ctx.fill();
        ctx.strokeStyle = '#f2c21a';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.arc(0, 0, w / 2 - 3, 0, TAU);
        ctx.stroke();
        ctx.strokeStyle = '#f4f4f0';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(-w * 0.16, -w * 0.2);
        ctx.lineTo(-w * 0.16, w * 0.2);
        ctx.moveTo(w * 0.16, -w * 0.2);
        ctx.lineTo(w * 0.16, w * 0.2);
        ctx.moveTo(-w * 0.16, 0);
        ctx.lineTo(w * 0.16, 0);
        ctx.stroke();
        break;
    }
    ctx.restore();
  }

  /** Warm glowing windows, painted after the darkness layer so they stay bright. */
  drawLitWindows(ctx: CanvasRenderingContext2D): void {
    if (this.litWindows.length < 6) return;
    ctx.lineCap = 'butt';
    const colors = ['rgba(255,208,120,0.95)', 'rgba(255,236,186,0.92)', 'rgba(150,210,255,0.85)'];
    for (let i = 0; i < 6; i++) {
      ctx.strokeStyle = colors[i % 3]!;
      ctx.lineWidth = i < 3 ? 2.3 : 4.2;
      ctx.stroke(this.litWindows[i]!);
    }
  }
}

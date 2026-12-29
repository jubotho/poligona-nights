import { M, TAU, dist } from '../../core/math';
import type { AABB } from '../../core/math';
import { BOOTH, LINE } from '../../data/booths';
import { MAP_ZOOM } from '../../data/map';
import { TEXT } from '../../data/text';
import type { Slot } from '../../game/Slot';
import type { WorldMap } from '../../world/WorldMap';
import type { MapLayer } from './MapLayer';
import { rr, UI } from './kit';
import type { HudKit } from './kit';

/** Seconds the city under the booths is kept before it is drawn again (the photos of it come in as they load). */
const REDRAW = 1;

/**
 * The map over the line's card (game/Line.ts): the booth the player stands at and every booth
 * of theirs the line goes to, all in sight at once, a thread from here to each. A press on a
 * booth is the press of its row on the card (`ui.choiceMarks`).
 */
export class LineMap {
  /** The city under the booths, drawn once for a view and kept: each frame draws only the threads and the booths over it. */
  private base: { canvas: HTMLCanvasElement; key: string; at: number } | null = null;

  constructor(
    private readonly k: HudKit,
    private readonly map: MapLayer,
    private readonly world: WorldMap,
  ) {}

  draw(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const rows = me.line.rows();
    const p = me.player;
    const here = me.g.booths.find((b) => dist(b.x, b.y, p.x, p.y) <= LINE.reach * M);
    const card = me.ui.dialogRect;
    if (!rows.length || !here || !card) return;
    const u = this.k.u;
    // the room over the card, clear of the edges (and of a phone's notch)
    const x0 = 16 + this.k.inset.l,
      y0 = 16 + this.k.inset.t,
      pw = w - 32 - this.k.inset.l - this.k.inset.r,
      ph = card.y - 14 - y0;
    if (pw < 160 || ph < 110) return;
    const pts = [here, ...rows.map((r) => r.booth)];
    const box: AABB = { minX: Math.min(...pts.map((b) => b.x)), minY: Math.min(...pts.map((b) => b.y)), maxX: Math.max(...pts.map((b) => b.x)), maxY: Math.max(...pts.map((b) => b.y)) };
    const cx = (box.minX + box.maxX) / 2,
      cy = (box.minY + box.maxY) / 2;
    // every booth inside, with room round them for their names
    const z = Math.max(MAP_ZOOM.far, Math.min(MAP_ZOOM.in / 4, (pw - 150 * u) / (box.maxX - box.minX + 1), (ph - 130 * u) / (box.maxY - box.minY + 1)));
    const sx = (wx: number): number => (wx - cx) * z + x0 + pw / 2;
    // (a little low: a booth's name stands over it)
    const sy = (wy: number): number => (wy - cy) * z + y0 + ph / 2 + 12 * u;

    c.save();
    rr(c, x0, y0, pw, ph, 12);
    c.clip();
    const ratio = c.getTransform().a || 1;
    const key = [Math.round(pw), Math.round(ph), Math.round(cx), Math.round(cy), z.toFixed(5), this.world.rev, ratio].join('|');
    let base = this.base;
    if (!base || base.key !== key || this.k.t - base.at > REDRAW) {
      const canvas = base?.canvas ?? document.createElement('canvas');
      canvas.width = Math.ceil(pw * ratio);
      canvas.height = Math.ceil(ph * ratio);
      const b = canvas.getContext('2d')!;
      b.setTransform(ratio, 0, 0, ratio, 0, 0);
      b.fillStyle = '#060b12';
      b.fillRect(0, 0, pw, ph);
      const view: AABB = { minX: cx - pw / 2 / z, minY: cy - (ph / 2 + 12 * u) / z, maxX: cx + pw / 2 / z, maxY: cy + ph / 2 / z };
      b.save();
      b.translate(pw / 2, ph / 2 + 12 * u);
      b.scale(z, z);
      b.translate(-cx, -cy);
      this.map.draw(b, view, z, false);
      b.restore();
      // the city under the line's green
      b.fillStyle = 'rgba(3,22,12,0.5)';
      b.fillRect(0, 0, pw, ph);
      base = this.base = { canvas, key, at: this.k.t };
    }
    c.drawImage(base.canvas, x0, y0, pw, ph);

    const hx = sx(here.x),
      hy = sy(here.y);
    const hover = me.dialog.hover;
    for (const r of rows) {
      const x = sx(r.booth.x),
        y = sy(r.booth.y);
      const on = hover === r.i;
      // the thread from here to it, running that way
      c.strokeStyle = BOOTH.green;
      c.globalAlpha = on ? 0.95 : 0.5;
      c.lineWidth = (on ? 3 : 2) * u;
      c.setLineDash([9 * u, 7 * u]);
      c.lineDashOffset = -this.k.t * 34 * u;
      c.beginPath();
      c.moveTo(hx, hy);
      c.lineTo(x, y);
      c.stroke();
      c.setLineDash([]);
      c.lineDashOffset = 0;
      c.globalAlpha = 1;
      const t = (this.k.t * 0.9 + r.i * 0.37) % 1;
      c.strokeStyle = `rgba(61,255,138,${1 - t})`;
      c.lineWidth = 2;
      c.beginPath();
      c.arc(x, y, 9 * u + t * 16 * u, 0, TAU);
      c.stroke();
      this.k.phoneIcon(c, { x, y, in: true }, 'own', (on ? 1.9 : 1.5) * u);
      this.k.text(c, `${r.i + 1}  ${r.booth.name}`.toUpperCase(), x, y - 20 * u, `800 ${13 * u}px ${UI}`, on ? '#ffffff' : BOOTH.green, 'center');
      // a finger's worth round it
      const s = 30 * u;
      me.ui.choiceMarks.push({ rect: { x: x - s, y: y - s - 10 * u, w: s * 2, h: s * 2 + 10 * u }, i: r.i });
    }
    this.k.phoneIcon(c, { x: hx, y: hy, in: true }, 'own', 1.3 * u);
    this.k.text(c, TEXT.line.here, hx, hy + 26 * u, `800 ${11 * u}px ${UI}`, '#ffffff', 'center');
    c.restore();
    rr(c, x0, y0, pw, ph, 12);
    c.strokeStyle = 'rgba(61,255,138,0.45)';
    c.lineWidth = 1.5;
    c.stroke();
  }
}

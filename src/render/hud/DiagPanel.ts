import type { Slot } from '../../game/Slot';
import { TEXT } from '../../data/text';
import type { DiagReading } from '../Diagnostics';
import { CYAN, MONO, PANEL, rr, type HudKit } from './kit';

/** A reading of the panel's that says something is wrong (amber). */
const WARN = '#ffc233';

/**
 * The diagnostics panel (`DIAG`, measured by `render/Diagnostics.ts`): a line a reading, in
 * a dark box. On a computer under the minimap; on a phone in the middle strip, between the
 * thumbs' buttons, its letters as small as the strip needs.
 */
export class DiagPanel {
  constructor(private readonly k: HudKit) {}

  draw(c: CanvasRenderingContext2D, me: Slot, w: number, h: number, d: DiagReading): void {
    const k = this.k;
    const T = TEXT.diag;
    const lines: [string, boolean][] = [
      [T.frames(d.fps, d.frameMs, d.worstMs), d.fps < 30],
      [T.cpu(d.busy, d.simMs, d.drawMs), d.busy > 0.8],
    ];
    if (d.stalls) lines.push([T.stalls(d.stalls.n, d.stalls.ms), d.stalls.ms > 100]);
    if (d.pressure) lines.push([T.pressure(d.pressure), d.pressure === 'serious' || d.pressure === 'critical']);
    lines.push([T.gpu(d.gpu?.busy ?? null, d.gpu?.ms ?? null), (d.gpu?.busy ?? 0) > 0.8]);
    lines.push([T.draws(d.draws.calls, d.draws.triangles, d.draws.geometries, d.draws.textures), false]);
    lines.push([T.memory(d.memory?.usedMb ?? null, d.memory?.limitMb ?? null, d.deviceGb), !!d.memory && d.memory.usedMb / d.memory.limitMb > 0.8]);
    if (d.tiles) {
      const t = d.tiles;
      lines.push([T.tiles(t.n, t.mb, t.maxMb, t.coarser), t.mb / t.maxMb > 0.9]);
      lines.push([T.tileFlow(t.asked, t.again, t.loading, t.parsing), t.again > 5]);
    }
    if (d.tileCache) lines.push([T.tileCache(d.tileCache.hits, d.tileCache.misses, d.tileCache.kb), false]);
    const r = d.requests;
    lines.push([T.requests(r.n, r.net, r.kb), r.n > 200]);
    if (r.kinds.length) lines.push([`         ${r.kinds.map(([kind, n]) => T.kind(T.kinds[kind] ?? kind, n)).join(' · ')}`, false]);
    lines.push([T.link(d.link?.type ?? null, d.link?.mbps ?? null, d.link?.rtt ?? null), false]);
    if (d.server) lines.push([T.server(d.server.answerMs, d.server.gapMs, d.server.downKb, d.server.upKb), d.server.answerMs > 250 || d.server.gapMs > 300]);

    const title = `${T.title} · ${k.touch ? T.hideTouch : T.hideKeys}`;
    // where it goes, and how wide it may be
    const mini = me.ui.minimapRect;
    const x = k.touch ? w * 0.29 : (mini?.x ?? 16);
    const y = k.touch ? k.inset.t + h * 0.13 : (mini ? mini.y + mini.h + 12 : 16);
    const room = k.touch ? w * 0.46 : Math.min(w * 0.6, 760);
    // the letters: as large as they may be, as small as the longest line needs
    let px = k.touch ? 10 * k.u : 12;
    c.font = `600 ${px}px ${MONO}`;
    const widest = Math.max(...lines.map(([s]) => c.measureText(s).width), c.measureText(title).width);
    if (widest > room - 16) px = Math.max(7, (px * (room - 16)) / widest);
    const font = `600 ${px}px ${MONO}`;
    c.font = font;
    const lh = px * 1.32;
    const bw = Math.min(room, Math.max(...lines.map(([s]) => c.measureText(s).width), c.measureText(title).width) + 16);
    const bh = lh * (lines.length + 1) + 12;
    c.fillStyle = PANEL;
    rr(c, x, y, bw, bh, 6);
    c.fill();
    k.text(c, title, x + 8, y + 6 + lh * 0.8, `700 ${px}px ${MONO}`, CYAN, 'left', false);
    lines.forEach(([s, warn], i) => k.text(c, s, x + 8, y + 6 + lh * (i + 1.8), font, warn ? WARN : '#ffffff', 'left', false));
  }
}

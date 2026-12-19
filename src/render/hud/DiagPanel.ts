import type { Slot } from '../../game/Slot';
import { TEXT } from '../../data/text';
import type { DiagReading } from '../Diagnostics';
import { CYAN, MONO, PANEL, rr, type HudKit } from './kit';

/** A reading of the panel's that says something is wrong (amber). */
const WARN = '#ffc233';

/**
 * The diagnostics panel (`DIAG`, measured by `render/Diagnostics.ts`): the few readings that
 * matter most, a line each, in a dark box (all the rest goes to our server's log:
 * `render/DiagReport.ts`). On a computer under the minimap; on a phone in the middle strip, between the
 * thumbs' buttons, its letters as small as the strip needs.
 */
export class DiagPanel {
  constructor(private readonly k: HudKit) {}

  draw(c: CanvasRenderingContext2D, me: Slot, w: number, h: number, d: DiagReading): void {
    const k = this.k;
    const T = TEXT.diag;
    const lines: [string, boolean][] = [
      [T.frames(d.fps, d.frameMs, d.worstMs), d.fps < 30],
      [T.load(d.busy, d.pressure, d.gpu?.busy ?? null), d.busy > 0.8 || (d.gpu?.busy ?? 0) > 0.8 || d.pressure === 'serious' || d.pressure === 'critical'],
      [T.memory(d.memory?.usedMb ?? null, d.memory?.limitMb ?? null), !!d.memory && d.memory.usedMb / d.memory.limitMb > 0.8],
      [T.requests(d.requests.n, d.requests.net, d.requests.kb), d.requests.n > 200],
      [T.link(d.link?.type ?? null, d.link?.mbps ?? null, d.server?.answerMs ?? null), (d.server?.answerMs ?? 0) > 250],
    ];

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

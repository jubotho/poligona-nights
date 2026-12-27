import { clamp01 } from '../../core/math';
import { HINTS, KEY_HINTS } from '../../data/hints';
import { TEXT } from '../../data/text';
import type { Slot } from '../../game/Slot';
import { AMBER, CYAN, UI, fit, rr } from './kit';
import type { HudKit } from './kit';
import { cap, caps, capsWidth, drawKeyLines, keyLines } from './keyText';
import type { KeyLines } from './keyText';

/** The list of keys, in units of u: a row's height, the margins, the room for a row's words, the title's line; `top`: the part of the screen's height it stays under. */
const LIST = { row: 23, pad: 10, words: 212, title: 20, text: 12.5, top: 0.4 };
/** A tip's card, in units of u: its margins, its heading's line, a line of its words and their size; the widest it gets on a phone. */
const CARD = { pad: 11, head: 17, line: 18, text: 13, phone: 400 };

/**
 * What the player is shown of what the game can do (`game/Hints.ts`, `src/data/hints.ts`).
 * On a computer, low on the left: the list of keys for what they are doing now, each key as
 * its cap (what [F] would do here stands out, in the prompt's own words), and over it the
 * tip of the moment. A phone has its buttons for a list; its tip is a card at the top in
 * the middle, under what is to be done.
 */
export class HintsHud {
  /** The caps' column, as wide as the widest row of them, at the scale it was measured for. */
  private col = 0;
  private colU = 0;
  /** The tip's words laid out, and what for. */
  private laid: KeyLines | null = null;
  private laidFor = '';

  constructor(private readonly k: HudKit) {}

  /** In play. `top`: how far down the screen what is to be done comes; `low`: how far up a character's message reaches in the corner (`h`: none). */
  draw(c: CanvasRenderingContext2D, me: Slot, w: number, h: number, top: number, low: number): void {
    const k = this.k;
    if (k.touch) {
      // a banner comes down over the same place
      if (me.hints.busy()) return;
      this.tip(c, me, w / 2, Math.max(16, top + 6 * k.u) + 36 * k.u, Math.min(CARD.phone * k.u, w - 2 * (220 * k.u + 30)), true);
      return;
    }
    const u = k.u;
    const x = 16,
      wide = (2 * LIST.pad + this.column(c) + 10 + LIST.words) * u;
    // over a character's message, which has the corner while it is read
    const listTop = this.keys(c, me, x, Math.min(h - 16, low - 8 * u), wide, h);
    this.tip(c, me, x, listTop - 8 * u, wide, false);
  }

  /** The widest row of caps, in units of u. */
  private column(c: CanvasRenderingContext2D): number {
    const u = this.k.u;
    if (this.colU !== u) {
      this.colU = u;
      this.col = 0;
      for (const d of KEY_HINTS) this.col = Math.max(this.col, capsWidth(c, d.keys, u) / u);
    }
    return this.col;
  }

  /** The list of keys, its bottom-left corner at `x`, `bottom`; answers where its top is. */
  private keys(c: CanvasRenderingContext2D, me: Slot, x: number, bottom: number, wide: number, h: number): number {
    let rows = me.hints.keys();
    if (!rows.length) return bottom;
    const k = this.k;
    const u = k.u;
    const level = me.hints.level;
    const height = (n: number): number => (LIST.title + (n + 1) * LIST.row + LIST.pad + 4) * u;
    // a short window: only the main ones, so the list keeps out of the minimap's part of the screen
    if (bottom - height(rows.length) < LIST.top * h) rows = rows.filter((d) => d.main);
    const tall = height(rows.length);
    const y = bottom - tall;
    c.globalAlpha = 0.94;
    rr(c, x, y, wide, tall, 9 * u);
    c.fillStyle = 'rgba(10,9,22,0.72)';
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.14)';
    c.lineWidth = 1.2;
    c.stroke();
    k.text(c, TEXT.hints.keys, x + LIST.pad * u, y + 15 * u, `800 ${9.5 * u}px ${UI}`, AMBER, 'left', false);
    const tx = x + (LIST.pad + this.col + 10) * u,
      room = wide - (2 * LIST.pad + this.col + 10) * u;
    let my = y + (LIST.title + LIST.row / 2) * u;
    for (const d of rows) {
      const glow = !!d.glow;
      if (glow) {
        // a band behind the row that matters now, breathing
        c.globalAlpha = 0.1 + 0.07 * Math.sin(k.t * 4);
        rr(c, x + 4 * u, my - (LIST.row / 2 - 1) * u, wide - 8 * u, (LIST.row - 2) * u, 5 * u);
        c.fillStyle = CYAN;
        c.fill();
        c.globalAlpha = 0.94;
      }
      caps(c, k, d.keys, x + LIST.pad * u, my, glow);
      const font = `${glow ? 700 : 600} ${LIST.text * u}px ${UI}`;
      c.font = font;
      k.text(c, fit(c, d.context ? me.interaction.prompt : d.text, room), tx, my + LIST.text * u * 0.36, font, glow ? '#ffffff' : 'rgba(255,255,255,0.86)', 'left', false);
      my += LIST.row * u;
    }
    // the last row: the key that shows more or less of all this
    c.strokeStyle = 'rgba(255,255,255,0.12)';
    c.beginPath();
    c.moveTo(x + LIST.pad * u, my - (LIST.row / 2) * u + 1);
    c.lineTo(x + wide - LIST.pad * u, my - (LIST.row / 2) * u + 1);
    c.stroke();
    my += 3 * u;
    c.globalAlpha = 0.62;
    cap(c, k, HINTS.key, x + LIST.pad * u, my);
    k.text(c, TEXT.hints.next[level], tx, my + 11.5 * u * 0.36, `600 ${11.5 * u}px ${UI}`, '#ffffff', 'left', false);
    c.globalAlpha = 1;
    return y;
  }

  /**
   * The tip of the moment, `wide` at most. A computer's stands on `y` from `x` to the right;
   * a phone's hangs from `y`, about `x`.
   */
  private tip(c: CanvasRenderingContext2D, me: Slot, x: number, y: number, wide: number, phone: boolean): void {
    const t = me.hints.tip;
    if (!t || wide < 150) return;
    const k = this.k;
    const u = k.u;
    const T = HINTS.tips;
    const age = me.hints.tipAge;
    const a = clamp01(age / T.fade) * clamp01((T.stay - age) / T.fade);
    if (a <= 0) return;
    const key = `${t.id}|${Math.round(wide)}|${u}`;
    if (this.laidFor !== key || !this.laid) {
      this.laid = keyLines(c, me.hints.words(t), wide - 2 * CARD.pad * u - 4 * u, CARD.text, u);
      this.laidFor = key;
    }
    const l = this.laid;
    const color = t.kind === 'fact' ? AMBER : CYAN;
    const head = TEXT.hints[t.kind];
    c.font = `800 ${10 * u}px ${UI}`;
    // a phone's card is only as wide as its words
    const pw = phone ? Math.max(l.w, c.measureText(head).width) + (2 * CARD.pad + 4) * u : wide,
      ph = (CARD.pad + CARD.head + l.lines.length * CARD.line + CARD.pad - 5) * u;
    const px = phone ? x - pw / 2 : x - (1 - a) * 14 * u,
      py = phone ? y - (1 - a) * 8 * u : y - ph;
    c.globalAlpha = a;
    rr(c, px, py, pw, ph, 9 * u);
    c.fillStyle = 'rgba(10,9,22,0.86)';
    c.fill();
    c.strokeStyle = color;
    c.lineWidth = 1.4;
    c.stroke();
    // a bar in its colour down the left
    rr(c, px + 4 * u, py + 6 * u, 3 * u, ph - 12 * u, 1.5 * u);
    c.fillStyle = color;
    c.fill();
    const tx = px + (CARD.pad + 4) * u;
    k.text(c, head, tx, py + (CARD.pad + 8) * u, `800 ${10 * u}px ${UI}`, color, 'left', false);
    drawKeyLines(c, k, l, tx, py + (CARD.pad + CARD.head + CARD.line / 2 - 2) * u, CARD.line * u, CARD.text, '#ffffff');
    c.globalAlpha = 1;
  }
}

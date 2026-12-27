import { CYAN, MONO, UI, rr } from './kit';
import type { HudKit } from './kit';

/**
 * Keys drawn as their caps, alone (the list of keys) or inside a sentence (a tip's
 * `[F]`): `render/hud/HintsHud.ts` and the menus' "did you know" share them.
 */

/** A cap's height, its letters and its padding, in units of u. */
const CAP = { h: 17, font: 10.5, pad: 5.5, gap: 3 };

const capFont = (u: number): string => `800 ${CAP.font * u}px ${MONO}`;

/** How wide a key's cap is. */
export function capWidth(c: CanvasRenderingContext2D, label: string, u: number): number {
  c.font = capFont(u);
  return Math.max(CAP.h * u, c.measureText(label).width + 2 * CAP.pad * u);
}

/** How wide a row of caps is. */
export function capsWidth(c: CanvasRenderingContext2D, keys: readonly string[], u: number): number {
  let w = 0;
  for (const key of keys) w += capWidth(c, key, u) + CAP.gap * u;
  return w - CAP.gap * u;
}

/** A key's cap with its left edge at `x`, its middle at `my`; `glow`: filled. Answers its width. */
export function cap(c: CanvasRenderingContext2D, k: HudKit, label: string, x: number, my: number, glow = false): number {
  const u = k.u;
  const w = capWidth(c, label, u),
    h = CAP.h * u;
  rr(c, x, my - h / 2, w, h, 4 * u);
  c.fillStyle = glow ? CYAN : 'rgba(255,255,255,0.13)';
  c.fill();
  c.strokeStyle = glow ? '#d6f8ff' : 'rgba(255,255,255,0.38)';
  c.lineWidth = 1;
  c.stroke();
  k.text(c, label, x + w / 2, my + CAP.font * u * 0.36, capFont(u), glow ? '#06121a' : '#ffffff', 'center', false);
  return w;
}

/** A row of caps from `x`; answers where it ends. */
export function caps(c: CanvasRenderingContext2D, k: HudKit, keys: readonly string[], x: number, my: number, glow = false): number {
  for (const key of keys) x += cap(c, k, key, x, my, glow) + CAP.gap * k.u;
  return x - CAP.gap * k.u;
}

/** A piece of a sentence: a word, or a key's cap; `space`: a space stands before it (a line may break there). */
interface Piece {
  key: boolean;
  text: string;
  w: number;
  space: boolean;
}

/** A sentence laid out in lines no wider than asked. */
export interface KeyLines {
  lines: Piece[][];
  /** The widest line. */
  w: number;
}

/**
 * `text` broken into lines no wider than `maxW`, in letters of `size` (units of u); what
 * stands in square brackets is a key's cap: `Вдигни го с [F].`
 */
export function keyLines(c: CanvasRenderingContext2D, text: string, maxW: number, size: number, u: number): KeyLines {
  const font = `600 ${size * u}px ${UI}`;
  const pieces: Piece[] = [];
  let space = false;
  for (const part of text.split(/(\[[^\]]+\])/)) {
    if (part.startsWith('[') && part.endsWith(']')) {
      const label = part.slice(1, -1);
      pieces.push({ key: true, text: label, w: capWidth(c, label, u), space });
      space = false;
      continue;
    }
    c.font = font;
    for (const [i, word] of part.split(' ').entries()) {
      if (i > 0) space = true;
      if (!word) continue;
      pieces.push({ key: false, text: word, w: c.measureText(word).width, space });
      space = false;
    }
  }
  c.font = font;
  const gap = c.measureText(' ').width;
  const lines: Piece[][] = [];
  let line: Piece[] = [];
  let lw = 0,
    widest = 0;
  for (const p of pieces) {
    const add = (line.length && p.space ? gap : 0) + p.w;
    if (line.length && p.space && lw + add > maxW) {
      lines.push(line);
      widest = Math.max(widest, lw);
      line = [];
      lw = 0;
    }
    lw += (line.length && p.space ? gap : 0) + p.w;
    line.push(p);
  }
  if (line.length) {
    lines.push(line);
    widest = Math.max(widest, lw);
  }
  return { lines, w: widest };
}

/** Lines of `keyLines` from `x`, the first one's middle at `my`, `step` apart; `centre`: each line about `x`. */
export function drawKeyLines(c: CanvasRenderingContext2D, k: HudKit, l: KeyLines, x: number, my: number, step: number, size: number, color: string, centre = false): void {
  const u = k.u;
  const font = `600 ${size * u}px ${UI}`;
  c.font = font;
  const gap = c.measureText(' ').width;
  for (const line of l.lines) {
    let lx = x;
    if (centre) {
      let lw = 0;
      for (const [i, p] of line.entries()) lw += (i && p.space ? gap : 0) + p.w;
      lx = x - lw / 2;
    }
    for (const [i, p] of line.entries()) {
      if (i && p.space) lx += gap;
      if (p.key) cap(c, k, p.text, lx, my);
      else k.text(c, p.text, lx, my + size * u * 0.36, font, color, 'left', false);
      lx += p.w;
    }
    my += step;
  }
}

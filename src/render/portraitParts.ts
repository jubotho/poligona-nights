import { TAU, shade } from '../core/math';
import type { PortraitSpec } from '../data/characters';

/** A face being drawn: the 100×100 design space, its centre line and half width. */
export interface Face {
  c: CanvasRenderingContext2D;
  p: PortraitSpec;
  cx: number;
  /** Half the face's width. */
  jw: number;
}

/** The hair on top of the head, from the hairline back, in the hair colour (set by the caller). */
function top({ c, cx, jw }: Face, depth: number, hairline: number): void {
  c.beginPath();
  c.moveTo(cx - jw - 1.5, hairline + 6);
  c.quadraticCurveTo(cx - jw - 2, 12 - depth, cx, 11 - depth);
  c.quadraticCurveTo(cx + jw + 2, 12 - depth, cx + jw + 1.5, hairline + 6);
  c.quadraticCurveTo(cx + jw * 0.5, hairline - 3, cx, hairline);
  c.quadraticCurveTo(cx - jw * 0.5, hairline - 3, cx - jw - 1.5, hairline + 6);
  c.closePath();
  c.fill();
}

/** Hair styles, drawn over the head. A new style is one entry (and its name in `PortraitSpec`). */
export const HAIR: Record<PortraitSpec['hairStyle'], (f: Face) => void> = {
  short: (f) => top(f, 1.5, 24),
  buzz: (f) => {
    f.c.globalAlpha = 0.55;
    top(f, 0, 22);
    f.c.globalAlpha = 1;
  },
  slick: (f) => {
    const { c, cx } = f;
    top(f, 2, 21);
    c.strokeStyle = 'rgba(255,255,255,0.18)';
    c.lineWidth = 1;
    c.beginPath();
    for (let i = -2; i <= 2; i++) {
      c.moveTo(cx + i * 6, 12);
      c.quadraticCurveTo(cx + i * 7 + 3, 17, cx + i * 8 + 5, 22);
    }
    c.stroke();
  },
  long: (f) => top(f, 2.5, 24),
  bun: (f) => {
    top(f, 2, 23);
    f.c.beginPath();
    f.c.arc(f.cx + 2, 8, 9, 0, TAU);
    f.c.fill();
  },
  curly: (f) => {
    const { c, cx, jw } = f;
    for (let i = 0; i < 11; i++) {
      const a = Math.PI + (i / 10) * Math.PI;
      c.beginPath();
      c.arc(cx + Math.cos(a) * (jw + 1), 24 + Math.sin(a) * 13, 6.2, 0, TAU);
      c.fill();
    }
    top(f, 0, 23);
  },
  bald: ({ c, cx, jw }) => {
    // thin ring of hair above the ears
    c.fillRect(cx - jw - 2.5, 33, 4, 10);
    c.fillRect(cx + jw - 1.5, 33, 4, 10);
  },
  /** Short at the sides, a high forehead, the top brushed up and over to one side. */
  quiff: (f) => {
    const { c, cx, jw, p } = f;
    // short at the sides down to the ears
    c.fillRect(cx - jw - 2, 22, 3.5, 14);
    c.fillRect(cx + jw - 1.5, 22, 3.5, 14);
    // the top: up from a high hairline, highest over one brow, brushed over to the other side
    c.beginPath();
    c.moveTo(cx - jw - 2, 27);
    c.quadraticCurveTo(cx - jw - 3, 9, cx - 6, 4);
    c.quadraticCurveTo(cx + 2, 1.5, cx + jw * 0.7, 6.5);
    c.quadraticCurveTo(cx + jw + 3, 11, cx + jw + 2, 27);
    c.quadraticCurveTo(cx + jw * 0.75, 19.5, cx + 3, 20.5);
    c.quadraticCurveTo(cx - 4, 19, cx - 7, 21.5);
    c.quadraticCurveTo(cx - jw * 0.8, 19, cx - jw - 2, 27);
    c.closePath();
    c.fill();
    // light on the strands, following the sweep
    c.strokeStyle = shade(p.hair, 0.3);
    c.lineWidth = 1;
    c.globalAlpha = 0.7;
    c.beginPath();
    for (let i = 0; i < 4; i++) {
      const x0 = cx - jw * 0.65 + i * jw * 0.38;
      c.moveTo(x0, 19.5);
      c.quadraticCurveTo(x0 - 1, 10 - i, x0 + 7, 6 + i * 0.8);
    }
    c.stroke();
    c.globalAlpha = 1;
  },
};

/** The moustache over the mouth; `droop` pulls its ends down to the corners of the lips. */
function moustache({ c, cx }: Face, col: string, droop = 0): void {
  c.fillStyle = col;
  c.beginPath();
  c.moveTo(cx - 9 - droop * 0.5, 53.5 + droop * 2.6);
  c.quadraticCurveTo(cx - 4, 48.5, cx, 50.5);
  c.quadraticCurveTo(cx + 4, 48.5, cx + 9 + droop * 0.5, 53.5 + droop * 2.6);
  c.quadraticCurveTo(cx + 4, 52.5, cx, 53);
  c.quadraticCurveTo(cx - 4, 52.5, cx - 9 - droop * 0.5, 53.5 + droop * 2.6);
  c.fill();
}

/** Facial hair, drawn before the mouth. A new style is one entry (and its name in `PortraitSpec`). */
export const BEARDS: Record<PortraitSpec['beard'], (f: Face, col: string) => void> = {
  none: () => {},
  stubble: (f, col) => cheeks(f, col, 0.28),
  full: (f, col) => {
    cheeks(f, col, 0.95);
    moustache(f, col);
  },
  mustache: (f, col) => moustache(f, col),
  goatee: (f, col) => {
    const { c, cx } = f;
    c.fillStyle = col;
    c.beginPath();
    c.moveTo(cx - 6, 55);
    c.quadraticCurveTo(cx, 52, cx + 6, 55);
    c.quadraticCurveTo(cx + 5, 67, cx, 68);
    c.quadraticCurveTo(cx - 5, 67, cx - 6, 55);
    c.fill();
    moustache(f, col);
  },
  /** A thin moustache down to the corners of the lips, a patch under the lip, a short beard on the chin: not joined. */
  vandyke: (f, col) => {
    const { c, cx, jw } = f;
    cheeks(f, col, 0.12);
    // thin and sparse, its ends down to the corners of the lips
    c.strokeStyle = col;
    c.lineCap = 'round';
    c.globalAlpha = 0.85;
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(cx - 7.4, 56.2);
    c.quadraticCurveTo(cx - 6.8, 53.4, cx - 3, 53.2);
    c.quadraticCurveTo(cx, 52.6, cx + 3, 53.2);
    c.quadraticCurveTo(cx + 6.8, 53.4, cx + 7.4, 56.2);
    c.stroke();
    c.globalAlpha = 1;
    c.fillStyle = col;
    // the patch under the lower lip
    c.beginPath();
    c.moveTo(cx - 1.8, 60.2);
    c.lineTo(cx + 1.8, 60.2);
    c.lineTo(cx, 62.6);
    c.closePath();
    c.fill();
    // the chin, short and a little see-through
    c.globalAlpha = 0.88;
    c.beginPath();
    c.moveTo(cx - jw * 0.42, 62.4);
    c.quadraticCurveTo(cx, 60.8, cx + jw * 0.42, 62.4);
    c.quadraticCurveTo(cx + jw * 0.4, 67.5, cx, 68.6);
    c.quadraticCurveTo(cx - jw * 0.4, 67.5, cx - jw * 0.42, 62.4);
    c.fill();
    c.globalAlpha = 1;
  },
};

/** Hair along the jaw and the cheeks (a full beard, or stubble when faint). */
function cheeks({ c, cx, jw }: Face, col: string, alpha: number): void {
  c.fillStyle = col;
  c.globalAlpha = alpha;
  c.beginPath();
  c.moveTo(cx - jw + 0.5, 44);
  c.lineTo(cx - jw + 1, 51);
  c.quadraticCurveTo(cx - jw * 0.72, 67, cx, 68);
  c.quadraticCurveTo(cx + jw * 0.72, 67, cx + jw - 1, 51);
  c.lineTo(cx + jw - 0.5, 44);
  c.quadraticCurveTo(cx + jw * 0.6, 52, cx + 7, 51);
  c.lineTo(cx - 7, 51);
  c.quadraticCurveTo(cx - jw * 0.6, 52, cx - jw + 0.5, 44);
  c.closePath();
  c.fill();
  c.globalAlpha = 1;
}

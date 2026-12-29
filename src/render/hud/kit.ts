import { TAU } from '../../core/math';
import { BOOTH } from '../../data/booths';
import type { BoothLook } from '../../game/Interaction';
import { PLACE_MARK } from '../../data/interiors';
import type { PlaceMarkKind } from '../../data/interiors';
import { logoImage, logoOf } from '../logos';
import type { Slot } from '../../game/Slot';
/** Shared look of the HUD: fonts, colours, panels, text and small icons. */
export const DISPLAY = 'Impact, "Arial Narrow Bold", "Helvetica Neue", sans-serif';
export const UI = '"Avenir Next", "Segoe UI", "Helvetica Neue", Arial, sans-serif';
export const MONO = '"SF Mono", Menlo, Consolas, "Courier New", monospace';
export const PINK = '#ff2e88';
export const CYAN = '#28e0ff';
export const AMBER = '#ffc233';
export const GREEN = '#7ee081';
export const PANEL = 'rgba(10,9,22,0.84)';
/** A booth's sign on the maps and the colour of its name on the big one, by how it stands to the player. */
export const BOOTH_LOOKS: Record<BoothLook, { sign: string; label: string }> = {
  rings: { sign: PINK, label: PINK },
  own: { sign: '#12a150', label: BOOTH.green },
  open: { sign: '#1f6f8f', label: CYAN },
  quiet: { sign: '#3a4056', label: '#8088a0' },
};
export const TONE: Record<string, string> = { accept: GREEN, push: AMBER, ask: CYAN, decline: '#9aa0b4' };

/** `text` cut to `w` in the canvas's current font, with an ellipsis. */
export function fit(c: CanvasRenderingContext2D, text: string, w: number): string {
  if (c.measureText(text).width <= w) return text;
  let s = text;
  while (s.length > 1 && c.measureText(`${s}…`).width > w) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}

export function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const k = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + k, y);
  c.lineTo(x + w - k, y);
  c.quadraticCurveTo(x + w, y, x + w, y + k);
  c.lineTo(x + w, y + h - k);
  c.quadraticCurveTo(x + w, y + h, x + w - k, y + h);
  c.lineTo(x + k, y + h);
  c.quadraticCurveTo(x, y + h, x, y + h - k);
  c.lineTo(x, y + k);
  c.quadraticCurveTo(x, y, x + k, y);
  c.closePath();
}

/**
 * Drawing helpers every HUD widget shares, plus the per-frame clock (`t`) and
 * UI scale (`u`) set by HudRenderer before anything is drawn.
 */
/** What a place is, in white on its tile of half-side `r` round (x, y): one for each of `PLACE_MARKS`. */
const MARK_GLYPHS: Record<PlaceMarkKind, (c: CanvasRenderingContext2D, x: number, y: number, r: number) => void> = {
  // a shopping bag
  shop(c, x, y, r) {
    c.fillRect(x - r * 0.55, y - r * 0.2, r * 1.1, r * 0.85);
    c.beginPath();
    c.arc(x, y - r * 0.2, r * 0.32, Math.PI, 0);
    c.stroke();
  },
  // a burger: the bun's top, what is in it, the bun's bottom
  food(c, x, y, r) {
    c.beginPath();
    c.arc(x, y - r * 0.08, r * 0.62, Math.PI, 0);
    c.closePath();
    c.fill();
    c.fillRect(x - r * 0.68, y + r * 0.1, r * 1.36, r * 0.16);
    c.fillRect(x - r * 0.58, y + r * 0.42, r * 1.16, r * 0.24);
  },
  // a house: the roof, the walls
  home(c, x, y, r) {
    c.beginPath();
    c.moveTo(x - r * 0.72, y - r * 0.02);
    c.lineTo(x, y - r * 0.68);
    c.lineTo(x + r * 0.72, y - r * 0.02);
    c.closePath();
    c.fill();
    c.fillRect(x - r * 0.48, y - r * 0.02, r * 0.96, r * 0.64);
  },
};

export class HudKit {
  /** UI seconds (keeps running in menus). */
  t = 0;
  /** UI scale for the current window height. */
  u = 1;
  /** On a phone: on-screen controls, touch wording, a smaller minimap. */
  touch = false;
  /** Screen edges covered by a notch or the home bar (CSS pixels): keep clear of them. */
  inset = { l: 0, r: 0, t: 0, b: 0 };
  private wrapCache = new Map<string, string[]>();

  wrap(c: CanvasRenderingContext2D, text: string, width: number): string[] {
    const key = `${c.font}|${Math.round(width)}|${text}`;
    let lines = this.wrapCache.get(key);
    if (lines) return lines;
    lines = [];
    let line = '';
    for (const word of text.split(' ')) {
      const test = line ? line + ' ' + word : word;
      if (line && c.measureText(test).width > width) {
        lines.push(line);
        line = word;
      } else line = test;
    }
    if (line) lines.push(line);
    if (this.wrapCache.size > 300) this.wrapCache.clear();
    this.wrapCache.set(key, lines);
    return lines;
  }

  panel(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, accent = 'rgba(255,255,255,0.14)', r = 8): void {
    rr(c, x, y, w, h, r);
    c.fillStyle = PANEL;
    c.fill();
    c.strokeStyle = accent;
    c.lineWidth = 1.5;
    c.stroke();
  }

  /** A menu's button, lit under the mouse; a click or a tap on it is `id` (`me.ui.buttons`). */
  button(c: CanvasRenderingContext2D, me: Slot, id: string, label: string, x: number, y: number, w: number, h: number, primary: boolean, size = 16): void {
    // a finger needs a bigger target than a mouse
    if (this.touch && h < 44) h = 44;
    const m = me.input.mouse;
    const hover = m.x >= x && m.x <= x + w && m.y >= y && m.y <= y + h;
    rr(c, x, y, w, h, 8);
    c.fillStyle = primary ? (hover ? '#ff5aa3' : PINK) : hover ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.07)';
    c.fill();
    c.strokeStyle = primary ? '#ffd0e4' : 'rgba(255,255,255,0.3)';
    c.lineWidth = 1.5;
    c.stroke();
    this.text(c, label, x + w / 2, y + h / 2 + (size * 3) / 8 * this.u, `700 ${size * this.u}px ${UI}`, primary ? '#12061a' : '#ffffff', 'center', false);
    me.ui.buttons.push({ id, rect: { x, y, w, h } });
  }

  text(c: CanvasRenderingContext2D, s: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = 'left', shadow = true): void {
    c.font = font;
    c.textAlign = align;
    c.textBaseline = 'alphabetic';
    if (shadow) {
      c.fillStyle = 'rgba(0,0,0,0.75)';
      c.fillText(s, x + 1.5, y + 1.5);
    }
    c.fillStyle = color;
    c.fillText(s, x, y);
  }

  /** A booth's sign, in the colour of how it stands to the player (`BOOTH_LOOKS`); past the edge only one that rings is shown. */
  phoneIcon(c: CanvasRenderingContext2D, p: { x: number; y: number; in: boolean }, look: BoothLook, scale: number): void {
    const ringing = look === 'rings';
    if (!p.in && !ringing) return;
    const r = 6.5 * scale;
    if (ringing) {
      const t = (this.t * 1.2) % 1;
      c.strokeStyle = `rgba(255,46,136,${1 - t})`;
      c.lineWidth = 2;
      c.beginPath();
      c.arc(p.x, p.y, r + t * 12 * scale, 0, TAU);
      c.stroke();
    }
    c.fillStyle = BOOTH_LOOKS[look].sign;
    c.strokeStyle = '#05060c';
    c.lineWidth = 1.5;
    rr(c, p.x - r, p.y - r, r * 2, r * 2, 3 * scale);
    c.fill();
    c.stroke();
    // handset glyph
    c.strokeStyle = '#ffffff';
    c.lineWidth = 2 * scale;
    c.lineCap = 'round';
    c.beginPath();
    c.arc(p.x, p.y + r * 0.9, r * 1.05, Math.PI * 1.25, Math.PI * 1.75);
    c.stroke();
  }

  /**
   * A place you can walk into: its chain's own emblem (data/chains.ts), else a tile in the
   * places' colour with what it is on it (`MARK_GLYPHS`). The emblem is `scale` × 16 px tall.
   */
  placeIcon(c: CanvasRenderingContext2D, x: number, y: number, scale: number, def: { chain?: string; mark?: PlaceMarkKind }): void {
    const logo = logoOf(def);
    const img = logo && logoImage(logo.src);
    if (logo && img) {
      const h = 16 * scale,
        w = h * logo.wide;
      // a dark edge, so a white or a blue emblem is told from the photo under it
      c.fillStyle = 'rgba(5,6,12,0.85)';
      rr(c, x - w / 2 - 1.5, y - h / 2 - 1.5, w + 3, h + 3, 2.5 * scale);
      c.fill();
      c.drawImage(img, x - w / 2, y - h / 2, w, h);
      return;
    }
    const r = 7 * scale;
    c.fillStyle = PLACE_MARK.color;
    c.strokeStyle = '#ffffff';
    c.lineWidth = 1.5;
    rr(c, x - r, y - r, r * 2, r * 2, 3 * scale);
    c.fill();
    c.stroke();
    c.fillStyle = '#ffffff';
    c.strokeStyle = '#ffffff';
    c.lineWidth = 1.4 * scale;
    MARK_GLYPHS[def.mark ?? 'shop'](c, x, y, r);
  }

  /** A camera's shutter button: a white ring round a white disc, pressed in when `down`. */
  shutter(c: CanvasRenderingContext2D, x: number, y: number, r: number, down: boolean): void {
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.45)';
    c.shadowBlur = 8;
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.fillStyle = 'rgba(8,8,18,0.28)';
    c.fill();
    c.lineWidth = Math.max(3, r * 0.1);
    c.strokeStyle = '#ffffff';
    c.stroke();
    c.restore();
    c.beginPath();
    c.arc(x, y, r * (down ? 0.66 : 0.76), 0, TAU);
    c.fillStyle = down ? 'rgba(255,255,255,0.75)' : '#ffffff';
    c.fill();
  }

  /** A small camera (photo mode's button), `s` across. */
  camera(c: CanvasRenderingContext2D, x: number, y: number, s: number, ink: string): void {
    c.fillStyle = ink;
    c.strokeStyle = ink;
    rr(c, x - s * 0.5, y - s * 0.28, s, s * 0.66, s * 0.12);
    c.fill();
    rr(c, x - s * 0.2, y - s * 0.4, s * 0.4, s * 0.16, s * 0.05);
    c.fill();
    c.beginPath();
    c.arc(x, y + s * 0.05, s * 0.21, 0, TAU);
    c.fillStyle = 'rgba(8,8,18,0.9)';
    c.fill();
    c.beginPath();
    c.arc(x, y + s * 0.05, s * 0.11, 0, TAU);
    c.fillStyle = ink;
    c.fill();
  }

  /** An album (where a picture taken goes): a picture on another, `s` across. */
  album(c: CanvasRenderingContext2D, x: number, y: number, s: number, ink: string): void {
    const w = s * 0.8,
      h = s * 0.62;
    c.save();
    c.translate(x, y);
    c.lineWidth = Math.max(1.6, s * 0.06);
    c.lineJoin = 'round';
    c.strokeStyle = ink;
    c.fillStyle = 'rgba(8,8,18,0.85)';
    rr(c, -w / 2 + s * 0.09, -h / 2 - s * 0.1, w, h, s * 0.08);
    c.fill();
    c.stroke();
    rr(c, -w / 2 - s * 0.07, -h / 2 + s * 0.06, w, h, s * 0.08);
    c.fill();
    c.stroke();
    // a hill and the sun
    c.fillStyle = ink;
    c.beginPath();
    c.moveTo(-w * 0.48, h * 0.48);
    c.lineTo(-w * 0.2, h * 0.02);
    c.lineTo(0, h * 0.3);
    c.lineTo(w * 0.12, h * 0.16);
    c.lineTo(w * 0.32, h * 0.48);
    c.fill();
    c.beginPath();
    c.arc(w * 0.18, -h * 0.12, s * 0.065, 0, TAU);
    c.fill();
    c.restore();
  }

  /** A backpack (the inventory's button), `s` across. */
  bag(c: CanvasRenderingContext2D, x: number, y: number, s: number, ink: string): void {
    c.fillStyle = ink;
    c.strokeStyle = ink;
    c.lineWidth = Math.max(1.6, s * 0.1);
    c.lineCap = 'round';
    // the handle on top, the body, its pocket cut out
    c.beginPath();
    c.arc(x, y - s * 0.3, s * 0.15, Math.PI, 0);
    c.stroke();
    rr(c, x - s * 0.36, y - s * 0.3, s * 0.72, s * 0.78, s * 0.2);
    c.fill();
    rr(c, x - s * 0.22, y + s * 0.06, s * 0.44, s * 0.26, s * 0.06);
    c.fillStyle = 'rgba(8,8,18,0.9)';
    c.fill();
    c.fillRect(x - s * 0.22, y - s * 0.1, s * 0.44, s * 0.06);
  }

  /** A pair of notes (the radio), `s` across. */
  note(c: CanvasRenderingContext2D, x: number, y: number, s: number, ink: string): void {
    c.fillStyle = ink;
    c.strokeStyle = ink;
    c.lineWidth = Math.max(1.4, s * 0.1);
    c.lineCap = 'butt';
    for (const side of [-1, 1]) {
      c.beginPath();
      c.ellipse(x + side * s * 0.24 - s * 0.09, y + s * (0.32 - side * 0.05), s * 0.15, s * 0.11, -0.35, 0, TAU);
      c.fill();
      c.beginPath();
      c.moveTo(x + side * s * 0.24 + s * 0.03, y + s * (0.3 - side * 0.05));
      c.lineTo(x + side * s * 0.24 + s * 0.03, y - s * (0.32 + side * 0.05));
      c.stroke();
    }
    c.beginPath();
    c.moveTo(x - s * 0.26, y - s * 0.38);
    c.lineTo(x + s * 0.32, y - s * 0.48);
    c.lineTo(x + s * 0.32, y - s * 0.28);
    c.lineTo(x - s * 0.26, y - s * 0.18);
    c.fill();
  }

  star(c: CanvasRenderingContext2D, x: number, y: number, r: number): void {
    c.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rad = i % 2 === 0 ? r : r * 0.45;
      c.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
    }
    c.closePath();
  }
}

import { clamp } from '../../core/math';
import { PHOTO } from '../../data/photo';
import { SIGHT_MARK } from '../../data/sights';
import { TEXT } from '../../data/text';
import type { SightAim } from '../../game/SightHint';
import type { Slot } from '../../game/Slot';
import { GREEN, UI, rr } from './kit';
import type { HudKit } from './kit';

/** How tall a picture takes a monument to be (m, as `game/Sightseeing.ts`), and how high over the ground the projector stands a point (m, `Scene3D`'s aim). */
const TALL = 4;
const AIM = 1.1;
/** Off the screen's edge, a point counts as not on it (px). */
const EDGE = 40;

/**
 * Near a monument this player has not photographed yet (`game/SightHint.ts`): a plate, in the
 * columns' red, over the monument where it is on screen (else high in the middle): a camera,
 * "Снимай паметника „…“ и научи какво е", and on a computer its key, C (a phone's camera button
 * glows instead, `TouchPad`). In photo mode: brackets round it, green once it is in the picture
 * the shutter would take, and a line saying so or where to turn.
 */
export class SightPrompt {
  constructor(private readonly k: HudKit) {}

  /** In play. */
  draw(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const aim = me.sightHint.now();
    if (!aim || me.photo.open) return;
    const k = this.k;
    const u = k.u;
    const words = TEXT.sights;
    const title = words.prompt(words.what[aim.kind] ?? '', aim.name);
    const keyW = k.touch ? 0 : 26 * u;
    const icon = 26 * u;
    const maxW = Math.min(w * 0.7, 520 * u);
    c.font = `700 ${14 * u}px ${UI}`;
    const line = this.fit(c, title, maxW - icon - keyW - 40 * u);
    const lineW = c.measureText(line).width;
    c.font = `600 ${11.5 * u}px ${UI}`;
    const tw = Math.max(lineW, c.measureText(words.why).width);
    const pw = tw + icon + keyW + 40 * u,
      ph = 46 * u;
    // over the monument, where it shows; else high in the middle
    const s = me.camera.worldToScreen(aim.x, aim.y);
    const on = s.x > EDGE && s.x < w - EDGE && s.y > EDGE && s.y < h - EDGE;
    const cx = on ? s.x : w / 2;
    const y = on ? clamp(s.y - 150 * u, 150 * u, h * 0.62) : h * 0.3;
    const x = clamp(cx - pw / 2, 10 + k.inset.l, w - pw - 10 - k.inset.r);
    const pulse = 0.5 + 0.5 * Math.sin(k.t * 4);
    c.save();
    c.shadowColor = SIGHT_MARK.color;
    c.shadowBlur = 8 + 10 * pulse;
    rr(c, x, y, pw, ph, 12 * u);
    c.fillStyle = 'rgba(8,8,18,0.86)';
    c.fill();
    c.restore();
    rr(c, x, y, pw, ph, 12 * u);
    c.strokeStyle = SIGHT_MARK.color;
    c.lineWidth = 2;
    c.stroke();
    if (on) {
      // a point down at it
      c.beginPath();
      c.moveTo(clamp(cx, x + 14 * u, x + pw - 14 * u) - 7 * u, y + ph);
      c.lineTo(clamp(cx, x + 14 * u, x + pw - 14 * u), y + ph + 9 * u);
      c.lineTo(clamp(cx, x + 14 * u, x + pw - 14 * u) + 7 * u, y + ph);
      c.fillStyle = SIGHT_MARK.color;
      c.fill();
    }
    k.camera(c, x + 16 * u + icon / 2, y + ph / 2, icon, '#ffffff');
    const tx = x + 24 * u + icon;
    k.text(c, line, tx, y + 20 * u, `700 ${14 * u}px ${UI}`, '#ffffff', 'left', false);
    k.text(c, words.why, tx, y + 36 * u, `600 ${11.5 * u}px ${UI}`, 'rgba(255,255,255,0.72)', 'left', false);
    if (keyW) {
      const bx = x + pw - 12 * u - keyW,
        by = y + ph / 2 - keyW / 2;
      rr(c, bx, by, keyW, keyW, 6 * u);
      c.fillStyle = SIGHT_MARK.color;
      c.fill();
      k.text(c, 'C', bx + keyW / 2, by + keyW * 0.7, `800 ${14 * u}px ${UI}`, '#ffffff', 'center', false);
    }
  }

  /** In photo mode, under its help line: the monument bracketed, and whether it is in the picture. */
  photo(c: CanvasRenderingContext2D, me: Slot, w: number, h: number, y: number): void {
    const aim = me.sightHint.now();
    if (!aim) return;
    const k = this.k;
    const u = k.u;
    const color = aim.framed ? GREEN : '#ffffff';
    this.brackets(c, me, aim, h, color);
    const text = aim.framed ? TEXT.sights.framed(aim.name) : TEXT.sights.aim(aim.name);
    c.font = `700 ${15 * u}px ${UI}`;
    const line = this.fit(c, text, w * 0.8);
    const tw = c.measureText(line).width + 30 * u;
    rr(c, w / 2 - tw / 2, y, tw, 30 * u, 15 * u);
    c.fillStyle = 'rgba(8,8,18,0.6)';
    c.fill();
    c.strokeStyle = aim.framed ? GREEN : SIGHT_MARK.color;
    c.lineWidth = 1.6;
    c.stroke();
    k.text(c, line, w / 2, y + 20.5 * u, `700 ${15 * u}px ${UI}`, color, 'center', false);
  }

  /** Corners round the monument on screen, from its foot to the height a picture takes it to have (`TALL`, 4 m). */
  private brackets(c: CanvasRenderingContext2D, me: Slot, aim: SightAim, h: number, color: string): void {
    const at = me.camera.worldToScreen(aim.x, aim.y);
    if (at.x < -1e4) return;
    // screen px a metre at its distance (the projector's point stands `AIM` over the ground)
    const perM = h / (2 * Math.tan((PHOTO.view.fov * Math.PI) / 360) * Math.max(2, aim.metres));
    const tall = clamp(TALL * perM, 40, h * 0.9),
      wide = clamp(2 * perM, 34, h * 0.5);
    const x = at.x,
      y = at.y + AIM * perM - tall / 2;
    const len = Math.min(wide, tall) * 0.25;
    c.strokeStyle = color;
    c.lineWidth = 3;
    c.lineCap = 'round';
    for (const [sx, sy] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const) {
      const cx = x + (sx * wide) / 2,
        cy = y + (sy * tall) / 2;
      c.beginPath();
      c.moveTo(cx, cy - sy * len);
      c.lineTo(cx, cy);
      c.lineTo(cx - sx * len, cy);
      c.stroke();
    }
  }

  /** The text, cut with … to fit `room` in the current font. */
  private fit(c: CanvasRenderingContext2D, text: string, room: number): string {
    if (c.measureText(text).width <= room) return text;
    let t = text;
    while (t.length > 8 && c.measureText(`${t}…`).width > room) t = t.slice(0, -1);
    return `${t.trimEnd()}…`;
  }
}

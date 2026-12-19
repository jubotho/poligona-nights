import { PHOTO } from '../../data/photo';
import { TEXT } from '../../data/text';
import type { Slot } from '../../game/Slot';
import type { Photos } from '../Photos';
import type { SightPrompt } from './SightPrompt';
import { UI } from './kit';
import type { HudKit } from './kit';

/**
 * Photo mode's screen (game/PhotoMode.ts): the rest of the HUD gives way to a viewfinder's
 * corners and one line of help; on a computer the shutter and ✕ are drawn here to be
 * clicked (a phone has them as on-screen buttons, src/data/phone.ts). After a shot: a white
 * flash, then the picture small in the corner for a moment. None of this is in a picture.
 */
export class PhotoHud {
  constructor(
    private readonly k: HudKit,
    private readonly photos: Photos,
    private readonly sight: SightPrompt,
  ) {}

  draw(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const k = this.k;
    const u = k.u,
      ins = k.inset;
    // the viewfinder's corners (clear of the frame rate in the bottom-right corner)
    const m = 28 * u,
      len = 30 * u;
    c.strokeStyle = 'rgba(255,255,255,0.7)';
    c.lineWidth = 2;
    c.lineCap = 'round';
    for (const [x, y, sx, sy] of [
      [ins.l + m, ins.t + m, 1, 1],
      [w - ins.r - m, ins.t + m, -1, 1],
      [ins.l + m, h - ins.b - m, 1, -1],
      [w - ins.r - m, h - ins.b - m, -1, -1],
    ] as const) {
      c.beginPath();
      c.moveTo(x, y + sy * len);
      c.lineTo(x, y);
      c.lineTo(x + sx * len, y);
      c.stroke();
    }
    k.text(c, k.touch ? TEXT.photo.helpTouch : TEXT.photo.helpKeys, w / 2, ins.t + m + 22 * u, `600 ${13 * u}px ${UI}`, 'rgba(255,255,255,0.9)', 'center');
    // a monument still to photograph near: whether it is in the picture, or where to turn
    this.sight.photo(c, me, w, h, ins.t + m + 36 * u);

    if (!k.touch) {
      // the shutter at the bottom and ✕ in the top-right corner, for the mouse
      const r = 32 * u,
        sx = w / 2,
        sy = h - m - 26 * u - r;
      const mouse = me.input.mouse;
      this.k.shutter(c, sx, sy, r, mouse.down && Math.hypot(mouse.x - sx, mouse.y - sy) < r);
      me.ui.buttons.push({ id: 'shutter', rect: { x: sx - r, y: sy - r, w: r * 2, h: r * 2 } });
      const cr = 17 * u,
        cx = w - m - 14 * u - cr,
        cy = m + 14 * u + cr;
      c.beginPath();
      c.arc(cx, cy, cr, 0, Math.PI * 2);
      c.fillStyle = 'rgba(8,8,18,0.45)';
      c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.8)';
      c.lineWidth = 2;
      c.stroke();
      c.beginPath();
      c.moveTo(cx - cr * 0.36, cy - cr * 0.36);
      c.lineTo(cx + cr * 0.36, cy + cr * 0.36);
      c.moveTo(cx + cr * 0.36, cy - cr * 0.36);
      c.lineTo(cx - cr * 0.36, cy + cr * 0.36);
      c.stroke();
      me.ui.buttons.push({ id: 'close_photo', rect: { x: cx - cr, y: cy - cr, w: cr * 2, h: cr * 2 } });
    }

    const shot = this.photos.last;
    if (!shot) return;
    const age = k.t - shot.at;
    if (age >= 0 && age < PHOTO.flash) {
      c.fillStyle = `rgba(255,255,255,${(0.85 * (1 - age / PHOTO.flash)).toFixed(3)})`;
      c.fillRect(0, 0, w, h);
    }
    if (age >= 0 && age < PHOTO.preview) {
      // the picture, small, in the bottom-left corner: slides in, then fades
      const a = Math.min(1, age / 0.25) * Math.min(1, (PHOTO.preview - age) / 0.5);
      const pw = Math.min(w * 0.26, 220 * u),
        ph = (pw * shot.preview.height) / shot.preview.width;
      const x = ins.l + m + 12 * u,
        y = h - ins.b - m - 12 * u - ph + (1 - Math.min(1, age / 0.25)) * 30 * u;
      c.globalAlpha = a;
      c.fillStyle = '#ffffff';
      c.fillRect(x - 4, y - 4, pw + 8, ph + 8);
      c.drawImage(shot.preview, x, y, pw, ph);
      c.globalAlpha = 1;
    }
  }
}

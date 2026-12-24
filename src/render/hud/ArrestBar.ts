import { clamp01 } from '../../core/math';
import { TEXT } from '../../data/text';
import type { Slot } from '../../game/Slot';
import { UI, rr } from './kit';
import type { HudKit } from './kit';

const BLUE = '#4d8dff';

/**
 * Where the plate begins and ends (px down the screen): under the band of a banner
 * (`StatusHud.banner`, down to 82 u under h * 0.26 with a line of detail), which a chase's
 * first star brings.
 */
export function arrestBand(h: number, u: number): { top: number; bottom: number } {
  const high = 54 * u;
  const top = Math.max(h * 0.38 - high / 2, h * 0.26 + 86 * u);
  return { top, bottom: top + high };
}

/**
 * An arrest under way (`WantedSystem.bustProgress`): a blue plate over the hero, above
 * everything else in play, saying what to do (run, or drive off) with the bar filling under
 * it. It pulses faster as the bar fills.
 */
export class ArrestBar {
  constructor(private readonly k: HudKit) {}

  draw(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const done = clamp01(me.wanted.bustProgress);
    if (done <= 0.02 || me.life.downKind) return;
    const k = this.k;
    const u = k.u;
    const pw = Math.min(360 * u, w - 20 - k.inset.l - k.inset.r),
      ph = arrestBand(h, u).bottom - arrestBand(h, u).top;
    const x = w / 2 - pw / 2,
      y = arrestBand(h, u).top;
    const pulse = 0.5 + 0.5 * Math.sin(k.t * (6 + 10 * done));
    c.save();
    c.shadowColor = BLUE;
    c.shadowBlur = (10 + 14 * pulse) * u;
    rr(c, x, y, pw, ph, 12 * u);
    c.fillStyle = 'rgba(8,10,26,0.9)';
    c.fill();
    c.restore();
    rr(c, x, y, pw, ph, 12 * u);
    c.strokeStyle = BLUE;
    c.lineWidth = 2;
    c.stroke();
    k.text(c, TEXT.hud.arrest(!!me.player.vehicle), w / 2, y + 23 * u, `800 ${16 * u}px ${UI}`, '#ffffff', 'center');
    const bx = x + 16 * u,
      bw = pw - 32 * u,
      by = y + 34 * u,
      bh = 10 * u;
    rr(c, bx, by, bw, bh, bh / 2);
    c.fillStyle = 'rgba(77,141,255,0.18)';
    c.fill();
    rr(c, bx, by, Math.max(bh, bw * done), bh, bh / 2);
    c.fillStyle = BLUE;
    c.fill();
  }
}

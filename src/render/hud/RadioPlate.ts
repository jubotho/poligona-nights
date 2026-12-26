import { TEXT } from '../../data/text';
import type { Slot } from '../../game/Slot';
import { UI, fit, rr } from './kit';
import type { HudKit } from './kit';

/**
 * The radio station of the car, for a moment after getting in and whenever the dial turns:
 * one low line at the top in the middle, out of the way of the road, under what is to be done
 * (`top`: how far down that comes). Its name in its colour, what it plays now after it, and
 * (on a computer) the key that turns the dial. A banner has the place to itself.
 */
export class RadioPlate {
  constructor(private readonly k: HudKit) {}

  draw(c: CanvasRenderingContext2D, me: Slot, w: number, top: number): void {
    const a = me.radio.shown;
    const v = me.player.vehicle;
    if (a <= 0 || !v || me.messages.banner) return;
    const k = this.k;
    const u = k.u;
    const station = me.radio.station;
    const color = station?.color ?? 'rgba(255,255,255,0.6)';
    const key = !k.touch && me.driving === v;
    const nameFont = `800 ${13 * u}px ${UI}`,
      wordsFont = `600 ${11 * u}px ${UI}`;
    const name = station?.name ?? TEXT.radio.off;
    c.font = nameFont;
    const nameW = c.measureText(name).width;
    // the note before the words, the key after them; between the minimap and the stars
    const left = 32 * u,
      right = (key ? 32 : 14) * u;
    const most = Math.min(420 * u, w - 2 * (220 * u + 30));
    c.font = wordsFont;
    const words = station ? fit(c, me.radio.words, Math.max(0, most - left - nameW - 10 * u - right)) : '';
    const pw = left + nameW + (words ? 10 * u + c.measureText(words).width : 0) + right,
      ph = 28 * u;
    const x = w / 2 - pw / 2,
      y = Math.max(16, top + 6 * u);
    c.globalAlpha = a;
    k.panel(c, x, y, pw, ph, color, ph / 2);
    k.note(c, x + 18 * u, y + ph / 2, 15 * u, color);
    k.text(c, name, x + left, y + 18.5 * u, nameFont, station ? color : '#ffffff', 'left', false);
    if (words) k.text(c, words, x + left + nameW + 10 * u, y + 18 * u, wordsFont, 'rgba(255,255,255,0.75)', 'left', false);
    if (key) {
      const s = 18 * u,
        bx = x + pw - s - 7 * u,
        by = y + ph / 2 - s / 2;
      rr(c, bx, by, s, s, 5 * u);
      c.fillStyle = 'rgba(255,255,255,0.16)';
      c.fill();
      k.text(c, 'Q', bx + s / 2, by + s * 0.72, `800 ${11 * u}px ${UI}`, '#ffffff', 'center', false);
    }
    c.globalAlpha = 1;
  }
}

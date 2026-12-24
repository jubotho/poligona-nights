import { STATION_BY_ID } from '../../data/radio';
import { TEXT } from '../../data/text';
import type { Slot } from '../../game/Slot';
import { UI, fit, rr } from './kit';
import type { HudKit } from './kit';

/**
 * The radio station of the car, for a few seconds after getting in and whenever the dial
 * turns: its name in its colour, what it plays now under it, and (on a computer) the key
 * that turns the dial. Over the car's panel; on a phone low in the middle, over the speed.
 */
export class RadioPlate {
  constructor(private readonly k: HudKit) {}

  draw(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const a = me.radio.shown;
    const v = me.player.vehicle;
    if (a <= 0 || !v) return;
    const k = this.k;
    const u = k.u;
    const station = STATION_BY_ID[v.radio];
    const now = me.radio.now();
    const color = station?.color ?? 'rgba(255,255,255,0.6)';
    const pw = (k.touch ? 210 : 200) * u,
      ph = (station ? 44 : 28) * u;
    const x = k.touch ? w / 2 - pw / 2 : w - pw - 16,
      y = k.touch ? h * 0.7 - ph : h - 104 * u - 34 - ph - 8;
    const key = !k.touch && me.driving === v;
    const room = pw - 38 * u - (key ? 26 * u : 0) - 8 * u;
    c.globalAlpha = a;
    k.panel(c, x, y, pw, ph, color);
    k.note(c, x + 20 * u, y + ph / 2, 20 * u, color);
    c.font = `800 ${14 * u}px ${UI}`;
    k.text(c, fit(c, station?.name ?? TEXT.radio.off, room), x + 38 * u, y + (station ? 19 : 19) * u, `800 ${14 * u}px ${UI}`, station ? color : '#ffffff', 'left', false);
    if (station) {
      c.font = `600 ${11 * u}px ${UI}`;
      k.text(c, fit(c, now ? TEXT.radio.track(now.track.title, now.track.artist) : station.blurb, room), x + 38 * u, y + 35 * u, `600 ${11 * u}px ${UI}`, 'rgba(255,255,255,0.75)', 'left', false);
    }
    if (key) {
      const s = 20 * u,
        bx = x + pw - s - 8 * u,
        by = y + ph / 2 - s / 2;
      rr(c, bx, by, s, s, 5 * u);
      c.fillStyle = 'rgba(255,255,255,0.16)';
      c.fill();
      k.text(c, 'Q', bx + s / 2, by + s * 0.72, `800 ${12 * u}px ${UI}`, '#ffffff', 'center', false);
    }
    c.globalAlpha = 1;
  }
}

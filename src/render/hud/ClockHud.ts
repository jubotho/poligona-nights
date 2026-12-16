import type { Slot } from '../../game/Slot';
import { TAU } from '../../core/math';
import { newSky, skyAt } from '../../systems/DayClock';
import type { Rgb } from '../../systems/DayClock';
import { MONO, UI, rr } from './kit';
import type { HudKit } from './kit';

const sky = newSky();
const css = (c: Rgb): string => `rgb(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)})`;

/**
 * The clock, on a computer and a phone alike: a sun or a moon, the hour, the part of
 * the day in its colour, and under them the whole day as a strip of its skies with a
 * mark at now (where the next sunset is, at a glance).
 */
export function drawClock(k: HudKit, c: CanvasRenderingContext2D, me: Slot, x: number, y: number, w: number): void {
  const u = k.u;
  const clock = me.g.clock;
  const h = 40 * u;
  k.panel(c, x, y, w, h, clock.phase.accent + '88', 8);
  // a sun (rays turning slowly) or a moon
  const ix = x + 15 * u,
    iy = y + 15 * u,
    r = 6 * u;
  const day = clock.sun.y > -0.02;
  c.save();
  if (day) {
    c.fillStyle = clock.phase.accent;
    c.beginPath();
    c.arc(ix, iy, r * 0.62, 0, TAU);
    c.fill();
    c.strokeStyle = clock.phase.accent;
    c.lineWidth = 1.6 * u;
    c.lineCap = 'round';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + k.t * 0.4;
      c.beginPath();
      c.moveTo(ix + Math.cos(a) * r * 0.92, iy + Math.sin(a) * r * 0.92);
      c.lineTo(ix + Math.cos(a) * r * 1.3, iy + Math.sin(a) * r * 1.3);
      c.stroke();
    }
  } else {
    c.fillStyle = '#e8ecff';
    c.beginPath();
    c.arc(ix, iy, r, 0, TAU);
    c.arc(ix + r * 0.55, iy - r * 0.35, r * 0.85, 0, TAU, true);
    c.fill('evenodd');
  }
  c.restore();
  k.text(c, clock.label, x + 30 * u, y + 21 * u, `700 ${17 * u}px ${MONO}`, '#ffffff');
  k.text(c, clock.phase.short, x + w - 9 * u, y + 20 * u, `800 ${10.5 * u}px ${UI}`, clock.phase.accent, 'right');

  // the day: midnight to midnight, each hour its horizon, and now
  const sx = x + 8 * u,
    sy = y + h - 11 * u,
    sw = w - 16 * u,
    sh = 5 * u;
  const grad = c.createLinearGradient(sx, 0, sx + sw, 0);
  for (let i = 0; i <= 24; i++) {
    skyAt(i, sky);
    // the glow where it burns (sunrise, sunset), else the sky's own colour high up
    const m = sky.glowSize > 0.6 ? sky.glow : sky.lights > 0.5 ? sky.zenith : sky.horizon;
    grad.addColorStop(i / 24, css(m));
  }
  rr(c, sx, sy, sw, sh, sh / 2);
  c.fillStyle = grad;
  c.fill();
  const mx = sx + (clock.hour / 24) * sw;
  c.fillStyle = '#ffffff';
  c.strokeStyle = 'rgba(0,0,0,0.6)';
  c.lineWidth = 1;
  rr(c, mx - 1.5 * u, sy - 2.5 * u, 3 * u, sh + 5 * u, 1.5 * u);
  c.fill();
  c.stroke();
}

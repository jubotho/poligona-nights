import { TAU } from '../../core/math';
import { TEXT } from '../../data/text';
import { floats } from '../../entities/balloon';
import type { Slot } from '../../game/Slot';
import { drawItemIcon } from './itemIcons';
import { UI } from './kit';
import type { HudKit } from './kit';
import { cap } from './keyText';

/** Sizes in units of u: a plate, the gap between two, how far up from the bottom it stands (a phone: at the wheel over the speed, on foot under the hero's feet). */
const PLATE = { r: 21, gap: 12, up: 62, phone: { wheel: 118, foot: 44 } };

/**
 * What the player ate and still works (`game/Eating.ts`), low in the middle: each food in a
 * ring that runs out, its seconds under it; and, dimmer, what the key would eat now.
 */
export class FoodHud {
  constructor(private readonly k: HudKit) {}

  draw(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const k = this.k,
      u = k.u;
    if (me.life.downKind || me.dialog.active) return;
    const now = me.eating.shown();
    const next = me.eating.next();
    const n = now.length + (next ? 1 : 0);
    if (!n) return;
    const r = PLATE.r * u,
      step = r * 2 + PLATE.gap * u;
    const y = h - k.inset.b - (k.touch ? PLATE.phone[me.player.vehicle ? 'wheel' : 'foot'] : PLATE.up) * u;
    let x = w / 2 - ((n - 1) * step) / 2;
    const plate = (icon: Parameters<typeof drawItemIcon>[1]): void => {
      c.beginPath();
      c.arc(x, y, r, 0, TAU);
      c.fillStyle = 'rgba(8,8,18,0.72)';
      c.fill();
      drawItemIcon(c, icon, x - r * 0.72, y - r * 0.72, r * 1.44);
    };
    const up = floats(me.player);
    for (const a of now) {
      // a bubble holding them in the air: when it bursts nobody knows
      const secret = up && !!a.food.boost?.lift;
      c.globalAlpha = a.tired ? 0.6 : 1;
      plate(a.food.icon);
      c.beginPath();
      c.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + TAU * (secret ? 1 : a.part));
      // the last seconds blink
      c.strokeStyle = a.tired ? '#9aa0b4' : !secret && a.left < 5 && Math.floor(k.t * 4) % 2 ? '#ffffff' : '#8df09a';
      c.lineWidth = 3 * u;
      c.stroke();
      c.globalAlpha = 1;
      k.text(c, a.tired ? TEXT.food.tired : secret ? '?' : String(Math.ceil(a.left)), x, y + r + 14 * u, `800 ${12 * u}px ${UI}`, '#ffffff', 'center', true);
      x += step;
    }
    if (!next) return;
    c.globalAlpha = 0.55;
    plate(next.icon);
    c.globalAlpha = 0.85;
    // a phone has its button
    if (!k.touch) cap(c, k, 'X', x - 8 * u, y + r + 8 * u);
    c.globalAlpha = 1;
  }
}

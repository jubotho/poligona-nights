import { M, damp } from '../../core/math';
import type { Slot } from '../../game/Slot';
import { landingOf } from '../../game/aiming';
import { jetOf } from '../../systems/Hoses';
import type { Jet } from '../../systems/Hoses';
import type { Landing } from '../../systems/Shots';
import type { HudKit } from './kit';

const FREE = '#ffffff',
  ON = '#7fe3ff';
/** How fast it goes to a new place (a second), and how far off (CSS px) it is simply put there. */
const GLIDE = 22;
const JUMP = 400;

/**
 * The crosshair: where what is in the hand would land if thrown now, worked out as the
 * world itself does it (`game/aiming.ts`), so it is on the ground, the wall or the car the
 * shot would stop at, and closes on a person it would hit. Always there when there is
 * something to throw, or a fire engine's cannon to aim.
 */
export class Crosshair {
  /** Where it is on screen, and how closed on someone (0..1); null: not shown the last frame. */
  shown: { x: number; y: number; on: number } | null = null;
  private last = 0;
  private readonly at: Landing = { x: 0, y: 0, z: 0, body: false };
  private readonly jet: Jet = { x: 0, y: 0, dx: 0, dy: 0, reach: 0 };

  constructor(private readonly k: HudKit) {}

  draw(c: CanvasRenderingContext2D, me: Slot): void {
    const dt = Math.min(0.1, Math.max(0, this.k.t - this.last));
    this.last = this.k.t;
    const at = this.target(me);
    const to = at && me.camera.worldToScreen(at.x, at.y, at.z / M);
    if (!at || !to || to.x < -1e4) {
      this.shown = null;
      return;
    }
    const on = at.body ? 1 : 0;
    const s = (this.shown ??= { x: to.x, y: to.y, on });
    if (Math.hypot(to.x - s.x, to.y - s.y) > JUMP) {
      s.x = to.x;
      s.y = to.y;
    }
    s.x = damp(s.x, to.x, GLIDE, dt);
    s.y = damp(s.y, to.y, GLIDE, dt);
    s.on = damp(s.on, on, 18, dt);
    this.mark(c, s.x, s.y, s.on, me.driving || me.arsenal.load >= 1 ? 1 : 0.45);
  }

  /** Where it goes: null when there is nothing to aim. */
  private target(me: Slot): Landing | null {
    const v = me.driving;
    if (v?.hose && !v.wreck) {
      const j = jetOf(me.g, v, this.jet);
      this.at.x = j.x + j.dx * j.reach;
      this.at.y = j.y + j.dy * j.reach;
      this.at.z = 0;
      this.at.body = false;
      return this.at;
    }
    return me.arsenal.ready ? landingOf(me, me.arsenal.def, this.at) : null;
  }

  /** A dot in a ring of four strokes, dark underneath to show on snow and sky alike. */
  private mark(c: CanvasRenderingContext2D, x: number, y: number, on: number, alpha: number): void {
    const u = this.k.u;
    const r = (11 - 3 * on) * u,
      long = (6 + 2 * on) * u;
    c.save();
    c.globalAlpha = alpha;
    c.lineCap = 'round';
    c.translate(x, y);
    // on someone the strokes turn into a cross over them
    c.rotate((on * Math.PI) / 4);
    for (const [color, wide] of [['rgba(6,14,24,0.6)', 4.5], [on > 0.5 ? ON : FREE, 2.2]] as const) {
      c.strokeStyle = c.fillStyle = color;
      c.lineWidth = wide * u;
      c.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        c.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        c.lineTo(Math.cos(a) * (r + long), Math.sin(a) * (r + long));
      }
      c.stroke();
      c.beginPath();
      c.arc(0, 0, (wide * 0.5 + 0.9) * u, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }
}

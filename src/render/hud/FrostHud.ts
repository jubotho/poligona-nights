import { clamp01 } from '../../core/math';
import { FIRST_THROWER, FREEZE_TAG } from '../../data/frost';
import { TEXT } from '../../data/text';
import type { Slot } from '../../game/Slot';
import { UI, rr } from './kit';
import type { HudKit } from './kit';

const ICE = '#9fdcff';

/**
 * Frost on the player's screen (`docs/tasks/frost.md`): the edges frost over as they get
 * cold, frozen they are told how to break out with a bar of the ice left; on foot, the
 * thrower in hand and its load, small by the trigger (a phone: over its ЛЕД button).
 */
export class FrostHud {
  constructor(private readonly k: HudKit) {}

  draw(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    const p = me.player;
    if (me.life.downKind || p.dead) return;
    const k = this.k;
    const u = k.u;
    const f = p.frost;
    const cold = f.frozen > 0 ? 1 : f.cold;
    // a round of freeze tag: the score, at the top (alone, from the world; in the shared world, as told)
    const score = me.tagScore ?? me.g.freezeTag.score(me.id);
    if (score) this.score(c, score, w, u);
    if (cold > 0.05) {
      // frost creeping in from the edges
      const g = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * (0.62 - cold * 0.22), w / 2, h / 2, Math.max(w, h) * 0.72);
      g.addColorStop(0, 'rgba(190,230,255,0)');
      g.addColorStop(1, `rgba(200,236,255,${0.18 + cold * 0.42})`);
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    }
    if (f.frozen > 0) {
      const pw = Math.min(380 * u, w - 20 - k.inset.l - k.inset.r),
        ph = 54 * u;
      const x = w / 2 - pw / 2,
        y = h * 0.62;
      rr(c, x, y, pw, ph, 12 * u);
      c.fillStyle = 'rgba(8,20,34,0.86)';
      c.fill();
      c.strokeStyle = ICE;
      c.lineWidth = 2;
      c.stroke();
      k.text(c, score ? TEXT.frost.tag.held : TEXT.frost.breakOut(k.touch), w / 2, y + 23 * u, `800 ${16 * u}px ${UI}`, '#ffffff', 'center');
      const bx = x + 16 * u,
        bw = pw - 32 * u,
        by = y + 34 * u,
        bh = 10 * u;
      rr(c, bx, by, bw, bh, bh / 2);
      c.fillStyle = 'rgba(159,220,255,0.18)';
      c.fill();
      rr(c, bx, by, Math.max(bh, bw * clamp01(score ? 1 : f.frozen / 4)), bh, bh / 2);
      c.fillStyle = ICE;
      c.fill();
      const cups = me.arsenal.cups;
      if (cups > 0 && !k.touch) k.text(c, TEXT.frost.drink(false, cups), w / 2, y + ph + 20 * u, `700 ${14 * u}px ${UI}`, '#ffb37a', 'center');
      return;
    }
    if (p.vehicle || p.indoor !== '' || me.dialog.active) return;
    const a = me.arsenal;
    const d = a.def;
    const label = TEXT.frost.load(d.id === FIRST_THROWER && k.touch ? '' : d.name, Math.floor(a.load), d.load).trim();
    k.text(c, label, w - k.inset.r - 18 * u, h - k.inset.b - (k.touch ? 150 : 22) * u, `700 ${13 * u}px ${UI}`, ICE, 'right');
  }

  /** Freeze tag's score: each team's free players of all, in its colour, and the time left; yours first. */
  private score(c: CanvasRenderingContext2D, [team, left, a, an, b, bn]: [number, number, number, number, number, number], w: number, u: number): void {
    const k = this.k;
    const y = k.inset.t + 70 * u;
    const pw = 330 * u,
      ph = 34 * u;
    rr(c, w / 2 - pw / 2, y, pw, ph, 10 * u);
    c.fillStyle = 'rgba(8,20,34,0.78)';
    c.fill();
    const t = TEXT.frost.tag;
    const mm = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    const font = `800 ${14 * u}px ${UI}`;
    const mine = team === 1 ? [0, 1] : [1, 0];
    const counts = [`${t.teams[0]} ${a}/${an}`, `${t.teams[1]} ${b}/${bn}`];
    k.text(c, counts[mine[0]!]!, w / 2 - pw / 2 + 14 * u, y + ph / 2 + 5 * u, font, FREEZE_TAG.colors[mine[0]!]!, 'left');
    k.text(c, mm, w / 2, y + ph / 2 + 5 * u, font, '#ffffff', 'center');
    k.text(c, counts[mine[1]!]!, w / 2 + pw / 2 - 14 * u, y + ph / 2 + 5 * u, font, FREEZE_TAG.colors[mine[1]!]!, 'right');
  }
}

import { TOUCH } from '../../data/phone';
import { SIGHT_MARK } from '../../data/sights';
import { TEXT } from '../../data/text';
import type { Slot } from '../../game/Slot';
import type { TouchButton, TouchLayout } from '../../game/types';
import { UI, rr } from './kit';
import type { HudKit } from './kit';

/**
 * A phone's on-screen controls, drawn where game/TouchControls.ts laid them out
 * (src/data/phone.ts): the buttons, the walking stick, and the request to turn
 * the phone sideways.
 */
export class TouchPad {
  constructor(private readonly k: HudKit) {}

  controls(c: CanvasRenderingContext2D, me: Slot): void {
    const L = me.ui.touch;
    if (!L) return;
    c.save();
    if (L.stick) {
      c.globalAlpha = L.stick.active ? TOUCH.opacity.down : TOUCH.opacity.rest;
      this.stick(c, L.stick);
    }
    const sight = L.buttons.some((b) => b.def.glows === 'sight') && me.sightHint.now() !== null;
    for (const b of L.buttons) {
      c.globalAlpha = b.down ? TOUCH.opacity.down : TOUCH.opacity.rest;
      this.button(c, b, sight && b.def.glows === 'sight');
    }
    c.restore();
  }

  private stick(c: CanvasRenderingContext2D, s: NonNullable<TouchLayout['stick']>): void {
    c.beginPath();
    c.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    c.fillStyle = `rgba(8,8,18,${s.active ? 0.34 : 0.2})`;
    c.fill();
    c.strokeStyle = `rgba(255,255,255,${s.active ? 0.5 : 0.28})`;
    c.lineWidth = 2;
    c.stroke();
    c.beginPath();
    c.arc(s.kx, s.ky, s.r * 0.42, 0, Math.PI * 2);
    c.fillStyle = `rgba(255,255,255,${s.active ? 0.6 : 0.3})`;
    c.fill();
  }

  /** `glow`: what it `glows` for is near (a monument to photograph): filled in the columns' red, pulsing. */
  private button(c: CanvasRenderingContext2D, b: TouchButton, glow = false): void {
    const d = glow ? { ...b.def, color: SIGHT_MARK.color, solid: true } : b.def;
    const { x, y, w, h } = b.rect;
    if (d.icon === 'shutter') {
      this.k.shutter(c, x + w / 2, y + h / 2, Math.min(w, h) / 2, b.down);
      return;
    }
    const round = d.icon === 'pause' || d.icon === 'close' || d.icon === 'camera' || d.icon === 'bag';
    const r = round ? Math.min(w, h) / 2 : Math.min(w, h) * 0.3;
    c.save();
    if (d.solid) {
      // the buttons to find at a glance (GET OUT, what to do here) glow gently
      c.shadowColor = d.color;
      c.shadowBlur = 10 + 6 * Math.sin(this.k.t * 3.2);
    }
    rr(c, x, y, w, h, r);
    if (d.solid) {
      // its glow lies under the fill and adds to it: thinner, so that both together are as see-through as the rest
      if (!b.down) c.globalAlpha *= 0.6;
      c.fillStyle = d.color;
    } else c.fillStyle = b.down ? 'rgba(255,255,255,0.32)' : 'rgba(8,8,18,0.36)';
    c.fill();
    c.restore();
    rr(c, x, y, w, h, r);
    c.strokeStyle = d.solid ? 'rgba(255,255,255,0.85)' : b.down ? d.color : withAlpha(d.color, 0.6);
    c.lineWidth = b.down ? 3 : 2;
    c.stroke();

    const ink = d.solid ? '#160a02' : d.color;
    const cx = x + w / 2,
      cy = y + h / 2;
    c.fillStyle = ink;
    c.strokeStyle = ink;
    c.lineWidth = Math.max(2, h * 0.07);
    c.lineCap = 'round';
    const s = Math.min(w, h);
    if (d.icon === 'left' || d.icon === 'right') {
      const dir = d.icon === 'left' ? -1 : 1;
      c.beginPath();
      c.moveTo(cx + dir * s * 0.24, cy);
      c.lineTo(cx - dir * s * 0.14, cy - s * 0.22);
      c.lineTo(cx - dir * s * 0.14, cy + s * 0.22);
      c.closePath();
      c.fill();
    } else if (d.icon === 'pause') {
      c.fillRect(cx - s * 0.15, cy - s * 0.18, s * 0.1, s * 0.36);
      c.fillRect(cx + s * 0.05, cy - s * 0.18, s * 0.1, s * 0.36);
    } else if (d.icon === 'camera') {
      this.k.camera(c, cx, cy, s * 0.52, ink);
    } else if (d.icon === 'note') {
      this.k.note(c, cx, cy, s * 0.5, ink);
    } else if (d.icon === 'bag') {
      this.k.bag(c, cx, cy, s * 0.5, ink);
    } else if (d.icon === 'close') {
      c.beginPath();
      c.moveTo(cx - s * 0.17, cy - s * 0.17);
      c.lineTo(cx + s * 0.17, cy + s * 0.17);
      c.moveTo(cx + s * 0.17, cy - s * 0.17);
      c.lineTo(cx - s * 0.17, cy + s * 0.17);
      c.stroke();
    }
    if (!b.label) return;
    // the label, with a door in front of it when it is the way out
    const door = d.icon === 'door' ? h * 0.5 : 0;
    let size = Math.min(h * 0.36, 22);
    c.font = `800 ${size}px ${UI}`;
    const room = w * 0.84 - door;
    const lines = b.label.split('\n');
    const tw = Math.max(...lines.map((l) => c.measureText(l).width));
    if (tw > room) {
      size *= room / tw;
      c.font = `800 ${size}px ${UI}`;
    }
    const lw = Math.min(tw, room);
    const lx = cx - (lw + door) / 2 + door;
    if (door) this.door(c, lx - door * 0.95, cy, h * 0.46, ink);
    c.fillStyle = ink;
    c.textAlign = 'center';
    const step = size * 1.25;
    lines.forEach((l, i) => c.fillText(l, lx + lw / 2, cy + size * 0.36 + (i - (lines.length - 1) / 2) * step));
  }

  /** An open door with an arrow walking out of it. */
  private door(c: CanvasRenderingContext2D, x: number, cy: number, s: number, ink: string): void {
    c.strokeStyle = ink;
    c.lineWidth = Math.max(2, s * 0.12);
    c.lineJoin = 'round';
    c.strokeRect(x, cy - s / 2, s * 0.55, s);
    c.beginPath();
    c.moveTo(x + s * 0.3, cy);
    c.lineTo(x + s * 0.95, cy);
    c.moveTo(x + s * 0.75, cy - s * 0.2);
    c.lineTo(x + s * 0.95, cy);
    c.lineTo(x + s * 0.75, cy + s * 0.2);
    c.stroke();
  }

  /** Held upright: ask for the phone to be turned sideways. */
  rotate(c: CanvasRenderingContext2D, me: Slot, w: number, h: number): void {
    if (!me.ui.touch?.portrait) return;
    c.fillStyle = '#06050f';
    c.fillRect(0, 0, w, h);
    const s = Math.min(w, h) * 0.22;
    const tilt = -Math.PI / 2 * (0.5 + 0.5 * Math.sin(this.k.t * 1.8));
    c.save();
    c.translate(w / 2, h * 0.42);
    c.rotate(tilt);
    rr(c, -s * 0.3, -s * 0.5, s * 0.6, s, s * 0.08);
    c.strokeStyle = '#28e0ff';
    c.lineWidth = 4;
    c.stroke();
    c.restore();
    this.k.text(c, TEXT.hud.rotate, w / 2, h * 0.42 + s * 0.9, `700 ${Math.max(18, w * 0.05)}px ${UI}`, '#ffffff', 'center');
  }
}

function withAlpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

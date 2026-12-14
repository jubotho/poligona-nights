import { TAU } from '../../core/math';
import { WEAPONS } from '../../data/weapons';
import type { WeaponDef } from '../../data/weapons';
import type { Game } from '../../Game';
import { UI, MONO, PINK, AMBER, PANEL, rr } from './kit';
import type { HudKit } from './kit';

/** The weapon slots along the bottom edge. */
export class WeaponBar {
  constructor(
    private readonly k: HudKit,
  ) {}

  private weaponIcon(c: CanvasRenderingContext2D, def: WeaponDef, x: number, y: number, w: number, color: string): void {
    const ic = def.icon;
    c.fillStyle = color;
    if (def.kind === 'melee') {
      rr(c, x + w * 0.3, y - w * 0.14, w * 0.4, w * 0.3, 4);
      c.fill();
      for (let i = 0; i < 4; i++) {
        c.beginPath();
        c.arc(x + w * 0.35 + i * w * 0.1, y - w * 0.15, w * 0.055, 0, TAU);
        c.fill();
      }
      return;
    }
    const x0 = x + w * 0.1,
      len = w * 0.8;
    const body = len * ic.body * (ic.stock ? 0.7 : 1);
    const sx = ic.stock ? x0 + len * 0.22 : x0;
    if (ic.tube) {
      c.fillRect(x0 + len * 0.12, y - 3, len * 0.66, 6);
      c.beginPath();
      c.moveTo(x0 + len * 0.78, y - 5.5);
      c.lineTo(x0 + len, y);
      c.lineTo(x0 + len * 0.78, y + 5.5);
      c.closePath();
      c.fill();
      c.beginPath();
      c.moveTo(x0 + len * 0.12, y - 3);
      c.lineTo(x0, y - 6);
      c.lineTo(x0, y + 6);
      c.lineTo(x0 + len * 0.12, y + 3);
      c.closePath();
      c.fill();
      c.fillRect(x0 + len * 0.38, y + 3, 4, 8);
      return;
    }
    if (ic.stock) {
      c.beginPath();
      c.moveTo(x0, y - 2);
      c.lineTo(sx + 2, y - 3.5);
      c.lineTo(sx + 2, y + 3);
      c.lineTo(x0, y + 6);
      c.closePath();
      c.fill();
    }
    c.fillRect(sx, y - 4, body, 7.5);
    c.fillRect(sx + body - 1, y - 3, len * ic.barrel * (ic.stock ? 0.55 : 0.5), 3.6);
    c.beginPath();
    c.moveTo(sx + 3, y + 3);
    c.lineTo(sx + 9, y + 3);
    c.lineTo(sx + 6, y + 12);
    c.lineTo(sx, y + 12);
    c.closePath();
    c.fill();
    if (ic.mag) c.fillRect(sx + body * 0.55, y + 3, 5, 11);
  }

  weaponBar(c: CanvasRenderingContext2D, g: Game, w: number, h: number): void {
    const u = this.k.u;
    const p = g.player;
    const all = [...WEAPONS].sort((a, b) => a.slot - b.slot);
    const bw = 78 * u,
      bh = 52 * u,
      gap = 7 * u;
    const total = all.length * bw + (all.length - 1) * gap;
    let x = w / 2 - total / 2;
    const y = h - bh - 16;
    for (const def of all) {
      const slot = p.weapons.get(def.id);
      const cur = slot !== undefined && slot === p.current;
      rr(c, x, y, bw, bh, 7);
      c.fillStyle = cur ? 'rgba(40,14,44,0.92)' : PANEL;
      c.fill();
      c.strokeStyle = cur ? PINK : 'rgba(255,255,255,0.14)';
      c.lineWidth = cur ? 2.2 : 1.2;
      c.stroke();
      this.k.text(c, String(def.slot), x + 7, y + 14 * u, `700 ${11 * u}px ${MONO}`, cur ? PINK : 'rgba(255,255,255,0.5)', 'left', false);
      c.globalAlpha = slot ? 1 : 0.22;
      this.weaponIcon(c, def, x + bw * 0.14, y + bh * 0.42, bw * 0.78, slot ? def.icon.color : '#ffffff');
      c.globalAlpha = 1;
      if (slot) {
        const ammo = def.magSize === 0 ? '∞' : `${slot.mag}/${slot.reserve}`;
        const low = def.magSize > 0 && slot.mag === 0 && slot.reserve === 0;
        this.k.text(c, ammo, x + bw - 7, y + bh - 7, `700 ${11 * u}px ${MONO}`, low ? '#ff4d5e' : '#ffffff', 'right', false);
      } else {
        this.k.text(c, 'LOCKED', x + bw - 7, y + bh - 7, `700 ${8.5 * u}px ${UI}`, 'rgba(255,255,255,0.3)', 'right', false);
      }
      if (cur && p.reloadLeft > 0) {
        const f = 1 - p.reloadLeft / def.reloadTime;
        c.fillStyle = AMBER;
        c.fillRect(x + 5, y + bh - 4, (bw - 10) * f, 2.5);
      }
      x += bw + gap;
    }
    const cur = p.current.def;
    const label = p.reloadLeft > 0 ? 'RELOADING…' : cur.name.toUpperCase() + (p.vehicle && cur.driveBy ? '  ·  DRIVE-BY READY' : '');
    this.k.text(c, label, w / 2, y - 8, `700 ${11 * u}px ${UI}`, p.reloadLeft > 0 ? AMBER : 'rgba(255,255,255,0.8)', 'center');
  }
}

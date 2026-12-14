import type { Game } from '../../Game';
import { M, TAU } from '../../core/math';
import type { PickupDef } from '../../data/world';
import type { QuestMarker } from '../../systems/QuestSystem';
import { heightFactor } from '../map2d/style';
import { rr } from './vehicleFeatures';

/** Things in the world that are not vehicles or people: pickups, payphones, projectiles, objective beacons. */
export class ObjectRenderer {
  pickup(ctx: CanvasRenderingContext2D, def: PickupDef, x: number, y: number, time: number): void {
    const pulse = 0.5 + 0.5 * Math.sin(time * 4 + x * 0.01);
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = 0.25 + pulse * 0.2;
    ctx.fillStyle = def.color;
    ctx.beginPath();
    ctx.arc(0, 0, 9 + pulse * 2.5, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = def.color;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, 8, time * 1.5, time * 1.5 + Math.PI * 1.5);
    ctx.stroke();
    const bob = Math.sin(time * 3 + y * 0.01) * 1.2;
    ctx.translate(0, bob - 1);
    ctx.fillStyle = 'rgba(8,8,16,0.85)';
    rr(ctx, -5.5, -5.5, 11, 11, 2.5);
    ctx.fill();
    ctx.fillStyle = def.color;
    ctx.strokeStyle = def.color;
    switch (def.glyph) {
      case 'cross':
        ctx.fillRect(-1.4, -4, 2.8, 8);
        ctx.fillRect(-4, -1.4, 8, 2.8);
        break;
      case 'shield':
        ctx.beginPath();
        ctx.moveTo(-3.6, -3.6);
        ctx.lineTo(3.6, -3.6);
        ctx.lineTo(3.6, 0.5);
        ctx.quadraticCurveTo(3, 3.6, 0, 4.4);
        ctx.quadraticCurveTo(-3, 3.6, -3.6, 0.5);
        ctx.closePath();
        ctx.fill();
        break;
      case 'cash':
        ctx.font = '800 9px Arial, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('$', 0, 0.6);
        break;
      case 'gun':
        ctx.fillRect(-4, -2.4, 8, 2.2);
        ctx.fillRect(-4, -0.4, 2.4, 3.6);
        ctx.fillRect(0.6, -0.4, 1.4, 1.6);
        break;
      case 'bag':
        ctx.beginPath();
        ctx.moveTo(-3.6, -1);
        ctx.lineTo(3.6, -1);
        ctx.lineTo(4, 4);
        ctx.lineTo(-4, 4);
        ctx.closePath();
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(0, -1.2, 2.2, Math.PI, 0);
        ctx.stroke();
        break;
    }
    ctx.restore();
  }

  payphone(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, ringing: boolean, time: number): void {
    ctx.save();
    ctx.translate(x, y);
    if (ringing) {
      // sound rings rolling off the booth
      for (let i = 0; i < 3; i++) {
        const t = (time * 0.9 + i / 3) % 1;
        ctx.strokeStyle = `rgba(255,46,136,${(1 - t) * 0.75})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 8 + t * 34, 0, TAU);
        ctx.stroke();
      }
    }
    ctx.rotate(angle);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    rr(ctx, -6 + 2.5, -6.5 + 2.5, 12, 13, 2);
    ctx.fill();
    ctx.fillStyle = '#20457c';
    rr(ctx, -6, -6.5, 12, 13, 2);
    ctx.fill();
    ctx.fillStyle = '#2f62ad';
    rr(ctx, -4.4, -5, 8.8, 10, 1.4);
    ctx.fill();
    ctx.fillStyle = ringing && Math.floor(time * 8) % 2 === 0 ? '#ff2e88' : '#dfe6f2';
    // handset
    ctx.fillRect(-2.6, -3.2, 1.8, 6.4);
    ctx.beginPath();
    ctx.arc(-1.7, -3.2, 1.5, 0, TAU);
    ctx.arc(-1.7, 3.2, 1.5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#0f1c33';
    ctx.fillRect(1, -2.6, 2.4, 5.2);
    ctx.restore();
  }

  /** Tracers and rockets. */
  projectiles(ctx: CanvasRenderingContext2D, g: Game, alpha: number): void {
    ctx.lineCap = 'round';
    for (const p of g.projectiles) {
      const x = p.rx(alpha),
        y = p.ry(alpha);
      const sp = Math.hypot(p.vx, p.vy) || 1;
      const ux = p.vx / sp,
        uy = p.vy / sp;
      if (p.isRocket) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.atan2(uy, ux));
        ctx.fillStyle = '#ffb347';
        ctx.beginPath();
        ctx.moveTo(-6, 0);
        ctx.lineTo(-13 - Math.random() * 5, -2);
        ctx.lineTo(-13 - Math.random() * 5, 2);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#5a6148';
        ctx.fillRect(-6, -1.6, 11, 3.2);
        ctx.fillStyle = '#2f3327';
        ctx.beginPath();
        ctx.moveTo(5, -2.3);
        ctx.lineTo(9.5, 0);
        ctx.lineTo(5, 2.3);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        continue;
      }
      const len = Math.min(p.age * sp, p.weapon.projectile === 'pellet' ? 11 : 20);
      ctx.strokeStyle = 'rgba(255,214,120,0.35)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - ux * len, y - uy * len);
      ctx.stroke();
      ctx.strokeStyle = '#fff3cf';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - ux * len * 0.7, y - uy * len * 0.7);
      ctx.stroke();
    }
  }

  /** Pulsing objective marker: a ground ring plus a light column rising in 2.5D. */
  beacon(ctx: CanvasRenderingContext2D, m: QuestMarker, camX: number, camY: number, time: number, color: string): void {
    const pulse = (time * 0.8) % 1;
    const r = Math.max(m.radius, 1.6 * M);
    ctx.save();
    if (m.kind === 'place') {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.globalAlpha = 0.9;
      ctx.setLineDash([10, 7]);
      ctx.lineDashOffset = -time * 22;
      ctx.beginPath();
      ctx.arc(m.x, m.y, r, 0, TAU);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = (1 - pulse) * 0.6;
      ctx.beginPath();
      ctx.arc(m.x, m.y, r * (0.35 + pulse * 0.65), 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 0.1;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(m.x, m.y, r, 0, TAU);
      ctx.fill();
      // column: stacked discs sliding away from the camera centre like a tall object
      const top = heightFactor(26);
      for (let i = 1; i <= 9; i++) {
        const k = (i / 9) * top;
        ctx.globalAlpha = 0.2 * (1 - i / 10);
        ctx.beginPath();
        ctx.arc(m.x + (m.x - camX) * k, m.y + (m.y - camY) * k, Math.min(r, 3 * M) * (0.55 - i * 0.035), 0, TAU);
        ctx.fill();
      }
    } else {
      // bouncing chevron + bracket over a moving target
      const bob = Math.sin(time * 6) * 2.5;
      const size = m.kind === 'vehicle' ? 34 : 13;
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.arc(m.x, m.y, size, time * 2, time * 2 + 1.2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(m.x, m.y, size, time * 2 + Math.PI, time * 2 + Math.PI + 1.2);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(m.x, m.y - size - 4 + bob);
      ctx.lineTo(m.x - 6, m.y - size - 14 + bob);
      ctx.lineTo(m.x + 6, m.y - size - 14 + bob);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
}

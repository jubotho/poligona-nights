import { clamp01, M, TAU } from '../core/math';
import type { VehicleDef } from '../data/vehicles';
import type { WeaponDef } from '../data/weapons';
import type { Npc } from '../entities/Npc';
import type { Vehicle } from '../entities/Vehicle';
import { rr } from './sprites/vehicleFeatures';
import { PAD, paintVehicle, RES } from './sprites/vehicleSprite';

export const PERSON_SCALE = 1.42;

/**
 * Draws cars (from cached procedural sprites, see `sprites/`) and people with the
 * weapon in hand. Pickups, payphones, projectiles and beacons: `sprites/ObjectRenderer`.
 */
export class EntityRenderer {
  private sprites = new Map<string, HTMLCanvasElement>();


  private sprite(def: VehicleDef, color: string, wreck: boolean): HTMLCanvasElement {
    const key = `${def.id}|${color}|${wreck ? 1 : 0}`;
    let s = this.sprites.get(key);
    if (!s) this.sprites.set(key, (s = paintVehicle(def, color, wreck)));
    return s;
  }

  // ---------------------------------------------------------------- shadows
  vehicleShadow(ctx: CanvasRenderingContext2D, v: Vehicle, alpha: number, dx: number, dy: number): void {
    ctx.save();
    ctx.translate(v.rx(alpha) + dx, v.ry(alpha) + dy);
    ctx.rotate(v.rangle(alpha));
    rr(ctx, -v.halfL, -v.halfW, v.halfL * 2, v.halfW * 2, v.halfW * 0.5);
    ctx.fill();
    ctx.restore();
  }
  personShadow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, dx: number, dy: number): void {
    ctx.beginPath();
    ctx.ellipse(x + dx * 0.6, y + dy * 0.6, r * 1.5, r * 1.3, 0, 0, TAU);
    ctx.fill();
  }

  // --------------------------------------------------------------- vehicles
  vehicle(ctx: CanvasRenderingContext2D, v: Vehicle, alpha: number, time: number): void {
    const def = v.def;
    const hl = v.halfL,
      hw = v.halfW;
    ctx.save();
    ctx.translate(v.rx(alpha), v.ry(alpha));
    ctx.rotate(v.rangle(alpha));
    // wheels peek out from under the arches; the front pair turns with the steering
    ctx.fillStyle = '#0f1012';
    const wl = 0.68 * M,
      ww = 0.26 * M;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        ctx.save();
        ctx.translate(sx * hl * 0.6, sy * (hw - ww * 0.35));
        if (sx > 0) ctx.rotate(v.steerAngle);
        ctx.fillRect(-wl / 2, -ww / 2, wl, ww);
        ctx.restore();
      }
    }
    const sp = this.sprite(def, v.color, v.wreck);
    ctx.drawImage(sp, -hl - PAD, -hw - PAD, sp.width / RES, sp.height / RES);
    if (!v.wreck) {
      // soot and dents as the body takes damage
      const hurt = 1 - v.healthFrac;
      if (hurt > 0.25) {
        ctx.globalAlpha = (hurt - 0.25) * 0.75;
        ctx.fillStyle = '#0c0a09';
        rr(ctx, -hl, -hw, hl * 2, hw * 2, hw * 0.6);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      if (v.braking) {
        ctx.fillStyle = '#ff2a1f';
        ctx.fillRect(-hl - 0.3, -hw + 1, 2.4, hw * 0.5);
        ctx.fillRect(-hl - 0.3, hw - 1 - hw * 0.5, 2.4, hw * 0.5);
      } else if (v.reversing && v.occupied) {
        ctx.fillStyle = '#f4f6ff';
        ctx.fillRect(-hl - 0.2, -hw * 0.45, 1.8, hw * 0.3);
        ctx.fillRect(-hl - 0.2, hw * 0.15, 1.8, hw * 0.3);
      }
      if (def.features.includes('lightbar')) {
        const cx = -hl + ((def.style.cabinStart + def.style.cabinEnd) / 2) * hl * 2;
        const phase = v.sirenOn ? Math.floor(time * 7) % 2 : -1;
        ctx.fillStyle = phase === 0 ? '#ff2d3f' : '#5a0d14';
        ctx.fillRect(cx - 1.5, -hw * 0.68, 3, hw * 0.62);
        ctx.fillStyle = phase === 1 ? '#3d7bff' : '#0d1c4a';
        ctx.fillRect(cx - 1.5, hw * 0.06, 3, hw * 0.62);
      }
      if (v.hornTimer > 0) {
        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(hl, 0, 6 + (0.35 - v.hornTimer) * 40, -0.7, 0.7);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // ----------------------------------------------------------------- people
  person(
    ctx: CanvasRenderingContext2D, x: number, y: number, angle: number,
    o: {
      shirt: string; pants: string; skin: string; hair: string; hat: string; hatColor: string; build: number;
      walkPhase: number; moving: boolean; weapon: WeaponDef | null; punch: number; recoil: number; flash: number;
      lying: boolean; fade: number; rolling: number;
    },
  ): void {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    // people are drawn larger than life so they read clearly next to cars
    ctx.scale(PERSON_SCALE, PERSON_SCALE);
    ctx.globalAlpha = o.fade;
    const b = o.build;
    const swing = o.moving ? Math.sin(o.walkPhase) : 0;
    if (o.lying) {
      // sprawled on the ground: limbs out, body stretched along the fall direction
      ctx.fillStyle = o.pants;
      ctx.fillRect(-8.5, -2.6, 6, 2);
      ctx.fillRect(-8, 0.9, 6, 2);
      ctx.fillStyle = o.shirt;
      ctx.beginPath();
      ctx.ellipse(0, 0, 4.6, 3.4 * b, 0, 0, TAU);
      ctx.fill();
      ctx.fillRect(0, -6.4 * b, 1.8, 3.4);
      ctx.fillRect(1.5, 3.2 * b, 1.8, 3.4);
      ctx.fillStyle = o.skin;
      ctx.beginPath();
      ctx.arc(5.4, 0.4, 2.5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = o.hair;
      ctx.beginPath();
      ctx.arc(5.9, 0.4, 2.5, -1.2, 1.2);
      ctx.fill();
      ctx.restore();
      return;
    }
    if (o.rolling > 0) ctx.scale(1.12, 0.8); // tucked while dash-rolling
    // feet
    ctx.fillStyle = '#1b1b1f';
    ctx.beginPath();
    ctx.ellipse(swing * 2.6, -1.9, 1.9, 1.15, 0, 0, TAU);
    ctx.ellipse(-swing * 2.6, 1.9, 1.9, 1.15, 0, 0, TAU);
    ctx.fill();

    const w = o.weapon;
    const gun = w !== null && w.kind !== 'melee';
    const sh = 4.6 * b; // half shoulder width
    const kick = o.recoil * 1.6;
    // arms
    ctx.strokeStyle = o.shirt;
    ctx.lineWidth = 2.1;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (gun) {
      const gx = 4.2 - kick,
        gy = 2.0;
      ctx.moveTo(0.4, sh - 0.6);
      ctx.lineTo(gx, gy);
      if (w.held.twoHanded) {
        ctx.moveTo(0.6, -sh + 0.6);
        ctx.lineTo(gx + w.held.length * M * 0.42, gy - 0.9);
      } else {
        ctx.moveTo(-0.2, -sh + 0.4);
        ctx.lineTo(1.4 - swing * 1.6, -sh - 0.2);
      }
    } else {
      const p = o.punch;
      ctx.moveTo(0.2, sh - 0.6);
      ctx.lineTo(1 + swing * 2 + p * 5.5, sh + 0.2 - p * 3.4);
      ctx.moveTo(0.2, -sh + 0.6);
      ctx.lineTo(1 - swing * 2, -sh - 0.2);
    }
    ctx.stroke();
    // weapon
    if (gun) {
      const len = w.held.length * M,
        wid = Math.max(1.3, w.held.width * M);
      ctx.fillStyle = w.held.color;
      ctx.fillRect(3.2 - kick, 2.0 - wid / 2, len, wid);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(3.2 - kick + len * 0.55, 2.0 - wid / 2, len * 0.45, wid * 0.4);
      ctx.fillStyle = o.skin;
      ctx.beginPath();
      ctx.arc(4.4 - kick, 2.0, 1.25, 0, TAU);
      if (w.held.twoHanded) ctx.arc(4.2 - kick + len * 0.42, 1.2, 1.25, 0, TAU);
      ctx.fill();
    } else {
      ctx.fillStyle = o.skin;
      ctx.beginPath();
      ctx.arc(1 + swing * 2 + o.punch * 5.5, sh + 0.2 - o.punch * 3.4, 1.3, 0, TAU);
      ctx.arc(1 - swing * 2, -sh - 0.2, 1.3, 0, TAU);
      ctx.fill();
    }
    // torso
    ctx.fillStyle = o.flash > 0.3 ? '#ffffff' : o.shirt;
    ctx.beginPath();
    ctx.ellipse(0, 0, 2.9, sh, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.beginPath();
    ctx.ellipse(-1.3, 0, 1.4, sh * 0.85, 0, 0, TAU);
    ctx.fill();
    // head
    ctx.fillStyle = o.skin;
    ctx.beginPath();
    ctx.arc(0.7, 0, 2.7, 0, TAU);
    ctx.fill();
    if (o.hat === 'helmet') {
      ctx.fillStyle = o.hatColor;
      ctx.beginPath();
      ctx.arc(0.5, 0, 2.95, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(140,170,200,0.5)';
      ctx.fillRect(2.2, -1.6, 1.1, 3.2);
    } else if (o.hat === 'cap') {
      ctx.fillStyle = o.hatColor;
      ctx.beginPath();
      ctx.arc(0.5, 0, 2.75, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(3.2, 0, 1.7, 2.1, 0, 0, TAU);
      ctx.fill();
    } else if (o.hat === 'beanie') {
      ctx.fillStyle = o.hatColor;
      ctx.beginPath();
      ctx.arc(0.5, 0, 2.8, 0, TAU);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.beginPath();
      ctx.arc(0.5, 0, 1.1, 0, TAU);
      ctx.fill();
    } else {
      ctx.fillStyle = o.hair;
      ctx.beginPath();
      ctx.arc(0.3, 0, 2.75, Math.PI * 0.42, Math.PI * 1.58);
      ctx.fill();
    }
    ctx.restore();
  }

  npc(ctx: CanvasRenderingContext2D, n: Npc, alpha: number): void {
    const l = n.type.look;
    this.person(ctx, n.rx(alpha), n.ry(alpha), n.rangle(alpha), {
      ...n.look, hat: l.hat, hatColor: l.hatColor, build: l.build, walkPhase: n.walkPhase,
      moving: Math.hypot(n.vx, n.vy) > 6, weapon: n.state === 'combat' || n.hostile ? n.weapon : null,
      punch: n.punchAnim, recoil: n.recoilAnim, flash: n.hitFlash, lying: n.dead || n.state === 'down',
      fade: n.dead ? clamp01(1 - (n.deadTime - 18) / 6) : 1, rolling: 0,
    });
  }
}

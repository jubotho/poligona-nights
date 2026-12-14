import type { Game } from '../Game';
import { M, TAU, clamp01, shade } from '../core/math';
import type { VehicleDef } from '../data/vehicles';
import type { WeaponDef } from '../data/weapons';
import type { PickupDef } from '../data/world';
import type { Npc } from '../entities/Npc';
import type { Vehicle } from '../entities/Vehicle';
import type { QuestMarker } from '../systems/QuestSystem';
import { heightFactor } from './MapRenderer';
import { makeCanvas } from './TextureCache';
import type { TextureCache } from './TextureCache';

const RES = 3; // sprite pixels per world px
const PAD = 6; // world px of margin around the body (mirrors, spoilers, bars)
export const PERSON_SCALE = 1.42;

interface Dims {
  L: number;
  W: number;
  hl: number;
  hw: number;
  /** Cabin extent along the body (local x). */
  c0: number;
  c1: number;
}

function bodyPath(c: CanvasRenderingContext2D, def: VehicleDef, d: Dims, grow = 0): void {
  const hl = d.hl + grow,
    hw = d.hw + grow;
  const cr = def.style.corner * d.W,
    t = def.style.taper * d.W;
  c.beginPath();
  c.moveTo(-hl + cr, -hw);
  c.lineTo(hl - cr * 1.5, -hw + t);
  c.quadraticCurveTo(hl, -hw + t, hl, -hw + t + cr);
  c.lineTo(hl, hw - t - cr);
  c.quadraticCurveTo(hl, hw - t, hl - cr * 1.5, hw - t);
  c.lineTo(-hl + cr, hw);
  c.quadraticCurveTo(-hl, hw, -hl, hw - cr);
  c.lineTo(-hl, -hw + cr);
  c.quadraticCurveTo(-hl, -hw, -hl + cr, -hw);
  c.closePath();
}

function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const k = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + k, y);
  c.lineTo(x + w - k, y);
  c.quadraticCurveTo(x + w, y, x + w, y + k);
  c.lineTo(x + w, y + h - k);
  c.quadraticCurveTo(x + w, y + h, x + w - k, y + h);
  c.lineTo(x + k, y + h);
  c.quadraticCurveTo(x, y + h, x, y + h - k);
  c.lineTo(x, y + k);
  c.quadraticCurveTo(x, y, x + k, y);
  c.closePath();
}

type FeaturePainter = (c: CanvasRenderingContext2D, def: VehicleDef, d: Dims, color: string) => void;

/**
 * VEHICLE FEATURE REGISTRY — optional sprite parts named in `VehicleDef.features`.
 * `under` parts are painted before the cabin, `over` parts after it.
 */
export const VEHICLE_FEATURES: Record<string, { layer: 'under' | 'over'; paint: FeaturePainter }> = {
  chromeBumpers: {
    layer: 'under',
    paint(c, _def, d) {
      c.fillStyle = '#c9ccd2';
      c.fillRect(d.hl - 2.2, -d.hw * 0.78, 1.6, d.W * 0.78);
      c.fillRect(-d.hl + 0.6, -d.hw * 0.78, 1.6, d.W * 0.78);
    },
  },
  bullbar: {
    layer: 'under',
    paint(c, _def, d) {
      c.fillStyle = '#23262b';
      rr(c, d.hl - 1, -d.hw * 0.86, 3.6, d.W * 0.86, 1.2);
      c.fill();
    },
  },
  stripe: {
    layer: 'under',
    paint(c, _def, d) {
      c.fillStyle = 'rgba(255,255,255,0.85)';
      c.fillRect(-d.hl + 1, -3.4, d.L - 2, 2.2);
      c.fillRect(-d.hl + 1, 1.2, d.L - 2, 2.2);
    },
  },
  /** Unpainted sills and bumpers of a crossover: a dark rim just inside the body outline. */
  cladding: {
    layer: 'under',
    paint(c, def, d) {
      c.fillStyle = def.style.trim;
      c.globalAlpha = 0.85;
      c.fillRect(-d.hl, -d.hw, d.L, 1.5);
      c.fillRect(-d.hl, d.hw - 1.5, d.L, 1.5);
      c.fillRect(-d.hl, -d.hw, 1.7, d.W);
      c.fillRect(d.hl - 1.5, -d.hw, 1.5, d.W);
      c.globalAlpha = 1;
    },
  },
  grille: {
    layer: 'under',
    paint(c, _def, d) {
      c.fillStyle = '#0e0f11';
      c.fillRect(d.hl - 2.6, -d.hw * 0.44, 2.6, d.W * 0.44);
      c.fillStyle = '#d3d6da';
      c.fillRect(d.hl - 3.1, -d.hw * 0.4, 0.7, d.W * 0.4);
    },
  },
  roofRails: {
    layer: 'over',
    paint(c, _def, d) {
      const cab = d.c1 - d.c0;
      c.fillStyle = '#c9ccd0';
      for (const side of [-1, 1]) c.fillRect(d.c0 + cab * 0.19, side * (d.hw - d.W * 0.1 - 2.3) - 0.45, cab * 0.52, 0.9);
    },
  },
  hoodVents: {
    layer: 'under',
    paint(c, _def, d) {
      c.fillStyle = 'rgba(0,0,0,0.55)';
      c.fillRect(d.c1 + (d.hl - d.c1) * 0.3, -d.hw * 0.5, 5, 1.6);
      c.fillRect(d.c1 + (d.hl - d.c1) * 0.3, d.hw * 0.5 - 1.6, 5, 1.6);
    },
  },
  spoiler: {
    layer: 'over',
    paint(c, _def, d) {
      c.fillStyle = 'rgba(0,0,0,0.35)';
      c.fillRect(-d.hl - 0.4, -d.hw + 0.6, 4.6, d.W - 1.2);
      c.fillStyle = '#17181c';
      rr(c, -d.hl - 1.4, -d.hw - 0.6, 3.6, d.W + 1.2, 1);
      c.fill();
    },
  },
  checker: {
    layer: 'under',
    paint(c, _def, d) {
      // black-and-yellow chequer band along both flanks
      const s = 2.3;
      for (let side = -1; side <= 1; side += 2) {
        for (let i = 0, x = d.c0 - 4; x < d.c1 + 4; x += s, i++) {
          c.fillStyle = i % 2 === 0 ? '#16171a' : '#f7d21a';
          c.fillRect(x, side * (d.hw - 1.1) - s / 2, s, s);
        }
      }
    },
  },
  taxiSign: {
    layer: 'over',
    paint(c, _def, d) {
      const x = (d.c0 + d.c1) / 2 - 2.6;
      c.fillStyle = 'rgba(0,0,0,0.35)';
      c.fillRect(x + 1, -6.2, 5.4, 13.6);
      c.fillStyle = '#fff1a8';
      rr(c, x, -6.8, 5.2, 13.6, 1.2);
      c.fill();
      // chequered edge on the roof sign
      for (let i = 0; i < 6; i++) {
        c.fillStyle = i % 2 === 0 ? '#16171a' : '#f7d21a';
        c.fillRect(x, -6.8 + i * (13.6 / 6), 1.5, 13.6 / 6);
      }
      c.fillStyle = '#16171a';
      c.font = '700 3.6px Arial, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.save();
      c.translate(x + 3.4, 0);
      c.rotate(Math.PI / 2);
      c.fillText('TAXI', 0, 0);
      c.restore();
    },
  },
  cargo: {
    layer: 'over',
    paint(c, _def, d, color) {
      // box body behind the cab
      c.fillStyle = shade(color, 0.08);
      rr(c, -d.hl + 1.2, -d.hw + 1.2, d.c0 + d.hl - 2.4, d.W - 2.4, 2);
      c.fill();
      c.strokeStyle = 'rgba(0,0,0,0.3)';
      c.lineWidth = 0.7;
      c.stroke();
    },
  },
  roofRibs: {
    layer: 'over',
    paint(c, _def, d) {
      c.strokeStyle = 'rgba(0,0,0,0.16)';
      c.lineWidth = 0.7;
      c.beginPath();
      for (let x = -d.hl + 6; x < d.c0 - 3; x += 6) {
        c.moveTo(x, -d.hw + 2.4);
        c.lineTo(x, d.hw - 2.4);
      }
      c.stroke();
    },
  },
  policeLivery: {
    layer: 'under',
    paint(c, def, d) {
      c.fillStyle = def.style.trim;
      c.fillRect(d.c0 - 5, -d.hw + 0.5, d.c1 - d.c0 + 10, 3);
      c.fillRect(d.c0 - 5, d.hw - 3.5, d.c1 - d.c0 + 10, 3);
      c.fillRect(d.c1 + 3, -d.hw * 0.55, (d.hl - d.c1) * 0.5, d.W * 0.55);
      c.fillStyle = '#e8d52a';
      for (let x = d.c0 - 5; x < d.c1 + 5; x += 4.4) {
        c.fillRect(x, -d.hw + 3.5, 2.2, 1);
        c.fillRect(x, d.hw - 4.5, 2.2, 1);
      }
    },
  },
  swatLivery: {
    layer: 'over',
    paint(c, _def, d) {
      c.fillStyle = 'rgba(230,232,236,0.9)';
      c.font = '800 7px Arial, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.save();
      c.translate((-d.hl + d.c0) / 2, 0);
      c.fillText('SWAT', 0, 0.4);
      c.restore();
      c.fillStyle = '#3a4250';
      rr(c, d.c0 - 15, -4, 8, 8, 1.5);
      c.fill();
    },
  },
  lightbar: {
    layer: 'over',
    paint(c, _def, d) {
      const x = (d.c0 + d.c1) / 2 - 1.8;
      c.fillStyle = '#15171b';
      rr(c, x, -d.hw * 0.72, 3.6, d.W * 0.72, 1);
      c.fill();
    },
  },
};

function paintVehicle(def: VehicleDef, color: string, wreck: boolean): HTMLCanvasElement {
  const L = def.length * M,
    W = def.width * M;
  const d: Dims = { L, W, hl: L / 2, hw: W / 2, c0: -L / 2 + def.style.cabinStart * L, c1: -L / 2 + def.style.cabinEnd * L };
  const cv = makeCanvas(Math.ceil((L + PAD * 2) * RES), Math.ceil((W + PAD * 2) * RES));
  const c = cv.getContext('2d')!;
  c.scale(RES, RES);
  c.translate(d.hl + PAD, d.hw + PAD);
  const base = wreck ? '#1f1c1a' : color;

  // body with a soft highlight along the centre line
  bodyPath(c, def, d);
  const g = c.createLinearGradient(0, -d.hw, 0, d.hw);
  g.addColorStop(0, shade(base, -0.3));
  g.addColorStop(0.22, base);
  g.addColorStop(0.5, shade(base, wreck ? 0.04 : 0.16));
  g.addColorStop(0.78, base);
  g.addColorStop(1, shade(base, -0.3));
  c.fillStyle = g;
  c.fill();
  c.save();
  bodyPath(c, def, d);
  c.clip();
  // nose and tail shading
  const e = c.createLinearGradient(-d.hl, 0, d.hl, 0);
  e.addColorStop(0, 'rgba(0,0,0,0.3)');
  e.addColorStop(0.12, 'rgba(0,0,0,0)');
  e.addColorStop(0.88, 'rgba(0,0,0,0)');
  e.addColorStop(1, 'rgba(0,0,0,0.22)');
  c.fillStyle = e;
  c.fillRect(-d.hl, -d.hw, L, W);
  if (!wreck) for (const f of def.features) if (VEHICLE_FEATURES[f]?.layer === 'under') VEHICLE_FEATURES[f]!.paint(c, def, d, color);
  // hood creases
  c.strokeStyle = 'rgba(0,0,0,0.2)';
  c.lineWidth = 0.6;
  c.beginPath();
  c.moveTo(d.c1 + 1, -d.hw * 0.62);
  c.lineTo(d.hl - 2, -d.hw * 0.46);
  c.moveTo(d.c1 + 1, d.hw * 0.62);
  c.lineTo(d.hl - 2, d.hw * 0.46);
  c.stroke();
  c.restore();

  // greenhouse: glass all round, roof panel in the middle
  const inset = W * 0.1;
  const glass = wreck ? '#0d0d0f' : def.style.glass;
  c.fillStyle = glass;
  rr(c, d.c0, -d.hw + inset, d.c1 - d.c0, W - inset * 2, W * 0.16);
  c.fill();
  const cabL = d.c1 - d.c0;
  const roofColor = wreck ? '#262220' : def.style.roof === 'body' ? shade(color, 0.07) : def.style.roof;
  c.fillStyle = roofColor;
  rr(c, d.c0 + cabL * 0.17, -d.hw + inset + 1.5, cabL * 0.56, W - inset * 2 - 3, W * 0.1);
  c.fill();
  if (!wreck) {
    // windscreen glare + pillars
    c.fillStyle = 'rgba(255,255,255,0.2)';
    c.beginPath();
    c.moveTo(d.c1 - cabL * 0.2, -d.hw + inset + 2);
    c.lineTo(d.c1 - 1.5, -d.hw + inset + 3);
    c.lineTo(d.c1 - 1.5, -d.hw * 0.1);
    c.lineTo(d.c1 - cabL * 0.2, -d.hw * 0.25);
    c.closePath();
    c.fill();
    c.strokeStyle = shade(color, -0.1);
    c.lineWidth = 0.9;
    c.beginPath();
    for (const sy of [-1, 1]) {
      c.moveTo(d.c0 + cabL * 0.17, sy * (d.hw - inset - 1.5));
      c.lineTo(d.c0 + 1, sy * (d.hw - inset - 0.3));
      c.moveTo(d.c0 + cabL * 0.73, sy * (d.hw - inset - 1.5));
      c.lineTo(d.c1 - 1, sy * (d.hw - inset - 0.3));
    }
    c.stroke();
    // door mirrors
    c.fillStyle = shade(color, -0.25);
    c.fillRect(d.c1 - cabL * 0.12, -d.hw - 2, 2.4, 2.4);
    c.fillRect(d.c1 - cabL * 0.12, d.hw - 0.4, 2.4, 2.4);
    // lamps
    c.fillStyle = '#fff5cf';
    rr(c, d.hl - 2.4, -d.hw + def.style.taper * W + 1.2, 2, W * 0.2, 0.8);
    c.fill();
    rr(c, d.hl - 2.4, d.hw - def.style.taper * W - 1.2 - W * 0.2, 2, W * 0.2, 0.8);
    c.fill();
    c.fillStyle = '#8e1a17';
    c.fillRect(-d.hl + 0.3, -d.hw + 1.4, 1.6, W * 0.22);
    c.fillRect(-d.hl + 0.3, d.hw - 1.4 - W * 0.22, 1.6, W * 0.22);
    for (const f of def.features) if (VEHICLE_FEATURES[f]?.layer === 'over') VEHICLE_FEATURES[f]!.paint(c, def, d, color);
  } else {
    // burnt patches and exposed metal
    c.save();
    bodyPath(c, def, d);
    c.clip();
    for (let i = 0; i < 14; i++) {
      c.fillStyle = i % 3 === 0 ? 'rgba(120,70,40,0.35)' : 'rgba(0,0,0,0.4)';
      c.beginPath();
      c.arc(((i * 37) % L) - d.hl, ((i * 53) % W) - d.hw, 3 + (i % 4) * 1.6, 0, TAU);
      c.fill();
    }
    c.restore();
  }
  bodyPath(c, def, d);
  c.strokeStyle = 'rgba(0,0,0,0.6)';
  c.lineWidth = 0.9;
  c.stroke();
  return cv;
}

/**
 * Draws everything that moves: cars from cached procedural sprites, people,
 * weapons in hand, pickups, payphones, projectiles and objective beacons.
 */
export class EntityRenderer {
  private sprites = new Map<string, HTMLCanvasElement>();

  constructor(private readonly tex: TextureCache) {}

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

  // ---------------------------------------------------------------- objects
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

import { M, TAU, chance, rnd } from '../core/math';

export type ParticleKind = 'spark' | 'smoke' | 'fire' | 'debris' | 'dust' | 'blood' | 'ring' | 'flash' | 'glass';

export interface Particle {
  kind: ParticleKind;
  x: number; y: number; vx: number; vy: number;
  life: number; max: number;
  size: number; grow: number;
  rot: number; spin: number;
  color: string;
  drag: number;
  /** Drawn above buildings (smoke plumes, explosions). */
  above: boolean;
}
export interface Decal {
  kind: 'blood' | 'scorch' | 'oil' | 'hole';
  x: number; y: number; r: number; rot: number; born: number; life: number; seed: number;
}
export interface Skid { x1: number; y1: number; x2: number; y2: number; w: number; a: number; born: number }
export interface Casing {
  x: number; y: number; vx: number; vy: number; z: number; vz: number;
  rot: number; spin: number; born: number; shell: boolean;
}
export interface Popup { text: string; x: number; y: number; color: string; size: number; born: number; life: number }
export interface LightFx { x: number; y: number; r: number; color: string; life: number; max: number }

const MAX_PARTICLES = 700;
const MAX_DECALS = 260;
const MAX_SKIDS = 2600;
const MAX_CASINGS = 220;
export const SKID_LIFE = 26;
export const CASING_LIFE = 14;

/**
 * Simulation state for all the juice: particles, tyre marks, shell casings, decals,
 * transient lights and floating text. Stepped at 60 Hz; drawn by Fx3D (particles) and hud/popups.ts (floating text).
 */
export class FxSystem {
  particles: Particle[] = [];
  decals: Decal[] = [];
  skids: Skid[] = [];
  skidHead = 0;
  casings: Casing[] = [];
  popups: Popup[] = [];
  lights: LightFx[] = [];
  time = 0;

  private add(p: Particle): void {
    if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
    this.particles.push(p);
  }

  spark(x: number, y: number, angle: number, count: number, speed = 9, spread = 0.9): void {
    for (let i = 0; i < count; i++) {
      const a = angle + rnd(-spread, spread),
        s = speed * M * rnd(0.35, 1);
      const life = rnd(0.12, 0.38);
      this.add({
        kind: 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life, max: life, size: rnd(1, 2.2), grow: 0,
        rot: 0, spin: 0, color: chance(0.5) ? '#ffe9a8' : '#ffb347', drag: 3.5, above: false,
      });
    }
  }
  smoke(x: number, y: number, size = 1, dark = 0.5, above = false, vx = 0, vy = 0): void {
    const life = rnd(0.9, 1.8) * (0.7 + size * 0.3);
    const g = Math.round(40 + (1 - dark) * 150);
    this.add({
      kind: 'smoke', x: x + rnd(-3, 3), y: y + rnd(-3, 3), vx: vx + rnd(-10, 10), vy: vy + rnd(-16, -4), life, max: life,
      size: rnd(5, 9) * size, grow: rnd(10, 18) * size, rot: rnd(0, TAU), spin: rnd(-1, 1),
      color: `${g},${g},${Math.min(255, g + 6)}`, drag: 1.2, above,
    });
  }
  fire(x: number, y: number, size = 1, above = false): void {
    const life = rnd(0.25, 0.6);
    this.add({
      kind: 'fire', x: x + rnd(-4, 4) * size, y: y + rnd(-4, 4) * size, vx: rnd(-12, 12), vy: rnd(-34, -8), life, max: life,
      size: rnd(5, 10) * size, grow: -6 * size, rot: 0, spin: 0, color: chance(0.5) ? '255,170,50' : '255,110,30', drag: 1, above,
    });
  }
  debris(x: number, y: number, count: number, color = '#2b2b2f', speed = 10): void {
    for (let i = 0; i < count; i++) {
      const a = rnd(0, TAU),
        s = speed * M * rnd(0.3, 1);
      const life = rnd(0.5, 1.1);
      this.add({
        kind: 'debris', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life, max: life, size: rnd(1.5, 4), grow: 0,
        rot: rnd(0, TAU), spin: rnd(-14, 14), color, drag: 3, above: false,
      });
    }
  }
  dust(x: number, y: number, vx = 0, vy = 0): void {
    const life = rnd(0.4, 0.9);
    this.add({
      kind: 'dust', x: x + rnd(-3, 3), y: y + rnd(-3, 3), vx: vx * 0.2 + rnd(-8, 8), vy: vy * 0.2 + rnd(-8, 8), life, max: life,
      size: rnd(3, 6), grow: rnd(8, 14), rot: 0, spin: 0, color: '150,132,104', drag: 2, above: false,
    });
  }
  blood(x: number, y: number, angle: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = angle + rnd(-0.8, 0.8),
        s = M * rnd(2, 9);
      const life = rnd(0.18, 0.4);
      this.add({
        kind: 'blood', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life, max: life, size: rnd(1.2, 2.6), grow: 0,
        rot: 0, spin: 0, color: '#9e0f1e', drag: 5, above: false,
      });
    }
    if (chance(0.5)) this.decal('blood', x + Math.cos(angle) * rnd(6, 20), y + Math.sin(angle) * rnd(6, 20), rnd(0.2, 0.45) * M);
  }
  glass(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = rnd(0, TAU),
        s = M * rnd(1, 6);
      const life = rnd(0.3, 0.7);
      this.add({
        kind: 'glass', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life, max: life, size: rnd(1, 2.4), grow: 0,
        rot: rnd(0, TAU), spin: rnd(-10, 10), color: '#cfe9ff', drag: 4, above: false,
      });
    }
  }
  /** Expanding shockwave ring. */
  ring(x: number, y: number, radius: number, color = '255,220,160', life = 0.45): void {
    this.add({ kind: 'ring', x, y, vx: 0, vy: 0, life, max: life, size: radius * 0.15, grow: radius / life, rot: 0, spin: 0, color, drag: 0, above: true });
  }
  /** Muzzle flash sprite + a short light. */
  flash(x: number, y: number, angle: number, size: number): void {
    this.add({ kind: 'flash', x, y, vx: 0, vy: 0, life: 0.05, max: 0.05, size: size * 9, grow: 0, rot: angle, spin: 0, color: '255,214,120', drag: 0, above: false });
    this.light(x, y, size * 7 * M, '255,200,120', 0.07);
  }
  light(x: number, y: number, r: number, color: string, life: number): void {
    if (this.lights.length > 40) this.lights.shift();
    this.lights.push({ x, y, r, color, life, max: life });
  }

  decal(kind: Decal['kind'], x: number, y: number, r: number, life = 55): void {
    if (this.decals.length >= MAX_DECALS) this.decals.shift();
    this.decals.push({ kind, x, y, r, rot: rnd(0, TAU), born: this.time, life, seed: Math.floor(rnd(0, 1e6)) });
  }
  skid(x1: number, y1: number, x2: number, y2: number, w: number, a: number): void {
    const s: Skid = { x1, y1, x2, y2, w, a, born: this.time };
    if (this.skids.length < MAX_SKIDS) this.skids.push(s);
    else {
      this.skids[this.skidHead] = s;
      this.skidHead = (this.skidHead + 1) % MAX_SKIDS;
    }
  }
  /** Eject a casing to the right of the firing direction. */
  casing(x: number, y: number, angle: number, shell: boolean): void {
    if (this.casings.length >= MAX_CASINGS) this.casings.shift();
    const a = angle + Math.PI / 2 + rnd(-0.4, 0.4),
      s = M * rnd(2.5, 4.5);
    this.casings.push({
      x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, z: 6, vz: rnd(30, 55), rot: rnd(0, TAU), spin: rnd(-28, 28), born: this.time, shell,
    });
  }
  popup(text: string, x: number, y: number, color = '#ffffff', size = 14, life = 1.3): void {
    if (this.popups.length > 40) this.popups.shift();
    this.popups.push({ text, x, y, color, size, born: this.time, life });
  }

  /** Full explosion visual: flash, ring, fire ball, smoke column, debris, scorch. */
  explosionFx(x: number, y: number, radius: number): void {
    this.ring(x, y, radius * 1.25);
    this.ring(x, y, radius * 0.8, '255,255,255', 0.25);
    this.light(x, y, radius * 3.2, '255,190,110', 0.5);
    for (let i = 0; i < 26; i++) this.fire(x + rnd(-1, 1) * radius * 0.45, y + rnd(-1, 1) * radius * 0.45, rnd(1.6, 3.2), true);
    for (let i = 0; i < 16; i++) this.smoke(x + rnd(-1, 1) * radius * 0.5, y + rnd(-1, 1) * radius * 0.5, rnd(2, 3.6), rnd(0.6, 0.95), true);
    this.spark(x, y, 0, 26, 22, Math.PI);
    this.debris(x, y, 16, '#1d1d20', 16);
    this.decal('scorch', x, y, radius * 0.62, 90);
  }

  update(dt: number): void {
    this.time += dt;
    const ps = this.particles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i]!;
      p.life -= dt;
      if (p.life <= 0) {
        ps[i] = ps[ps.length - 1]!;
        ps.pop();
        continue;
      }
      const k = Math.max(0, 1 - p.drag * dt);
      p.vx *= k;
      p.vy *= k;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.size = Math.max(0.2, p.size + p.grow * dt);
      p.rot += p.spin * dt;
    }
    for (let i = this.lights.length - 1; i >= 0; i--) {
      const l = this.lights[i]!;
      l.life -= dt;
      if (l.life <= 0) this.lights.splice(i, 1);
    }
    for (const c of this.casings) {
      if (c.z <= 0 && c.vz === 0) continue;
      c.vz -= 260 * dt;
      c.z += c.vz * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.spin * dt;
      if (c.z <= 0) {
        c.z = 0;
        if (Math.abs(c.vz) > 30) {
          c.vz = -c.vz * 0.4; // bounce
          c.vx *= 0.5;
          c.vy *= 0.5;
          c.spin *= 0.5;
        } else {
          c.vz = 0;
          c.vx = c.vy = c.spin = 0;
        }
      }
    }
    while (this.casings.length && this.time - this.casings[0]!.born > CASING_LIFE) this.casings.shift();
    while (this.decals.length && this.time - this.decals[0]!.born > this.decals[0]!.life) this.decals.shift();
    while (this.popups.length && this.time - this.popups[0]!.born > this.popups[0]!.life) this.popups.shift();
  }

  clear(): void {
    this.particles.length = this.decals.length = this.skids.length = this.casings.length = this.popups.length = this.lights.length = 0;
    this.skidHead = 0;
  }
}

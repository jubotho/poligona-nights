import { M, TAU, Rng } from '../core/math';

export type ParticleKind = 'spark' | 'smoke' | 'fire' | 'debris' | 'dust' | 'ring' | 'glass';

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
  /** The level it is on: a bridge's deck, or the ground (`Entity.level`). */
  level: number;
}
export interface Decal {
  kind: 'scorch' | 'oil';
  x: number; y: number; r: number; rot: number; born: number; life: number; seed: number; level: number;
}
export interface Skid { x1: number; y1: number; x2: number; y2: number; w: number; a: number; born: number; level: number }
export interface Popup { text: string; x: number; y: number; color: string; size: number; born: number; life: number }
export interface LightFx { x: number; y: number; r: number; color: string; life: number; max: number; level: number }

const MAX_PARTICLES = 700;
const MAX_DECALS = 260;
const MAX_SKIDS = 2600;
export const SKID_LIFE = 26;

/**
 * Simulation state for all the juice: particles, tyre marks, decals,
 * transient lights and floating text. Stepped at 60 Hz; drawn by Fx3D (particles) and hud/popups.ts (floating text).
 *
 * What is made is on the ground; for a thing on a bridge's deck ask `on(its level)` and
 * make it there: `fx.on(v.level).smoke(...)`.
 */
export class FxSystem {
  particles: Particle[] = [];
  decals: Decal[] = [];
  skids: Skid[] = [];
  skidHead = 0;
  popups: Popup[] = [];
  lights: LightFx[] = [];
  time = 0;
  /** The level what is made here is on. */
  readonly level: number;
  /** The one the world steps: it keeps everything made, on whatever level. */
  private readonly all: FxSystem;
  /** Its other levels' makers, made when first asked for. */
  private readonly tiers: FxSystem[] = [];

  /** Effects draw from their own stream, so how many sparks fly never shifts gameplay. */
  constructor(readonly rng: Rng, of?: FxSystem, level = 0) {
    this.all = of ?? this;
    this.level = level;
    if (of) {
      this.particles = of.particles;
      this.decals = of.decals;
      this.skids = of.skids;
      this.popups = of.popups;
      this.lights = of.lights;
    }
  }

  /** Where to make what is on `level` (a bridge's deck): the same effects, kept and stepped with the rest. */
  on(level: number): FxSystem {
    if (level === this.level) return this;
    const all = this.all;
    return level === 0 ? all : (all.tiers[level] ??= new FxSystem(this.rng, all, level));
  }

  private add(p: Omit<Particle, 'level'>): void {
    if (this.particles.length >= MAX_PARTICLES) this.particles.shift();
    (p as Particle).level = this.level;
    this.particles.push(p as Particle);
  }

  spark(x: number, y: number, angle: number, count: number, speed = 9, spread = 0.9): void {
    for (let i = 0; i < count; i++) {
      const a = angle + this.rng.range(-spread, spread),
        s = speed * M * this.rng.range(0.35, 1);
      const life = this.rng.range(0.12, 0.38);
      this.add({
        kind: 'spark', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life, max: life, size: this.rng.range(1, 2.2), grow: 0,
        rot: 0, spin: 0, color: this.rng.chance(0.5) ? '#ffe9a8' : '#ffb347', drag: 3.5, above: false,
      });
    }
  }
  smoke(x: number, y: number, size = 1, dark = 0.5, above = false, vx = 0, vy = 0): void {
    const life = this.rng.range(0.9, 1.8) * (0.7 + size * 0.3);
    const g = Math.round(40 + (1 - dark) * 150);
    this.add({
      kind: 'smoke', x: x + this.rng.range(-3, 3), y: y + this.rng.range(-3, 3), vx: vx + this.rng.range(-10, 10), vy: vy + this.rng.range(-16, -4), life, max: life,
      size: this.rng.range(5, 9) * size, grow: this.rng.range(10, 18) * size, rot: this.rng.range(0, TAU), spin: this.rng.range(-1, 1),
      color: `${g},${g},${Math.min(255, g + 6)}`, drag: 1.2, above,
    });
  }
  fire(x: number, y: number, size = 1, above = false): void {
    const life = this.rng.range(0.25, 0.6);
    this.add({
      kind: 'fire', x: x + this.rng.range(-4, 4) * size, y: y + this.rng.range(-4, 4) * size, vx: this.rng.range(-12, 12), vy: this.rng.range(-34, -8), life, max: life,
      size: this.rng.range(5, 10) * size, grow: -6 * size, rot: 0, spin: 0, color: this.rng.chance(0.5) ? '255,170,50' : '255,110,30', drag: 1, above,
    });
  }
  debris(x: number, y: number, count: number, color = '#2b2b2f', speed = 10): void {
    for (let i = 0; i < count; i++) {
      const a = this.rng.range(0, TAU),
        s = speed * M * this.rng.range(0.3, 1);
      const life = this.rng.range(0.5, 1.1);
      this.add({
        kind: 'debris', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life, max: life, size: this.rng.range(1.5, 4), grow: 0,
        rot: this.rng.range(0, TAU), spin: this.rng.range(-14, 14), color, drag: 3, above: false,
      });
    }
  }
  dust(x: number, y: number, vx = 0, vy = 0): void {
    const life = this.rng.range(0.4, 0.9);
    this.add({
      kind: 'dust', x: x + this.rng.range(-3, 3), y: y + this.rng.range(-3, 3), vx: vx * 0.2 + this.rng.range(-8, 8), vy: vy * 0.2 + this.rng.range(-8, 8), life, max: life,
      size: this.rng.range(3, 6), grow: this.rng.range(8, 14), rot: 0, spin: 0, color: '150,132,104', drag: 2, above: false,
    });
  }
  glass(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = this.rng.range(0, TAU),
        s = M * this.rng.range(1, 6);
      const life = this.rng.range(0.3, 0.7);
      this.add({
        kind: 'glass', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life, max: life, size: this.rng.range(1, 2.4), grow: 0,
        rot: this.rng.range(0, TAU), spin: this.rng.range(-10, 10), color: '#cfe9ff', drag: 4, above: false,
      });
    }
  }
  /** A ball of snow or a bolt of frost bursting: a puff of snow and a glitter of ice (`big`: it froze someone). */
  snow(x: number, y: number, big = false): void {
    const n = big ? 9 : 5;
    for (let i = 0; i < n; i++) {
      const life = this.rng.range(0.35, 0.8);
      this.add({
        kind: 'dust', x: x + this.rng.range(-3, 3), y: y + this.rng.range(-3, 3), vx: this.rng.range(-26, 26), vy: this.rng.range(-26, 26), life, max: life,
        size: this.rng.range(2, 4), grow: this.rng.range(6, 12), rot: 0, spin: 0, color: '238,246,255', drag: 3, above: false,
      });
    }
    this.glass(x, y, big ? 10 : 4);
    if (big) this.ring(x, y, 2.2 * M, '200,235,255', 0.4);
  }
  /** Expanding shockwave ring. */
  ring(x: number, y: number, radius: number, color = '255,220,160', life = 0.45): void {
    this.add({ kind: 'ring', x, y, vx: 0, vy: 0, life, max: life, size: radius * 0.15, grow: radius / life, rot: 0, spin: 0, color, drag: 0, above: true });
  }
  light(x: number, y: number, r: number, color: string, life: number): void {
    if (this.lights.length > 40) this.lights.shift();
    this.lights.push({ x, y, r, color, life, max: life, level: this.level });
  }

  decal(kind: Decal['kind'], x: number, y: number, r: number, life = 55): void {
    if (this.decals.length >= MAX_DECALS) this.decals.shift();
    this.decals.push({ kind, x, y, r, rot: this.rng.range(0, TAU), born: this.all.time, life, seed: Math.floor(this.rng.range(0, 1e6)), level: this.level });
  }
  skid(x1: number, y1: number, x2: number, y2: number, w: number, a: number): void {
    const all = this.all;
    const s: Skid = { x1, y1, x2, y2, w, a, born: all.time, level: this.level };
    if (this.skids.length < MAX_SKIDS) this.skids.push(s);
    else {
      this.skids[all.skidHead] = s;
      all.skidHead = (all.skidHead + 1) % MAX_SKIDS;
    }
  }
  /** Told of every floating text (the game server sends them on to the players). */
  onPopup: ((p: Popup) => void) | null = null;

  popup(text: string, x: number, y: number, color = '#ffffff', size = 14, life = 1.3): void {
    if (this.popups.length > 40) this.popups.shift();
    const p = { text, x, y, color, size, born: this.all.time, life };
    this.popups.push(p);
    this.all.onPopup?.(p);
  }

  /** Full explosion visual: flash, ring, fire ball, smoke column, debris, scorch. */
  explosionFx(x: number, y: number, radius: number): void {
    this.ring(x, y, radius * 1.25);
    this.ring(x, y, radius * 0.8, '255,255,255', 0.25);
    this.light(x, y, radius * 3.2, '255,190,110', 0.5);
    for (let i = 0; i < 26; i++) this.fire(x + this.rng.range(-1, 1) * radius * 0.45, y + this.rng.range(-1, 1) * radius * 0.45, this.rng.range(1.6, 3.2), true);
    for (let i = 0; i < 16; i++) this.smoke(x + this.rng.range(-1, 1) * radius * 0.5, y + this.rng.range(-1, 1) * radius * 0.5, this.rng.range(2, 3.6), this.rng.range(0.6, 0.95), true);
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
    while (this.decals.length && this.time - this.decals[0]!.born > this.decals[0]!.life) this.decals.shift();
    while (this.popups.length && this.time - this.popups[0]!.born > this.popups[0]!.life) this.popups.shift();
  }

  clear(): void {
    this.particles.length = this.decals.length = this.skids.length = this.popups.length = this.lights.length = 0;
    this.skidHead = 0;
  }
}

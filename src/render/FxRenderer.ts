import { TAU, clamp01, hash32 } from '../core/math';
import type { AABB } from '../core/math';
import { CASING_LIFE, SKID_LIFE } from '../systems/FxSystem';
import type { FxSystem } from '../systems/FxSystem';
import type { TextureCache } from './TextureCache';

const inView = (v: AABB, x: number, y: number, pad: number): boolean =>
  x >= v.minX - pad && x <= v.maxX + pad && y >= v.minY - pad && y <= v.maxY + pad;

/** Draws the FxSystem: tyre marks, decals, casings, particles and floating text. */
export class FxRenderer {
  constructor(private readonly tex: TextureCache) {}

  /** Things painted on the tarmac: fading skid marks, blood, oil, scorch, bullet holes, spent brass. */
  ground(ctx: CanvasRenderingContext2D, fx: FxSystem, view: AABB): void {
    const now = fx.time;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#0b0b0d';
    // bucket by opacity so thousands of segments need only a handful of strokes
    const BUCKETS = 5;
    for (let b = 0; b < BUCKETS; b++) {
      let any = false;
      ctx.beginPath();
      for (const s of fx.skids) {
        const age = now - s.born;
        if (age > SKID_LIFE) continue;
        const a = s.a * (1 - age / SKID_LIFE);
        if (Math.min(BUCKETS - 1, Math.floor(a * BUCKETS * 1.6)) !== b) continue;
        if (!inView(view, s.x1, s.y1, 40)) continue;
        ctx.moveTo(s.x1, s.y1);
        ctx.lineTo(s.x2, s.y2);
        any = true;
      }
      if (!any) continue;
      ctx.globalAlpha = ((b + 0.6) / BUCKETS) * 0.62;
      ctx.lineWidth = 3.2;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    for (const d of fx.decals) {
      if (!inView(view, d.x, d.y, d.r * 2)) continue;
      const age = now - d.born;
      const fade = clamp01((d.life - age) / 8);
      if (fade <= 0) continue;
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.rot);
      if (d.kind === 'scorch') {
        const g = ctx.createRadialGradient(0, 0, d.r * 0.1, 0, 0, d.r);
        g.addColorStop(0, `rgba(8,6,6,${0.82 * fade})`);
        g.addColorStop(0.55, `rgba(16,12,10,${0.5 * fade})`);
        g.addColorStop(1, 'rgba(16,12,10,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, d.r, 0, TAU);
        ctx.fill();
        // radial soot streaks
        ctx.strokeStyle = `rgba(10,8,8,${0.35 * fade})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * TAU + (hash32(d.seed + i) % 100) / 100;
          const r = d.r * (0.7 + (hash32(d.seed * 3 + i) % 60) / 100);
          ctx.moveTo(Math.cos(a) * d.r * 0.3, Math.sin(a) * d.r * 0.3);
          ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        ctx.stroke();
      } else if (d.kind === 'hole') {
        ctx.fillStyle = `rgba(10,10,12,${0.7 * fade})`;
        ctx.beginPath();
        ctx.arc(0, 0, d.r, 0, TAU);
        ctx.fill();
      } else {
        // irregular splat: a few overlapping lobes
        ctx.fillStyle = d.kind === 'blood' ? `rgba(118,10,22,${0.78 * fade})` : `rgba(12,12,16,${0.55 * fade})`;
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * TAU;
          const r = d.r * (0.35 + (hash32(d.seed + i * 7) % 55) / 100);
          const ox = Math.cos(a) * d.r * 0.42,
            oy = Math.sin(a) * d.r * 0.42;
          ctx.moveTo(ox + r, oy);
          ctx.arc(ox, oy, r, 0, TAU);
        }
        ctx.fill();
      }
      ctx.restore();
    }

    for (const c of fx.casings) {
      if (!inView(view, c.x, c.y, 10)) continue;
      const fade = clamp01((CASING_LIFE - (now - c.born)) / 2);
      ctx.save();
      ctx.translate(c.x, c.y - c.z * 0.35);
      ctx.rotate(c.rot);
      ctx.globalAlpha = fade;
      ctx.fillStyle = c.shell ? '#b3261e' : '#d9a441';
      ctx.fillRect(-1.6, -0.7, c.shell ? 4 : 3.2, 1.4);
      ctx.fillStyle = c.shell ? '#d9a441' : '#fff0b8';
      ctx.fillRect(-1.6, -0.7, 1, 1.4);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  /**
   * Particles. 'low' is drawn under buildings, 'high' over them (smoke plumes,
   * fireballs), and 'glow' re-draws only the self-lit kinds after the night layer.
   */
  particles(ctx: CanvasRenderingContext2D, fx: FxSystem, view: AABB, layer: 'low' | 'high' | 'glow'): void {
    ctx.lineCap = 'round';
    for (const p of fx.particles) {
      if (layer === 'glow') {
        if (p.kind !== 'fire' && p.kind !== 'spark' && p.kind !== 'flash' && p.kind !== 'ring') continue;
      } else if (p.above !== (layer === 'high')) continue;
      if (!inView(view, p.x, p.y, p.size * 3 + 20)) continue;
      const t = clamp01(p.life / p.max);
      switch (p.kind) {
        case 'spark':
          ctx.globalCompositeOperation = 'lighter';
          ctx.strokeStyle = p.color;
          ctx.globalAlpha = t;
          ctx.lineWidth = p.size;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
          ctx.stroke();
          ctx.globalCompositeOperation = 'source-over';
          break;
        case 'smoke':
        case 'dust': {
          ctx.globalAlpha = 1;
          const a = (p.kind === 'dust' ? 0.32 : 0.42) * Math.min(1, t * 1.6) * Math.min(1, (1 - t) * 6 + 0.25);
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
          g.addColorStop(0, `rgba(${p.color},${a})`);
          g.addColorStop(0.6, `rgba(${p.color},${a * 0.6})`);
          g.addColorStop(1, `rgba(${p.color},0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, TAU);
          ctx.fill();
          break;
        }
        case 'fire': {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = t * 0.9;
          const s = p.size * 2.2;
          ctx.drawImage(this.tex.glow(p.color), p.x - s, p.y - s, s * 2, s * 2);
          ctx.globalCompositeOperation = 'source-over';
          break;
        }
        case 'debris':
        case 'glass':
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.globalAlpha = Math.min(1, t * 2);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.7);
          ctx.restore();
          break;
        case 'blood':
          ctx.globalAlpha = t;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, TAU);
          ctx.fill();
          break;
        case 'ring':
          ctx.globalAlpha = 1;
          ctx.strokeStyle = `rgba(${p.color},${t * 0.85})`;
          ctx.lineWidth = 2 + t * 7;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, TAU);
          ctx.stroke();
          break;
        case 'flash': {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = 0.95;
          ctx.fillStyle = '#fff2c2';
          // four-pointed muzzle star stretched along the barrel
          ctx.beginPath();
          ctx.moveTo(p.size * 1.5, 0);
          ctx.lineTo(p.size * 0.2, p.size * 0.22);
          ctx.lineTo(0, p.size * 0.62);
          ctx.lineTo(-p.size * 0.18, p.size * 0.2);
          ctx.lineTo(-p.size * 0.5, 0);
          ctx.lineTo(-p.size * 0.18, -p.size * 0.2);
          ctx.lineTo(0, -p.size * 0.62);
          ctx.lineTo(p.size * 0.2, -p.size * 0.22);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
          break;
        }
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  /** Floating "$", "WANTED", "HEADSHOT" text. Drawn in world space so it stays put. */
  popups(ctx: CanvasRenderingContext2D, fx: FxSystem, zoom: number): void {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const p of fx.popups) {
      const t = (fx.time - p.born) / p.life;
      if (t < 0 || t > 1) continue;
      const pop = t < 0.12 ? 0.6 + (t / 0.12) * 0.55 : 1.15 - Math.min(0.15, (t - 0.12) * 0.6);
      const size = (p.size * pop) / Math.max(0.7, zoom * 0.8);
      ctx.globalAlpha = t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1;
      ctx.font = `900 ${size}px Impact, "Arial Narrow", "Helvetica Neue", sans-serif`;
      const y = p.y - t * 26;
      ctx.strokeStyle = 'rgba(8,6,20,0.9)';
      ctx.lineWidth = size * 0.26;
      ctx.strokeText(p.text, p.x, y);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x, y);
    }
    ctx.globalAlpha = 1;
  }
  /**
   * The same floating text for a view that is not flat: every popup is placed
   * through `project` (world px → screen px) and drawn in screen space.
   */
  popupsScreen(ctx: CanvasRenderingContext2D, fx: FxSystem, project: (x: number, y: number) => { x: number; y: number }, scale: number): void {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const p of fx.popups) {
      const t = (fx.time - p.born) / p.life;
      if (t < 0 || t > 1) continue;
      const pop = t < 0.12 ? 0.6 + (t / 0.12) * 0.55 : 1.15 - Math.min(0.15, (t - 0.12) * 0.6);
      const size = p.size * pop * scale * 1.25;
      const s = project(p.x, p.y);
      ctx.globalAlpha = t > 0.7 ? 1 - (t - 0.7) / 0.3 : 1;
      ctx.font = `900 ${size}px Impact, "Arial Narrow", "Helvetica Neue", sans-serif`;
      const y = s.y * scale - (20 + t * 34) * scale;
      ctx.strokeStyle = 'rgba(8,6,20,0.9)';
      ctx.lineWidth = size * 0.26;
      ctx.strokeText(p.text, s.x * scale, y);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, s.x * scale, y);
    }
    ctx.globalAlpha = 1;
  }
}

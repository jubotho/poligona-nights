import type { FxSystem } from '../../systems/FxSystem';

/** Floating text ("+$50", "WASTED"…) over the 3D view, at the screen point `project` gives for its world spot. */
export function drawPopups(ctx: CanvasRenderingContext2D, fx: FxSystem, project: (x: number, y: number) => { x: number; y: number }, scale: number): void {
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

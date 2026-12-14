import { clamp, damp, lerp } from './math';
import type { AABB, Vec2 } from './math';

/**
 * How a renderer that is not a flat top-down view maps between the screen and
 * the world. The 3D view installs one; with none, the camera's own 2D maths apply.
 */
export interface CameraProjector {
  /** World px → CSS px on screen. */
  toScreen(wx: number, wy: number): Vec2;
  /** CSS px on screen → world px. */
  toWorld(sx: number, sy: number): Vec2;
  /** World rectangle that contains everything on screen, grown by `margin` world px. */
  bounds(margin: number): AABB;
  /** Could the player see this ground point? (A camera at eye level sees a cone, not a rectangle.) */
  isVisible?(x: number, y: number, margin: number): boolean;
}

/**
 * Spring-damper follow camera with velocity look-ahead, speed-based zoom and
 * trauma screen shake. Simulated at the fixed step, rendered interpolated.
 */
export class Camera {
  x = 0;
  y = 0;
  zoom = 1;
  private px = 0;
  private py = 0;
  private pzoom = 1;
  private vx = 0;
  private vy = 0;
  private trauma = 0;
  private time = 0;
  private kickX = 0;
  private kickY = 0;
  private pShakeX = 0;
  private pShakeY = 0;
  private shakeX = 0;
  private shakeY = 0;

  /** Interpolated values for the frame being drawn. */
  rx = 0;
  ry = 0;
  rzoom = 1;
  /** Viewport in CSS pixels. */
  viewW = 1280;
  viewH = 720;
  /** Set by a perspective renderer so aiming, prompts and spawn culling follow what is really on screen. */
  projector: CameraProjector | null = null;
  /** Scales every zoom level so bigger windows do not simply show more world. */
  get baseScale(): number {
    return clamp(this.viewH / 860, 0.62, 1.7);
  }

  resize(w: number, h: number): void {
    this.viewW = w;
    this.viewH = h;
  }

  snapTo(x: number, y: number, zoom = this.zoom): void {
    this.x = this.px = this.rx = x;
    this.y = this.py = this.ry = y;
    this.zoom = this.pzoom = this.rzoom = zoom;
    this.vx = this.vy = 0;
  }

  addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }
  /** Recoil: an instant nudge (world px) that springs back. */
  kick(dx: number, dy: number): void {
    this.kickX += dx;
    this.kickY += dy;
  }

  /**
   * @param tx,ty   follow target (world px)
   * @param tvx,tvy target velocity, used for directional look-ahead
   * @param lookX,lookY extra offset (e.g. toward the aim point on foot)
   */
  update(dt: number, tx: number, ty: number, tvx: number, tvy: number, targetZoom: number, lookX = 0, lookY = 0): void {
    this.px = this.x;
    this.py = this.y;
    this.pzoom = this.zoom;
    this.pShakeX = this.shakeX;
    this.pShakeY = this.shakeY;
    this.time += dt;

    const z = this.zoom * this.baseScale;
    const maxLead = (Math.min(this.viewW, this.viewH) * 0.26) / z;
    let leadX = tvx * 0.42,
      leadY = tvy * 0.42;
    const lead = Math.hypot(leadX, leadY);
    if (lead > maxLead) {
      leadX *= maxLead / lead;
      leadY *= maxLead / lead;
    }
    const gx = tx + leadX + lookX,
      gy = ty + leadY + lookY;
    // critically damped spring
    const omega = 6.5;
    this.vx += (omega * omega * (gx - this.x) - 2 * omega * this.vx) * dt;
    this.vy += (omega * omega * (gy - this.y) - 2 * omega * this.vy) * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.zoom = damp(this.zoom, targetZoom, 2.4, dt);

    this.trauma = Math.max(0, this.trauma - 1.5 * dt);
    const s = this.trauma * this.trauma * 20;
    const t = this.time * 42;
    this.kickX = damp(this.kickX, 0, 14, dt);
    this.kickY = damp(this.kickY, 0, 14, dt);
    this.shakeX = (Math.sin(t * 1.3) + Math.sin(t * 2.9 + 1.7)) * 0.5 * s + this.kickX;
    this.shakeY = (Math.sin(t * 1.7 + 4.1) + Math.sin(t * 3.3 + 0.3)) * 0.5 * s + this.kickY;
  }

  /** Blend previous → current state for rendering between fixed steps. */
  interpolate(alpha: number): void {
    this.rx = lerp(this.px, this.x, alpha) + lerp(this.pShakeX, this.shakeX, alpha);
    this.ry = lerp(this.py, this.y, alpha) + lerp(this.pShakeY, this.shakeY, alpha);
    this.rzoom = lerp(this.pzoom, this.zoom, alpha) * this.baseScale;
  }

  worldToScreen(wx: number, wy: number): Vec2 {
    if (this.projector) return this.projector.toScreen(wx, wy);
    return { x: (wx - this.rx) * this.rzoom + this.viewW / 2, y: (wy - this.ry) * this.rzoom + this.viewH / 2 };
  }
  screenToWorld(sx: number, sy: number): Vec2 {
    if (this.projector) return this.projector.toWorld(sx, sy);
    return { x: (sx - this.viewW / 2) / this.rzoom + this.rx, y: (sy - this.viewH / 2) / this.rzoom + this.ry };
  }
  /** Visible world rectangle, grown by `margin` world px. */
  viewBounds(margin = 0): AABB {
    if (this.projector) return this.projector.bounds(margin);
    const hw = this.viewW / 2 / this.rzoom + margin,
      hh = this.viewH / 2 / this.rzoom + margin;
    return { minX: this.rx - hw, minY: this.ry - hh, maxX: this.rx + hw, maxY: this.ry + hh };
  }
  isVisible(x: number, y: number, margin = 0): boolean {
    if (this.projector?.isVisible) return this.projector.isVisible(x, y, margin);
    if (this.projector) {
      const b = this.projector.bounds(margin);
      return x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY;
    }
    const hw = this.viewW / 2 / this.rzoom + margin,
      hh = this.viewH / 2 / this.rzoom + margin;
    return Math.abs(x - this.rx) <= hw && Math.abs(y - this.ry) <= hh;
  }
}

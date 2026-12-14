import { damp } from './math';
import type { AABB, Vec2 } from './math';

/** How the 3D view maps between the screen and the world. */
export interface CameraProjector {
  /** World px → CSS px on screen (off screen when behind the camera). */
  toScreen(wx: number, wy: number): Vec2;
  /** CSS px on screen → world px. */
  toWorld(sx: number, sy: number): Vec2;
  /** World rectangle that contains everything the camera can draw, grown by `margin` world px. */
  bounds(margin: number): AABB;
  /** Could the player see this ground point? (A view cone out to the draw distance.) */
  isVisible(x: number, y: number, margin: number): boolean;
}

/** Before the 3D view is up nothing is on screen. */
const NO_VIEW: CameraProjector = {
  toScreen: () => ({ x: -1e5, y: -1e5 }),
  toWorld: () => ({ x: 0, y: 0 }),
  bounds: () => ({ minX: 0, minY: 0, maxX: 0, maxY: 0 }),
  isVisible: () => false,
};

/**
 * What gameplay knows about the screen: its size and, through the 3D view's projector,
 * which world point is under a screen point and what the player can see. It also turns
 * hits, blasts and recoil into camera shake (`addTrauma`, `kick`), stepped at 60 Hz and
 * applied by the camera rigs as small turns of the view.
 */
export class Camera {
  /** Viewport in CSS pixels. */
  viewW = 1280;
  viewH = 720;
  /** Installed by the 3D view. */
  projector: CameraProjector = NO_VIEW;
  /** Shake of the current step, radians of yaw and pitch (pitch includes the recoil climb). */
  shakeYaw = 0;
  shakePitch = 0;
  private trauma = 0;
  private climb = 0;
  private time = 0;

  resize(w: number, h: number): void {
    this.viewW = w;
    this.viewH = h;
  }

  addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }
  /** Recoil: the view climbs by `amount` (a weapon's `recoil`) and settles back. */
  kick(amount: number): void {
    this.climb = Math.min(0.12, this.climb + amount * 0.006);
  }

  update(dt: number): void {
    this.time += dt;
    this.trauma = Math.max(0, this.trauma - 1.5 * dt);
    this.climb = damp(this.climb, 0, 10, dt);
    const s = this.trauma * this.trauma * 0.03;
    const t = this.time * 42;
    this.shakeYaw = (Math.sin(t * 1.3) + Math.sin(t * 2.9 + 1.7)) * 0.5 * s;
    this.shakePitch = (Math.sin(t * 1.7 + 4.1) + Math.sin(t * 3.3 + 0.3)) * 0.5 * s + this.climb;
  }

  worldToScreen(wx: number, wy: number): Vec2 {
    return this.projector.toScreen(wx, wy);
  }
  screenToWorld(sx: number, sy: number): Vec2 {
    return this.projector.toWorld(sx, sy);
  }
  /** World rectangle around everything the camera can draw, grown by `margin` world px. */
  viewBounds(margin = 0): AABB {
    return this.projector.bounds(margin);
  }
  isVisible(x: number, y: number, margin = 0): boolean {
    return this.projector.isVisible(x, y, margin);
  }
}

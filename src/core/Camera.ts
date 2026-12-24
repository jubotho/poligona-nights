import { M } from './math';
import type { AABB, Vec2 } from './math';

/** How the 3D view maps between the screen and the world. */
export interface CameraProjector {
  /** World px, `above` metres over the ground (a chest's height when left out) → CSS px on screen (off screen when behind the camera). */
  toScreen(wx: number, wy: number, above?: number): Vec2;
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

/** Where a player without a 3D view stands and looks (see `viewCone`). */
export interface Eye {
  x: number;
  y: number;
  /** Heading of the look, radians (like `Player.lookYaw`). */
  yaw: number;
}

/** Half the width of a headless player's view cone (radians): about 75° in all. */
const CONE_HALF = (37.5 * Math.PI) / 180;
/** How far a headless player is taken to see. */
const CONE_RANGE = 250 * M;
/** Round the player everything counts as seen: a third-person camera stands behind them. */
const CONE_NEAR = 12 * M;

/**
 * The view of a player with no 3D view (the game server): a cone from where they stand
 * along where they look, so traffic and people never pop in in front of them. The 3D
 * view installs its own projector on the local player's camera instead.
 */
export function viewCone(eye: () => Eye): CameraProjector {
  return {
    toScreen: () => ({ x: -1e5, y: -1e5 }),
    toWorld: () => {
      const e = eye();
      return { x: e.x, y: e.y };
    },
    bounds: (margin) => {
      const e = eye();
      const r = CONE_RANGE + margin;
      return { minX: e.x - r, minY: e.y - r, maxX: e.x + r, maxY: e.y + r };
    },
    isVisible: (x, y, margin) => {
      const e = eye();
      const dx = x - e.x,
        dy = y - e.y;
      const d = Math.hypot(dx, dy);
      if (d <= CONE_NEAR + margin) return true;
      if (d > CONE_RANGE + margin) return false;
      const off = Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - e.yaw), Math.cos(Math.atan2(dy, dx) - e.yaw)));
      return off <= CONE_HALF + Math.asin(Math.min(1, margin / d));
    },
  };
}

/**
 * What gameplay knows about the screen: its size and, through the 3D view's projector,
 * which world point is under a screen point and what the player can see. It also turns
 * crashes and blasts into camera shake (`addTrauma`), stepped at 60 Hz and applied by
 * the camera rigs as small turns of the view.
 */
export class Camera {
  /** Viewport in CSS pixels. */
  viewW = 1280;
  viewH = 720;
  /** Installed by the 3D view (in the browser) or a `viewCone` (a player with no view). */
  projector: CameraProjector = NO_VIEW;
  /** Shake of the current step, radians of yaw and pitch. */
  shakeYaw = 0;
  shakePitch = 0;
  private trauma = 0;
  private time = 0;

  resize(w: number, h: number): void {
    this.viewW = w;
    this.viewH = h;
  }

  /** How hard the view is being shaken now, 0–1. */
  get jolt(): number {
    return this.trauma;
  }

  addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  update(dt: number): void {
    this.time += dt;
    this.trauma = Math.max(0, this.trauma - 1.5 * dt);
    const s = this.trauma * this.trauma * 0.03;
    const t = this.time * 42;
    this.shakeYaw = (Math.sin(t * 1.3) + Math.sin(t * 2.9 + 1.7)) * 0.5 * s;
    this.shakePitch = (Math.sin(t * 1.7 + 4.1) + Math.sin(t * 3.3 + 0.3)) * 0.5 * s;
  }

  worldToScreen(wx: number, wy: number, above?: number): Vec2 {
    return this.projector.toScreen(wx, wy, above);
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

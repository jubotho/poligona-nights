/**
 * How the view stays smooth on a slow device (render/QualityGovernor.ts): the game
 * measures how fast it draws and steps down this ladder when it is slow, back up when
 * it has been fast for long. Only the picture changes; the game is the same on every
 * step. `?quality=2` on the page holds a step (for testing).
 */

export interface QualityLevel {
  /** The sharpest the 3D view is drawn (device pixels per CSS pixel); the HUD stays sharp. */
  pixelRatio: number;
  /** Google's city: the screen-space error tiles are refined to (pixels; higher is coarser). */
  errorTarget: number;
  /** How far the street is drawn, as a part of the view's `drawDistance` (the fog comes closer). */
  distance: number;
  /** Metres from the player within which a car with a ready-made model (`CAR_MODELS`) is drawn from it; 0 = every car drawn in code. */
  carModels: number;
}

/** The ladder, sharpest first; a game starts on the first step. */
export const QUALITY: { computer: QualityLevel[]; phone: QualityLevel[] } = {
  computer: [
    { pixelRatio: 2, errorTarget: 6, distance: 1, carModels: 60 },
    { pixelRatio: 1.5, errorTarget: 8, distance: 1, carModels: 50 },
    { pixelRatio: 1.25, errorTarget: 12, distance: 0.9, carModels: 40 },
    { pixelRatio: 1, errorTarget: 16, distance: 0.8, carModels: 30 },
  ],
  phone: [
    { pixelRatio: 1.5, errorTarget: 10, distance: 1, carModels: 30 },
    { pixelRatio: 1.25, errorTarget: 12, distance: 1, carModels: 25 },
    { pixelRatio: 1, errorTarget: 16, distance: 0.85, carModels: 18 },
    { pixelRatio: 0.85, errorTarget: 20, distance: 0.7, carModels: 0 },
  ],
};

/** When to step (frames per second over `window` seconds; the median, so a lone stutter is not counted). */
export const QUALITY_STEPS = {
  /** Slower than this: one step down. */
  slowFps: 45,
  /** At least this fast for `upAfter` seconds: one step up. */
  fastFps: 57,
  /** Seconds of frames judged at a time. */
  window: 1.5,
  /** Seconds after a step before frames are judged again (tiles reload, buffers resize). */
  settle: 1,
  /** Seconds fast before trying a step up; doubled each time that step turns out too slow, up to `upAfterMax`. */
  upAfter: 8,
  upAfterMax: 120,
  /**
   * Two steps down in a row that make frames less than this much faster did not help
   * (e.g. a phone held at 30 fps to save power): they are undone, and no step down is
   * tried for `holdDown` seconds. One step may help too little to tell.
   */
  minGain: 0.08,
  holdDown: 30,
};

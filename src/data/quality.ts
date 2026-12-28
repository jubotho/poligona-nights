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
}

/** The ladder, sharpest first; a device's first game starts on the first step, the next ones on the step it last settled on. */
export const QUALITY: { computer: QualityLevel[]; phone: QualityLevel[] } = {
  computer: [
    { pixelRatio: 2, errorTarget: 6, distance: 1 },
    { pixelRatio: 1.5, errorTarget: 8, distance: 1 },
    { pixelRatio: 1.25, errorTarget: 12, distance: 0.9 },
    { pixelRatio: 1, errorTarget: 16, distance: 0.8 },
  ],
  phone: [
    { pixelRatio: 1.5, errorTarget: 10, distance: 1 },
    { pixelRatio: 1.25, errorTarget: 12, distance: 1 },
    { pixelRatio: 1, errorTarget: 16, distance: 0.85 },
    { pixelRatio: 0.85, errorTarget: 20, distance: 0.7 },
  ],
};

/** When to step (frames per second over `window` seconds; the median, so a lone stutter is not counted). */
export const QUALITY_STEPS = {
  /** Slower than this: one step down. */
  slowFps: 45,
  /** At least this fast for `upAfter` seconds: one step up. */
  fastFps: 57,
  /**
   * The frame rate those two are written for. Where the frame cap holds the page to fewer
   * (45 on a 90 Hz screen), frames are judged in proportion: 45 of 45 is not slow.
   */
  full: 60,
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

/**
 * The frame cap (core/FramePace.ts): frames a second at most, where the screen could show
 * more. A phone with a 120 Hz screen drew 100 frames a second and, hot within a minute, 44;
 * capped it has half the work. `on`: whether a device starts capped; the pause screen's
 * switch says otherwise, and the browser keeps what it said.
 */
export const FRAME_CAP = { fps: 60, on: { computer: false, phone: true } };

/**
 * What is drawn in full only near the camera, metres: further off it cannot be told from
 * a plainer thing that costs less.
 */
export const DETAIL = {
  /**
   * A car's plate with its own number. Further off all plates are one (`plateFar`): half a
   * metre of plate at 30 m is a few pixels wide, and every number in sight was a draw call
   * of its own, 38 of the 280 of a boulevard on a phone.
   */
  plates: 30,
};

/**
 * Models built while someone plays. A car's model takes milliseconds to build, a lorry's
 * many, and several cars come near together: a frame gives building this long (the one that
 * goes over it is the last of that frame) and leaves the rest of them to the next frames.
 */
export const BUILD = { ms: 3 };

/**
 * The cars' bodies drawn together (render/three/BodyBatch.ts): the bodies as they were built
 * lie one after the other in a few long buffers, pages, and a page is one draw call however
 * many of its bodies are in sight. `page`: the corners a page holds, three a triangle (a car's
 * body has 3,000 to 6,000, so a page holds some thirty cars; it takes 7 MB of the page's
 * memory and as much of the graphics card's, whether full or not); a body with more corners
 * than a page is drawn by itself. `most`: the bodies of one page. `idle`: the frames a page
 * stands empty before its memory is given back. `anchor`: the pages stand near the camera
 * and a body's place is told from there, so that it is told as finely 13 km from the map's
 * middle as in it; they are stood anew when the camera is this far from them, metres.
 */
export const BODIES = { page: 131072, most: 256, idle: 600, anchor: 512 };

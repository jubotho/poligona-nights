/**
 * How Google's Photorealistic 3D Tiles are loaded (render/three/GoogleTiles3D.ts).
 */
export const GOOGLE_3D = {
  /**
   * How sharp the city is: the screen-space error, in pixels, tiles are refined down to.
   * Lower is sharper and downloads more; Google's recommended setting is 20.
   */
  errorTarget: 6,
  /** Tiles kept in memory before the least recently seen are dropped. */
  memory: { minTiles: 9000, maxTiles: 12000, minBytes: 0.6e9, maxBytes: 0.9e9 },
  /**
   * Days the player's browser keeps a downloaded tile before fetching it again
   * (owner's decision, 2026-12-14). Only in the browser's cache, never on our server.
   */
  cacheDays: 30,
};

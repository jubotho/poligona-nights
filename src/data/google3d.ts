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
  /**
   * The ground everything of ours stands on (render/three/TerrainMap.ts): the city seen
   * from straight above, `size` metres square round the player, in `texels`² heights,
   * taken every `every` seconds and blended in over `blend` seconds. Tiles round the
   * player are kept loaded as sharp as `detail` pixels across `size` would need.
   */
  terrain: {
    size: 640,
    texels: 320,
    detail: 640,
    every: 0.5,
    blend: 0.4,
    /** Bumps narrower than 2 × bump + 1 texels are planed off (parked cars, lamp posts). */
    bump: 4,
    /** Metres round building footprints and tree crowns that are never taken for ground. */
    wallMargin: 1.5,
    crownMargin: 1,
  },
};

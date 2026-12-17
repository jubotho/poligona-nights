import type { AreaKind } from '../world/OsmParser';

/**
 * How the baked map is cut into cells (`npm run bake-map`, `world/MapData.ts`) and how
 * much of it a browser holds round its player (`world/MapStream.ts`). The game server
 * holds every cell; the area itself is `mapArea.json`.
 */
export const MAP_CELLS = {
  /** A cell's edge in metres. Smaller: less to load at a step, more files and more streets shared between them. */
  size: 400,
  /**
   * A browser holds every cell within `hold` metres of its player and lets one go past
   * `release` (the gap keeps a player on a border from loading and dropping the same
   * cells). `hold` must stay well past what the server tells a browser about
   * (`NET.reach`) and what the 3D view measures the ground under (`GOOGLE_3D.terrain`).
   */
  hold: 800,
  release: 1300,
  /**
   * The 3D view measures the ground against the buildings and crowns of the map, so it
   * waits while a cell within this many metres of the player is still to come (after
   * being carried across the map: the hospital). Past the far corner of the measured
   * square, which stands up to half a `step` off the player (`GOOGLE_3D.terrain`: 320 +
   * 64 m either way, 543 m to the corner), and within a phone's `hold`.
   */
  ground: 560,
  /**
   * A land area that reaches into more than `wideArea` cells (a forest, a quarter's land
   * use) is cut at the bake into a piece a cell, instead of lying whole in every one of
   * them; the pieces overlap by `seam` metres so that no line shows between them on the maps.
   */
  wideArea: 6,
  seam: 1,
  /** A phone holds less. */
  phone: { hold: 600, release: 1000 },
  /** Cells asked of the server at once, and cells put into the world in one frame (each costs a few ms). */
  parallel: 6,
  perFrame: 2,
  /**
   * The whole map seen from far off (`overview.json`), which a browser's maps draw where
   * it holds no cells: streets of `roadRank` and up (6: tertiary), areas of `areaKinds`
   * of `areaM2` and more, their lines thinned to within `roadTol` / `areaTol` metres.
   */
  overview: { roadRank: 6, areaM2: 12000, areaKinds: ['park', 'grass', 'scrub', 'water', 'pitch'] as AreaKind[], roadTol: 0.6, areaTol: 3 },
};

/**
 * The Tab map's zoom, in screen px per world px: `in` on a street; out to `out` on any
 * map, and on one wider than the screen at that on out until the whole of it is across
 * the screen, never past `far`.
 */
export const MAP_ZOOM = { in: 0.42, out: 0.03, far: 0.004 };

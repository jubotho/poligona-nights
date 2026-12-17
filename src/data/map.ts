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
  /** A phone holds less. */
  phone: { hold: 600, release: 1000 },
  /** Cells asked of the server at once, and cells put into the world in one frame (each costs a few ms). */
  parallel: 6,
  perFrame: 2,
};

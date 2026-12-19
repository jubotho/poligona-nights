/**
 * The diagnostics panel: what the page measures of itself, for telling from a phone too why
 * the game is slow (the frames, the main thread, the GPU, the memory, the requests and the
 * line to the server). Off until the player switches it on (pause → ДАННИ, F3 on a
 * computer); the switch is kept in the browser. View only: nothing of the game reads it.
 * Measured by `render/Diagnostics.ts`, drawn by `render/hud/DiagPanel.ts`, its words in
 * `TEXT.diag`.
 */
export const DIAG = {
  /** Seconds between two readings of the panel. */
  every: 1,
  /**
   * The requests counted apart, by the start of their address (our own server's; anything
   * else is `other`), in the order the panel lists them.
   */
  kinds: [
    ['tiles', '/v1/3dtiles/'],
    ['map', '/api/map/'],
    ['places', '/api/places/'],
    ['photos', '/photos/'],
    ['imagery', '/imagery/'],
    ['people', '/people/'],
    ['sounds', '/sounds/'],
  ] as const,
  /** How many kinds of request a line of the panel names at most (the busiest). */
  kindsShown: 3,
  /** GPU timings waiting for their answer at most; past them a frame is not timed. */
  gpuQueries: 6,
} as const;

export type RequestKind = (typeof DIAG.kinds)[number][0] | 'other';

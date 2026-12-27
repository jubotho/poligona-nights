/**
 * What the page measures of itself (the frames, the main thread, the GPU, the memory, the
 * requests, the tiles, the line to the server), for telling why the game is slow, on a phone
 * too. Measured all the time by `render/Diagnostics.ts`, view only: nothing of the game reads it.
 *
 * - The panel shows the few that matter most, a reading a second: off until the player
 *   switches it on (pause → ДАННИ, F3 on a computer), the switch kept in the browser; drawn by
 *   `render/hud/DiagPanel.ts`, its words in `TEXT.diag`.
 * - Every `report.every` seconds every browser sends all of it, with its device and its
 *   player, to our server (`render/DiagReport.ts`), which adds who asked (the address, the
 *   browser, the country and city the CDN tells) and writes it to CloudWatch Logs as one
 *   JSON line (`server/diagLog.ts`, `server/cloudLog.ts`; the group: `diag` in
 *   server/deploy/sites.json, kept `diagDays` days, made by `npm run diag-logs`).
 */
export const DIAG = {
  /** Seconds between two readings of the panel. */
  every: 1,
  /**
   * The requests counted apart, by the start of their address (our own server's; anything
   * else is `other`).
   */
  kinds: [
    ['tiles', '/v1/3dtiles/'],
    ['map', '/api/map/'],
    ['places', '/api/places/'],
    ['photos', '/photos/'],
    ['imagery', '/imagery/'],
    ['people', '/people/'],
    ['sounds', '/sounds/'],
    ['radio', '/radio/'],
    ['voices', '/voices/'],
  ] as const,
  /** GPU timings waiting for their answer at most; past them a frame is not timed. */
  gpuQueries: 6,
  /** What every browser tells our server of itself. */
  report: {
    /** Seconds between two lines of a browser (a line is a reading over those seconds). */
    every: 5,
    /** Where it posts them (our own server: `server/diagLog.ts`). */
    to: '/api/diag',
    /** The longest line a browser sends, and the server takes (bytes). */
    maxBytes: 8192,
  },
  /** What the server takes of everyone together, and how it writes them. */
  log: {
    /**
     * Lines a minute at most from all browsers together (75 players at a line each 5 s), and
     * from one address (a home's or a school's devices, a phone network sharing one).
     */
    perMinute: 900,
    perAddress: 120,
    /** The longest line kept, with what the server adds (bytes, UTF-8): a line is about 2 KB. */
    maxLine: 4096,
    /** Bytes written to CloudWatch a day at most (UTC): the bill can never run away (about $20 a month at the most). */
    perDay: 1_000_000_000,
    /** Seconds between two writes to CloudWatch, and the lines kept while it does not answer (past them the newest are dropped). */
    flushEvery: 5,
    keep: 10000,
  },
} as const;

export type RequestKind = (typeof DIAG.kinds)[number][0] | 'other';

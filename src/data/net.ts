/**
 * The other players in the shared world, in grey: an arrow round the screen's centre to
 * each, with their name and how far (none nearer than `near` m: their name is over them
 * there), and a dot on the minimap (held at its rim) and on the Tab map (named). At most
 * `max`, nearest first.
 */
export const PLAYER_MARKS = { max: 20, near: 14, color: '#a9adb6' };

/** How the shared world travels between the game server and the players' browsers (`src/net/`). */
export const NET = {
  /** Snapshots of the world each second, to each player (the server steps at 60 Hz). */
  snapshotHz: 30,
  /**
   * Others (players, cars, people) are drawn this many seconds in the past, so there are
   * always two snapshots to move them smoothly between.
   */
  interpDelay: 0.1,
  /**
   * How a browser tells the server's time (`Mirror`): from when each snapshot came, each
   * moving its guess by `follow` of the difference (an average over about a second: one
   * snapshot that comes late, or a bunch of them after a stall, moves it by almost
   * nothing, so nothing drawn in the past jumps back in time). Snapshots that come
   * within `bunch` seconds of each other were held up together: only the last, the
   * least late, counts. A difference past `jump` seconds is taken at once: a page that
   * slept, a new line.
   */
  clock: { follow: 0.03, bunch: 0.004, jump: 0.5 },
  /** What a player is told about around them, in metres: other players are always told. */
  reach: { vehicles: 300, people: 130, pickups: 300 },
  /** Most players in the shared world at once. */
  maxPlayers: 16,
  /** Longest name, in letters. */
  nameMax: 18,
  /** A player the server has not heard from this long (seconds) is let go. */
  idleTimeout: 20,
  /**
   * Cars this near a player's browser (metres) are moved on ahead of the server there, in
   * the present, so knocks happen at once (`net/Prediction.ts`); they go back to being drawn
   * in the past past `release`. At most `max` of them, the soonest to touch first (the gap
   * left after `horizon` seconds of closing in: a car coming at you outranks a parked one
   * beside you; one already moved on here counts `stay` metres nearer, so cars near the
   * cut do not flap in and out); a phone moves fewer (`phoneMax`). The same gap decides
   * who is near: a car closing fast is taken from further out, with time to glide in. A
   * line so slow that more than `replayMax` steps wait for the server's word takes it as
   * it is.
   */
  predict: { radius: 80, release: 110, max: 32, phoneMax: 16, horizon: 1, stay: 10, replayMax: 90 },
  /** A correction past this (metres) is a jump to where the server says, not a glide. */
  snapMetres: 6,
  /**
   * A car passing between the past it is drawn in far off and the present it is moved on
   * in near the player changes its time, not its place: at speed that is many metres, and
   * it glides them all (up to this, metres) and never jumps.
   */
  handoffSnap: 40,
  /** How fast a correction glides away in the view (per second). */
  correctRate: 10,
  /** Seconds before contact over which to close a visible gap left by gliding cars. */
  contactLead: 0.25,
  /** Speed limit for ordinary glides (m/s). Cars about to touch can catch up faster. */
  glideSpeed: 12,
  /** Steps of commands the server keeps waiting for a player (more are dropped: a lagging line). */
  commandQueue: 8,
  /**
   * How many of them should wait: one, to ride out an uneven line. A stall leaves more
   * behind for good (one comes and one is played each step), and every one waiting is
   * input felt later; so when more than this have waited through `commandDrain` steps in
   * a row, the server lets one go by (one whose keys are the next one's too).
   */
  commandTarget: 1,
  commandDrain: 12,
};

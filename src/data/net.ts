/** How the shared world travels between the game server and the players' browsers (`src/net/`). */
export const NET = {
  /** Snapshots of the world each second, to each player (the server steps at 60 Hz). */
  snapshotHz: 30,
  /**
   * Others (players, cars, people) are drawn this many seconds in the past, so there are
   * always two snapshots to move them smoothly between.
   */
  interpDelay: 0.1,
  /** What a player is told about around them, in metres: other players are always told. */
  reach: { vehicles: 300, people: 130, pickups: 300 },
  /** Most players in the shared world at once. */
  maxPlayers: 16,
  /** Longest name, in letters. */
  nameMax: 18,
  /** A player the server has not heard from this long (seconds) is let go. */
  idleTimeout: 20,
  /** Own body: an error past this (metres) is a jump to where the server says, not a glide. */
  snapMetres: 6,
  /** How fast the own body glides to where the server says (per second). */
  correctRate: 10,
  /** Steps of commands the server keeps waiting for a player (more are dropped: a lagging line). */
  commandQueue: 8,
};

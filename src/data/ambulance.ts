/**
 * THE AMBULANCE — how often one hurries past a player to a real hospital of the map, and the
 * reward for driving ahead of it and clearing its way. Read by `systems/Ambulances.ts`; the
 * traffic makes way for it as for any siren (`WORLD_CONFIG.ambient.siren`). Metres, seconds.
 */
export const AMBULANCE = {
  vehicle: 'ambulance',
  /** One passes a player's streets this often, and at most so many are out in the whole world. */
  every: [110, 200] as [number, number],
  atOnce: 6,
  /** How far from the player it sets off, and how hard it drives (1: as fast as its way allows). */
  from: [80, 150] as [number, number],
  pace: 0.85,
  /** The places it goes to, and how far from the player they may be (its way through the one-way streets is some three times as long). */
  to: { kinds: ['hospital', 'clinic'], near: 250, far: 1400 },
  /**
   * Clearing its way: a player who drives faster than `speed` (m/s) ahead of it, at most `within`
   * metres, is told of it; over `metres` of its way like that they are paid.
   */
  escort: { within: 65, speed: 4, metres: 300, reward: 80 },
  /** It stands at the door so long, then drives off with the traffic. */
  stands: 8,
  /** Out of sight and this far from everyone, or this long on its way: it is taken off the streets. */
  gone: 260,
  giveUp: 420,
};

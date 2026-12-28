/**
 * Bridges cars drive on. A bridge's deck is a level of its own (`Road.level`): what is on
 * it never meets what is on the street under it. A deck is come onto and left only at its
 * ends (`world/Decks.ts`), and its sides hold what is on it.
 */
export const DECKS = {
  /** The highest level a road may have (OSM's `layer`, capped): two bits on the line. */
  top: 3,
  /** Metres past the road's edge a car on a deck may go before the parapet stops it. */
  kerb: 1,
  /**
   * Metres past the road's edge that are still the deck (its pavements): people walk here,
   * the ends are this wide, and the view measures the deck's height out to here.
   */
  out: 3,
  /**
   * Metres of a deck from each of its ends that nothing passes under: there it is too low,
   * or it stands on its abutment. Less on a short deck (`abutmentShare` of its length) and
   * where a street runs under it sooner.
   */
  abutment: 20,
  abutmentShare: 1 / 3,
  /** Metres between a street running under a deck and where the deck is shut again. */
  abutmentGap: 2,
  /** Metres a deck stands over the ground, for the walls of what is mapped under it: lower ones are passed over. */
  clear: 5,
};

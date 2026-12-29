/**
 * THE PLAYER'S HOME — a flat of their own behind one door of the district (its room: the
 * entry of `INTERIORS` with `own`, data/interiors.ts), and the safe in it: money put there
 * is out of the pocket, so no arrest's fine and no hospital's bill reaches it. Kept in the
 * save (`home`), run by game/Home.ts.
 */
export const HOME = {
  safe: {
    /** What one press puts in, besides everything in the pocket ($). */
    put: [1000],
    /** What one press takes out, besides everything in the safe ($). */
    take: [1000, 5000],
    /** The colour of its card. */
    color: '#ffc233',
  },
};

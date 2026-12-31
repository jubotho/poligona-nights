/**
 * Titles a player is given by name, apart from those earned with all of a tab's
 * achievements (the goal `allOf` in `src/data/achievements.ts`). Each is the owner's word: who is given
 * it, by the name they play under. `game/Titles.ts` reads them. An id is kept in saves:
 * never rename one.
 */
export interface GivenTitle {
  id: string;
  name: string;
  /** The names of the players who have it, however written in capitals. */
  to: readonly string[];
}

export const GIVEN_TITLES: readonly GivenTitle[] = [
  { id: 'given.playtester', name: 'Playtester', to: ['mrmrpoggy'] },
];

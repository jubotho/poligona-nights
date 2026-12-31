import { ACHIEVEMENTS } from '../data/achievements';
import { GIVEN_TITLES } from '../data/titles';
import type { GivenTitle } from '../data/titles';
import { nameKey } from '../net/names';
import type { AchievementBook } from './AchievementBook';
import type { Slot } from './Slot';

/**
 * The titles a player may go by (`s.title`): the ones given to them by name
 * (`GIVEN_TITLES`), and the names of the achievements for a whole tab, or for all there is
 * (the goal `allOf`), once earned. No other achievement is a title (the owner's rule).
 */

const GIVEN = new Map(GIVEN_TITLES.map((t) => [t.id, { ...t, keys: new Set(t.to.map(nameKey)) }]));

/** The achievements that are titles, all there is first. */
const WHOLE = ACHIEVEMENTS.filter((a) => 'allOf' in a.goal).map((a) => a.id);

function givenTo(id: string, name: string): boolean {
  return !!name && !!GIVEN.get(id)?.keys.has(nameKey(name));
}

/** The titles given to the player of this name. */
export function givenTitles(name: string): GivenTitle[] {
  return GIVEN_TITLES.filter((t) => givenTo(t.id, name));
}

/** A title's words; '' for none, or one that is no more. */
export function titleName(book: AchievementBook, id: string): string {
  return GIVEN.get(id)?.name ?? (WHOLE.includes(id) ? (book.get(id)?.name ?? '') : '');
}

/** Whether the player of this name, with these achievements earned, may go by it. */
export function mayGoBy(name: string, earned: { includes(id: string): boolean } | undefined, id: string): boolean {
  return givenTo(id, name) || (WHOLE.includes(id) && !!earned?.includes(id));
}

/** The list of titles, for the page: the player's own first (the given, then the earned), then those still to be earned. */
export function titlesOf(s: Slot): { own: string[]; toEarn: string[] } {
  const earned = WHOLE.filter((id) => s.achievements.has(id));
  return { own: [...givenTitles(s.name).map((t) => t.id), ...earned], toEarn: WHOLE.filter((id) => !earned.includes(id)) };
}

import { GIVEN_TITLES } from '../data/titles';
import type { GivenTitle } from '../data/titles';
import { nameKey } from '../net/names';
import type { AchievementBook } from './AchievementBook';
import type { Slot } from './Slot';

/**
 * The titles a player may go by (`s.title`): the ones given to them by name
 * (`GIVEN_TITLES`) and the name of every achievement they earned.
 */

const GIVEN = new Map(GIVEN_TITLES.map((t) => [t.id, { ...t, keys: new Set(t.to.map(nameKey)) }]));

function givenTo(id: string, name: string): boolean {
  return !!name && !!GIVEN.get(id)?.keys.has(nameKey(name));
}

/** The titles given to the player of this name. */
export function givenTitles(name: string): GivenTitle[] {
  return GIVEN_TITLES.filter((t) => givenTo(t.id, name));
}

/** A title's words; '' for none, or one that is no more. */
export function titleName(book: AchievementBook, id: string): string {
  return id ? (GIVEN.get(id)?.name ?? book.get(id)?.name ?? '') : '';
}

/** Whether the player of this name, with these achievements earned, may go by it. */
export function mayGoBy(name: string, earned: { includes(id: string): boolean } | undefined, id: string): boolean {
  return givenTo(id, name) || !!earned?.includes(id);
}

/** Every title the player has: the given ones, those for a whole tab, then the newest earned first. */
export function titlesOf(s: Slot): string[] {
  const book = s.g.achievements;
  const earned = (s.stats.seen.achievement ?? []).filter((id) => book.get(id)).reverse();
  const whole = (id: string): boolean => 'allOf' in book.get(id)!.goal;
  return [...givenTitles(s.name).map((t) => t.id), ...earned.filter(whole), ...earned.filter((id) => !whole(id))];
}

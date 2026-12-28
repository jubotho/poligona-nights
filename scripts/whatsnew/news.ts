import type { DailyIssue } from '../../src/data/daily';
import type { Version } from './log';

/**
 * What the game's Discord and Viber are told: what is new (which versions were not told there
 * yet) and, apart from it, the day's missions of the paper; the messages that tell them. Pure; `main.ts` keeps what was told and sends.
 */

/** A place the news go to: the longest message it takes, and how it writes bold and plain words and an address. */
export interface Style {
  longest: number;
  /** The longest text that may stand under a picture. */
  caption: number;
  bold: (s: string) => string;
  plain: (s: string) => string;
  link: (url: string) => string;
}

export const STYLES = {
  discord: {
    longest: 2000,
    caption: 2000,
    bold: (s) => `**${s}**`,
    // the words as they are: no character of them is markup
    plain: (s) => s.replace(/[\\*_~`|<>[\]]/g, '\\$&'),
    // <…> keeps Discord from drawing a card of the page under every post
    link: (url) => `<${url}>`,
  },
  viber: {
    longest: 7000,
    caption: 768,
    bold: (s) => `*${s}*`,
    // Viber has no way to write its markup as words: those characters are left out
    plain: (s) => s.replace(/[*_~`]/g, ''),
    link: (url) => url,
  },
} satisfies Record<string, Style>;

/** With nothing kept of what was told (the first run), only what is newer than this is news. */
const FIRST_HOURS = 24;

/** A version's name as it is kept: git may write the same commit's short hash longer later on. */
export const keyOf = (v: Pick<Version, 'id'>): string => v.id.slice(0, 7);

/** The versions not told yet, as they came (newest first); `told` is null when nothing was ever told. */
export function untold(versions: Version[], told: readonly string[] | null, now: number): Version[] {
  if (!told) return versions.filter((v) => Date.parse(v.at) > now - FIRST_HOURS * 3_600_000);
  const known = new Set(told);
  return versions.filter((v) => !known.has(keyOf(v)));
}

const dayOf = (at: number): string => new Intl.DateTimeFormat('bg-BG', { day: 'numeric', month: 'long', timeZone: 'Europe/Sofia' }).format(at);

/** `parts` as messages no longer than the place takes, cut only between two of them. */
function packed(parts: string[], style: Style): string[] {
  const out: string[] = [];
  let cur = '';
  for (const part of parts) {
    if (cur && cur.length + 2 + part.length > style.longest) {
      out.push(cur);
      cur = part;
    } else cur += (cur && '\n\n') + part;
  }
  return cur ? [...out, cur] : out;
}

/**
 * WHAT'S NEW: the messages that tell `versions` in `style`: a heading with the day; each new
 * thing in bold with the whole of it under it, or in a line where no more was said; `restart`,
 * the minutes left until the server starts again with it, where it is about to; where to play.
 * None for no news.
 */
export function newsMessages(versions: Version[], now: number, game: string, style: Style, restart = 0): string[] {
  const things = new Map<string, string>();
  for (const v of versions) for (const [i, s] of v.items.entries()) things.set(s, things.get(s) || v.more?.[i] || '');
  if (!things.size) return [];
  const { bold, plain, link } = style;
  return packed(
    [
      bold(`Ново в играта · ${dayOf(now)}`),
      ...[...things].map(([s, more]) => (more ? `${bold(plain(s))}\n${plain(more)}` : `• ${plain(s)}`)),
      ...(restart ? [`Очаквайте рестарт на сървъра след около ${restart} минути. След него новото е в играта.`] : []),
      `Играй: ${link(game)}`,
    ],
    style,
  );
}

/** THE DAY'S MISSIONS, a post of their own, never among what is new: the paper's five, what each asks and what it was made up from, and what the city does together. */
export function paperMessages(issue: DailyIssue, game: string, style: Style): string[] {
  const { bold, plain, link } = style;
  return packed(
    [
      `${bold(`Мисиите на деня · ${dayOf(Date.parse(`${issue.date}T12:00:00Z`))}`)}\nНовият брой на вестника излезе.`,
      ...issue.missions.map((m) => `${bold(plain(m.quest.title))}\n${plain(m.quest.tagline)}\nПо новината: ${plain(m.headline)}`),
      ...(issue.city ? [`Целият град заедно: ${bold(plain(issue.city.title))}\n${plain(issue.city.text)}`] : []),
      `Играй ги от пауза → ВЕСТНИК: ${link(game)}`,
    ],
    style,
  );
}

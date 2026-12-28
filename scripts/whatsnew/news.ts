import type { Version } from './log';

/**
 * The day's news for the game's Discord and Viber: which versions were not told there yet, and the
 * messages that tell them. Pure; `main.ts` keeps what was told and sends.
 */

/** A place the news go to: the longest message it takes, and how it writes bold and plain words and an address. */
export interface Style {
  longest: number;
  bold: (s: string) => string;
  plain: (s: string) => string;
  link: (url: string) => string;
}

export const STYLES = {
  discord: {
    longest: 2000,
    bold: (s) => `**${s}**`,
    // the words as they are: no character of them is markup
    plain: (s) => s.replace(/[\\*_~`|<>[\]]/g, '\\$&'),
    // <…> keeps Discord from drawing a card of the page under every day's news
    link: (url) => `<${url}>`,
  },
  viber: {
    longest: 7000,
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

/**
 * The messages that tell `versions` in `style`, each no longer than the place takes: a heading
 * with the day; each new thing in bold with the whole of it under it, or in a line where no more
 * was said; where to play. None for no news. Cut only between two things.
 */
export function newsMessages(versions: Version[], now: number, game: string, style: Style): string[] {
  const things = new Map<string, string>();
  for (const v of versions) for (const [i, s] of v.items.entries()) things.set(s, things.get(s) || v.more?.[i] || '');
  if (!things.size) return [];
  const { bold, plain, link } = style;
  const day = new Intl.DateTimeFormat('bg-BG', { day: 'numeric', month: 'long', timeZone: 'Europe/Sofia' }).format(now);
  const told = [...things].map(([s, more]) => (more ? `${bold(plain(s))}\n${plain(more)}` : `• ${plain(s)}`));
  const out: string[] = [];
  let cur = bold(`Ново в играта · ${day}`);
  for (const part of [...told, `Играй: ${link(game)}`]) {
    if (cur.length + 2 + part.length > style.longest) {
      out.push(cur);
      cur = part;
    } else cur += `\n\n${part}`;
  }
  return [...out, cur];
}

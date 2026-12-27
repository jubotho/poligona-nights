import type { Version } from './log';

/**
 * The day's news for the game's Discord: which versions were not told there yet, and the
 * messages that tell them. Pure; `main.ts` keeps what was told and sends.
 */

/** The longest message Discord takes. */
const LONGEST = 2000;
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

/** The messages that tell `versions`, each no longer than Discord takes: a heading with the day, a line each, where to play. None for no news. */
export function newsMessages(versions: Version[], now: number, game: string): string[] {
  const lines = [...new Set(versions.flatMap((v) => v.items))].map((s) => `• ${plain(s)}`);
  if (!lines.length) return [];
  const day = new Intl.DateTimeFormat('bg-BG', { day: 'numeric', month: 'long', timeZone: 'Europe/Sofia' }).format(now);
  // <…> keeps Discord from drawing a card of the page under every day's news
  const foot = `\nИграй: <${game}>`;
  const out: string[] = [];
  let cur = `**Ново в играта · ${day}**`;
  for (const line of [...lines, foot]) {
    if (cur.length + 1 + line.length > LONGEST) {
      out.push(cur);
      cur = line.trimStart();
    } else cur += `\n${line}`;
  }
  return [...out, cur];
}

/** The words as they are: no character of them is Discord's markup. */
const plain = (s: string): string => s.replace(/[\\*_~`|<>[\]]/g, '\\$&');

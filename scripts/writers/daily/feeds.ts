/**
 * What happened in the city: the headlines of a few newspapers' own feeds, kept by day. A feed
 * holds only its last hours, so the nightly program looks at them every hour and keeps what
 * is new; the writer gets one day's list. Each feed is asked once an hour, by one request.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface News {
  title: string;
  /** The feed's own summary, cut short: for the writer to understand it, never shown. */
  about: string;
  url: string;
  /** The newspaper as the page names it. */
  source: string;
  /** Sofia's day it was published on, `YYYY-MM-DD`. */
  day: string;
}

/**
 * The newspapers whose feeds answer our server. stolica.bg and 24chasa.bg do not: they put a
 * check against programs before a machine in a data centre, which is theirs to lift, never ours
 * to get round.
 */
export const FEEDS = [
  { source: 'dnevnik.bg', url: 'https://www.dnevnik.bg/rss/' },
  { source: 'nova.bg', url: 'https://nova.bg/rss/latest' },
  { source: 'dariknews.bg', url: 'https://dariknews.bg/rss.php' },
  { source: 'actualno.com', url: 'https://www.actualno.com/rss' },
];
const WAIT = 20_000;
/** The longest answer read, title, summary and address (characters), and the most items of a feed and of a day. */
const MOST = { feed: 3_000_000, title: 200, about: 260, url: 500, items: 150, day: 500 };

/** A moment's day in Sofia, `YYYY-MM-DD`, and its hour. */
export const sofiaDay = (t: Date): string => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Sofia' }).format(t);
export const sofiaHour = (t: Date): number => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Sofia', hour: '2-digit', hourCycle: 'h23' }).format(t));
/** The day `n` days from `day`. */
export const dayFrom = (day: string, n: number): string => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', bdquo: '„', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…' };
const code = (n: number): string => (n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '');
const decode = (s: string): string =>
  s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, d?: string, x?: string, name?: string) => (d ? code(Number(d)) : x ? code(parseInt(x, 16)) : (NAMED[name!] ?? all)));
/** A field's text: its CDATA opened, its tags and entities gone, on one line. */
const plain = (s: string): string => decode(decode(s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const field = (item: string, name: string): string => plain(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(item)?.[1] ?? '');

/** The news in a feed's text; what has no title, link of http(s) or date is left out. */
export function parseFeed(xml: string, source: string): News[] {
  // cut by hand: a pattern would look through the rest of the feed again for every item left open
  const items: string[] = [];
  for (let at = 0; items.length < MOST.items; ) {
    const from = xml.indexOf('<item', at),
      to = from < 0 ? -1 : xml.indexOf('</item>', from);
    if (to < 0) break;
    items.push(xml.slice(from, to));
    at = to + 7;
  }
  return items.flatMap((item) => {
    const title = field(item, 'title').slice(0, MOST.title),
      url = field(item, 'link'),
      at = Date.parse(field(item, 'pubDate'));
    if (!title || url.length > MOST.url || !/^https?:\/\/\S+$/.test(url) || Number.isNaN(at)) return [];
    return [{ title, about: field(item, 'description').slice(0, MOST.about), url, source, day: sofiaDay(new Date(at)) }];
  });
}

const fileOf = (dir: string, day: string): string => join(dir, `${day}.json`);
export const newsOf = (dir: string, day: string): News[] => (existsSync(fileOf(dir, day)) ? (JSON.parse(readFileSync(fileOf(dir, day), 'utf8')) as News[]) : []);

/** Asks every feed once and keeps what is new, by day, in `dir`. A feed that does not answer is left for the next hour. */
export async function collect(dir: string, log: (line: string) => void): Promise<void> {
  mkdirSync(dir, { recursive: true });
  const found: News[] = [];
  for (const f of FEEDS) {
    try {
      const r = await fetch(f.url, { signal: AbortSignal.timeout(WAIT), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; feed reader)' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      found.push(...parseFeed((await r.text()).slice(0, MOST.feed), f.source));
    } catch (e) {
      log(`feed ${f.source}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  for (const day of new Set(found.map((n) => n.day))) {
    const had = newsOf(dir, day);
    const urls = new Set(had.map((n) => n.url));
    const fresh = found.filter((n) => n.day === day && !urls.has(n.url) && !!urls.add(n.url)).slice(0, Math.max(0, MOST.day - had.length));
    if (!fresh.length) continue;
    writeFileSync(`${fileOf(dir, day)}.new`, JSON.stringify([...had, ...fresh], null, 1));
    renameSync(`${fileOf(dir, day)}.new`, fileOf(dir, day));
    log(`news of ${day}: ${fresh.length} new, ${had.length + fresh.length} in all`);
  }
}

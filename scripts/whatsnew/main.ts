/**
 * THE DAY'S NEWS IN DISCORD AND VIBER — run once a day on the game server by its timer
 * (`day_news` in server/deploy/deploy.sh): what the versions since the last time brought (their
 * `Ново:` and `Подробно:` lines, put into this program when it is built, so exactly what is live)
 * goes into the game's channel in each place. A day with nothing new says nothing. What could not
 * be sent to a place is told there the next day; one place failing does not stop the other.
 *
 *   node dist-server/news/main.js [--dry]     (--dry: only print it)
 *
 * Environment: DISCORD_NEWS_WEBHOOK, VIBER_NEWS_TOKEN (secrets: who has one can write in the
 * channel; a place without its own is passed over, and that is an error), NEWS_DIR (what was
 * told), GAME_URL.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import VERSIONS from 'virtual:whats-new';
import { STYLES, keyOf, newsMessages, untold } from './news';
import { toDiscord, toViber } from './places';

const { env, argv } = process;
const GAME = env.GAME_URL || 'https://poligona.net';

/** Each place: how it is written there, where what was told there is kept, its secret, how it is sent. */
const PLACES = [
  { name: 'Discord', style: STYLES.discord, kept: 'told.json', secret: 'DISCORD_NEWS_WEBHOOK', send: toDiscord },
  { name: 'Viber', style: STYLES.viber, kept: 'told-viber.json', secret: 'VIBER_NEWS_TOKEN', send: (token: string, messages: string[]) => toViber(token, `${GAME}/api/viber`, messages) },
];

async function tell(place: (typeof PLACES)[number], now: number): Promise<void> {
  const dir = env.NEWS_DIR || 'scripts/.cache/news';
  const file = join(dir, place.kept);
  const told = readTold(file);
  const news = untold(VERSIONS, told, now);
  const messages = newsMessages(news, now, GAME, place.style);
  if (argv.includes('--dry')) return console.log(`==== ${place.name}\n${messages.join('\n\n----\n\n') || 'nothing new'}\n`);
  if (messages.length) {
    const secret = env[place.secret];
    if (!secret) throw new Error(`${place.secret} is not set`);
    await place.send(secret, messages);
  }
  // everything this build knows of is told now, or was old when the first news went out
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${file}.new`, JSON.stringify([...new Set([...(told ?? []), ...VERSIONS.map(keyOf)])]));
  renameSync(`${file}.new`, file);
  console.log(`${place.name}: ${messages.length ? `told ${news.length} versions in ${messages.length} message(s)` : 'nothing new'}`);
}

/** The versions told so far; null when none ever were. A file that cannot be read is an error: better silent than all of it again. */
function readTold(file: string): string[] | null {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as string[];
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}

const now = Date.now();
for (const place of PLACES) {
  await tell(place, now).catch((err: unknown) => {
    console.error(`${place.name}: ${err instanceof Error ? err.message : 'failed'}`);
    process.exitCode = 1;
  });
}

/**
 * THE NEWS IN DISCORD AND VIBER, two kinds, each a post of its own:
 *
 * - WHAT'S NEW: every version merged into main, at once. The deploy (server/deploy/deploy.sh) runs
 *   this program of the build it has just made with `--restart <minutes>`, waits so long and only
 *   then switches to it. What it tells are the versions' `Ново:` and `Подробно:` lines, put in here
 *   when it is built, so exactly what is about to be live.
 * - THE DAY'S MISSIONS: the paper's new issue, once a day, from `PAPER_FROM` o'clock in Sofia.
 *
 * What's new goes out with a picture of its own (`picture.ts`), drawn once for all places and kept
 * in `NEWS_DIR/pictures`, where our server shows it (server/newsPictures.ts). The scene is the
 * version's `Картинка:` line, or thought up from the news. Without a picture (nobody drew it) the
 * news still go out. The day's five missions have one picture together, never one each.
 *
 * Its timer runs it every hour for the missions, and for what a place did not take when it was
 * told. One place failing does not stop the other.
 *
 *   node dist-server/news/main.js [--restart <minutes>] [--dry]     (--dry: only print it)
 *   node dist-server/news/main.js --picture "<scene>"               (only draw it, into NEWS_DIR/pictures/trial.jpeg)
 *
 * With `--restart` only what's new is told, and it ends with 10 when there was nothing to tell.
 *
 * Environment: DISCORD_NEWS_WEBHOOK, VIBER_NEWS_TOKEN (secrets: who has one can write in the
 * channel; a place without its own is passed over, and that is an error), NEWS_DIR (what was
 * told), GEMINI_API_KEY (a secret: who draws), DAILY_DIR (the paper's issues), PAPER_FROM, GAME_URL.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import VERSIONS from 'virtual:whats-new';
import type { DailyIssue } from '../../src/data/daily';
import { sofiaDay, sofiaHour } from '../writers/daily/feeds';
import { STYLES, keyOf, newsMessages, paperMessages, untold } from './news';
import { draw, imagine } from './picture';
import { toDiscord, toViber } from './places';
import type { Picture } from './places';

const { env, argv } = process;
const GAME = env.GAME_URL || 'https://poligona.net';
const DIR = env.NEWS_DIR || 'scripts/.cache/news';
const DRY = argv.includes('--dry');
const NOTHING_NEW = 10;

/** Each place: how it is written there, where what was told there is kept, its secret, how it is sent. */
const PLACES = [
  { name: 'Discord', style: STYLES.discord, versions: 'told.json', paper: 'paper.json', secret: 'DISCORD_NEWS_WEBHOOK', send: toDiscord },
  { name: 'Viber', style: STYLES.viber, versions: 'told-viber.json', paper: 'paper-viber.json', secret: 'VIBER_NEWS_TOKEN', send: (token: string, messages: string[], picture?: Picture) => toViber(token, `${GAME}/api/viber`, messages, picture, STYLES.viber.caption) },
];
type Place = (typeof PLACES)[number];

/** So many of the last scenes are not to be drawn again. */
const REMEMBERED = 15;

/** The picture `name` of `news`, drawn the first time it is asked for; undefined when nobody drew it. */
async function pictureOf(name: string, news: string, scene?: string): Promise<Picture | undefined> {
  const file = join(DIR, 'pictures', `${name}.jpeg`);
  try {
    if (!existsSync(file)) {
      const key = env.GEMINI_API_KEY;
      if (!key) throw new Error('GEMINI_API_KEY is not set');
      const last = read<string[]>('scenes.json') ?? [];
      const drawn = scene || (await imagine(key, news, last));
      const picture = await draw(key, drawn, console.log);
      mkdirSync(join(DIR, 'pictures'), { recursive: true });
      writeFileSync(`${file}.new`, picture);
      renameSync(`${file}.new`, file);
      keep('scenes.json', [...last, drawn].slice(-REMEMBERED));
      console.log(`picture ${name}: ${drawn}`);
    }
    return { file: readFileSync(file), url: `${GAME}/api/news/${name}.jpeg` };
  } catch (err) {
    console.error(`picture ${name}: ${err instanceof Error ? err.message : 'failed'}`);
    return undefined;
  }
}

async function send(place: Place, what: string, messages: string[], picture: () => Promise<Picture | undefined>): Promise<void> {
  if (DRY) return console.log(`==== ${place.name}, ${what}\n${messages.join('\n\n----\n\n')}\n`);
  const secret = env[place.secret];
  if (!secret) throw new Error(`${place.secret} is not set`);
  const drawn = await picture();
  await place.send(secret, messages, drawn);
  console.log(`${place.name}: told ${what} in ${messages.length} message(s)${drawn ? ' with a picture' : ''}`);
}

/** What is new and was not told there yet; true when there was something. */
async function tellNew(place: Place, now: number, restart: number): Promise<boolean> {
  const told = read<string[]>(place.versions);
  const news = untold(VERSIONS, told, now);
  const messages = newsMessages(news, now, GAME, place.style, restart);
  if (messages.length) {
    // the newest one's picture stands for them all
    const first = news[0]!;
    await send(place, `${news.length} version(s)`, messages, () => pictureOf(keyOf(first), first.items.map((s, i) => `${s} ${first.more?.[i] ?? ''}`).join('\n'), first.scene));
  }
  // everything this build knows of is told now, or was old when the first news went out
  keep(place.versions, [...new Set([...(told ?? []), ...VERSIONS.map(keyOf)])]);
  return messages.length > 0;
}

/** Today's issue, where it is out and was not told there yet. */
async function tellPaper(place: Place, now: Date): Promise<void> {
  const today = sofiaDay(now);
  if (!env.DAILY_DIR || sofiaHour(now) < Number(env.PAPER_FROM || 0) || read<string>(place.paper) === today) return;
  const issue = read<DailyIssue>(`${today}.json`, env.DAILY_DIR);
  if (!issue) return;
  await send(place, `the missions of ${today}`, paperMessages(issue, GAME, place.style), () => pictureOf(`missions-${today}`, issue.missions.map((m, i) => `${i + 1}. ${m.quest.title}. ${m.quest.tagline}`).join('\n')));
  keep(place.paper, today);
}

/** What a file holds; null when there is none. One that cannot be read is an error: better silent than all of it again. */
function read<T>(name: string, dir = DIR): T | null {
  try {
    return JSON.parse(readFileSync(join(dir, name), 'utf8')) as T;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}

function keep(name: string, what: unknown): void {
  if (DRY) return;
  const file = join(DIR, name);
  mkdirSync(DIR, { recursive: true });
  writeFileSync(`${file}.new`, JSON.stringify(what));
  renameSync(`${file}.new`, file);
}

if (argv.includes('--picture')) {
  const file = join(DIR, 'pictures', 'trial.jpeg');
  const picture = await draw(env.GEMINI_API_KEY ?? '', argv[argv.indexOf('--picture') + 1] ?? '', console.log);
  mkdirSync(join(DIR, 'pictures'), { recursive: true });
  writeFileSync(file, picture);
  console.log(file);
  process.exit();
}

const now = new Date();
const restart = argv.includes('--restart') ? Number(argv[argv.indexOf('--restart') + 1]) || 0 : 0;
let news = false;
for (const place of PLACES) {
  const failed = (err: unknown): void => {
    console.error(`${place.name}: ${err instanceof Error ? err.message : 'failed'}`);
    process.exitCode = 1;
  };
  await tellNew(place, now.getTime(), restart).then((some) => (news ||= some), failed);
  if (!restart) await tellPaper(place, now).catch(failed);
}
if (restart && !news && !process.exitCode) process.exitCode = NOTHING_NEW;

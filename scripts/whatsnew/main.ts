/**
 * THE DAY'S NEWS IN DISCORD — run once a day on the game server by its timer (`discord_news`
 * in server/deploy/deploy.sh): what the versions since the last time brought (their `Ново:`
 * lines, put into this program when it is built, so exactly what is live) goes into the
 * server's news channel. A day with nothing new says nothing. What could not be sent is told
 * the next day.
 *
 *   node dist-server/news/main.js [--dry]     (--dry: only print it)
 *
 * Environment: DISCORD_NEWS_WEBHOOK (secret: who has it can write in the channel), NEWS_DIR
 * (what was told), GAME_URL.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import VERSIONS from 'virtual:whats-new';
import { keyOf, newsMessages, untold } from './news';

/** Discord busy or down: so many tries, so long between them unless it says how long (ms). */
const TRIES = 3,
  WAIT = 20_000;

async function main(): Promise<void> {
  const { env, argv } = process;
  const dir = env.NEWS_DIR || 'scripts/.cache/news';
  const file = join(dir, 'told.json');
  const told = readTold(file);
  const now = Date.now();
  const news = untold(VERSIONS, told, now);
  const messages = newsMessages(news, now, env.GAME_URL || 'https://poligona.net');
  if (argv.includes('--dry')) return console.log(messages.join('\n\n----\n\n') || 'nothing new');
  if (messages.length) {
    const hook = env.DISCORD_NEWS_WEBHOOK;
    if (!hook) throw new Error('DISCORD_NEWS_WEBHOOK is not set');
    for (const m of messages) await send(hook, m);
  }
  // everything this build knows of is told now, or was old when the first news went out
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${file}.new`, JSON.stringify([...new Set([...(told ?? []), ...VERSIONS.map(keyOf)])]));
  renameSync(`${file}.new`, file);
  console.log(messages.length ? `told ${news.length} versions in ${messages.length} message(s)` : 'nothing new');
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

/** One message into the channel. It can call nobody (`@everyone` in a commit's words is only words). */
async function send(hook: string, content: string): Promise<void> {
  for (let n = 1; ; n++) {
    const res = await fetch(`${hook}?wait=true`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
      signal: AbortSignal.timeout(20_000),
    });
    if (res.ok) return;
    if ((res.status !== 429 && res.status < 500) || n === TRIES) throw new Error(`Discord answered ${res.status}`);
    const after = Number(res.headers.get('retry-after')) * 1000;
    await new Promise((go) => setTimeout(go, Math.min(after || WAIT, 5 * 60_000)));
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : 'failed');
  process.exitCode = 1;
});

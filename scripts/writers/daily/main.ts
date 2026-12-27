/**
 * THE NIGHTLY PAPER — run every hour on the game server by its timer (server/deploy/deploy.sh):
 * keeps the day's news, and once the day is nearly over writes tomorrow's issue into the
 * folder the shared world reads (`server/dailyIssues.ts`), where it comes out at midnight.
 * An issue that could not be written is tried again the next hours; meanwhile the last one stays.
 *
 *   node dist-server/daily/main.js [--date YYYY-MM-DD] [--news-only]
 *
 * Environment: DAILY_DIR (the issues), DAILY_STATE (its own: news, ledger, log), MAP_DIR (the
 * whole baked map), ANTHROPIC_API_KEY. `npm run write-paper` runs it on this machine. A trial
 * of other hands than the paper's own (`HANDS` in write.ts): DAILY_WRITER and DAILY_EDITOR,
 * each `<model>:<effort>`.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { DAILY_ISSUES } from '../../../src/data/daily';
import type { DailyIssue } from '../../../src/data/daily';
import { apiKey } from '../claude';
import { City } from './city';
import { collect, dayFrom, newsOf, sofiaDay, sofiaHour } from './feeds';
import { Ledger } from './ledger';
import { cityDays } from '../../../server/cityGoals';
import { billed, cityGoalFor, handOf, writeIssue } from './write';

/** From this hour in Sofia tomorrow's issue is written. */
const FROM_HOUR = 23;
const MONEY = { issue: 6, month: 70, tries: 3 };
/** Fewer items than this are no day's news: the feeds were not heard. */
const LEAST_NEWS = 25;
/** The last issues whose stories are not told again. */
const REMEMBERED = 14;

async function main(): Promise<void> {
  const { env, argv } = process;
  const dir = env.DAILY_DIR || 'server/.cache/daily',
    state = env.DAILY_STATE || 'scripts/.cache/daily',
    mapDir = env.MAP_DIR || 'scripts/.cache/map-baked/sofia';
  mkdirSync(dir, { recursive: true });
  mkdirSync(state, { recursive: true });
  const log = (line: string): void => console.log(`${new Date().toISOString()} ${line}`);
  const news = join(state, 'news');
  await collect(news, log);
  if (argv.includes('--news-only')) return;

  const now = new Date();
  const asked = argv.includes('--date') ? argv[argv.indexOf('--date') + 1] : undefined;
  if (asked !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(asked)) throw new Error('--date YYYY-MM-DD');
  const today = sofiaDay(now);
  const date = asked ?? (sofiaHour(now) >= FROM_HOUR ? dayFrom(today, 1) : today);
  const file = join(dir, `${date}.json`);
  // `<date>.off`: taken back by hand, and not to be written again
  if (existsSync(file) || existsSync(join(dir, `${date}.off`)) || DAILY_ISSUES.some((i) => i.date === date)) return;

  const ledger = new Ledger(join(state, 'ledger.json'), MONEY, date, today.slice(0, 7));
  if (!asked && !ledger.mayTry) return;
  const items = newsOf(news, dayFrom(date, -1));
  if (items.length < LEAST_NEWS) return log(`issue of ${date}: only ${items.length} news of the day before, not written`);
  ledger.tried();
  const issues = [...DAILY_ISSUES, ...readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as DailyIssue)];
  // the issue of the day before: what a player may have done, for today's to recall
  const yesterday = issues.find((i) => i.date === dayFrom(date, -1));
  // the points the city made that day, in the busiest of the worlds that keep theirs here (`server/cityGoals.ts`)
  const made = readdirSync(dir)
    .filter((f) => /^city\.\d+\.json$/.test(f))
    .flatMap((f) => {
      try {
        return cityDays(JSON.parse(readFileSync(join(dir, f), 'utf8'))).filter((d) => d.date === dayFrom(date, -1)).map((d) => d.count);
      } catch {
        return [];
      }
    });
  const goal = cityGoalFor(made.length ? Math.max(...made) : undefined);
  const before = issues
    .slice(-REMEMBERED)
    .flatMap((i) => i.missions.map((m) => `${i.date}: ${m.headline} → „${m.quest.title}“, ${m.quest.tagline} (${m.quest.giver})`));

  const hands = { writer: handOf('writer', env.DAILY_WRITER), editor: handOf('editor', env.DAILY_EDITOR) };
  log(`issue of ${date}: writing from ${items.length} news (the writer ${hands.writer.model} ${hands.writer.effort}, the editor ${hands.editor.model} ${hands.editor.effort})`);
  try {
    const { issue, handed, bill } = await writeIssue({ client: new Anthropic({ apiKey: apiKey() }), city: City.from(mapDir), date, news: items, before, yesterday, goal, hands, money: ledger, log });
    // whole or not at all: the server looks at this folder at any moment
    writeFileSync(`${file}.new`, JSON.stringify(issue, null, 1));
    renameSync(`${file}.new`, file);
    log(`issue of ${date}: the city's goal is ${goal} points (it made ${made.length ? Math.max(...made) : 'nobody knows how many'} the day before): „${issue.city?.title ?? ''}“`);
    log(`issue of ${date}: accepted the ${handed}. time, $${ledger.spent.toFixed(2)} (${billed(bill)}), $${ledger.spentInMonth.toFixed(2)} this month\n${issue.missions.map((m) => `  ${m.kind}: ${m.headline} → ${m.quest.title}`).join('\n')}`);
  } catch (e) {
    log(`issue of ${date}: NOT written ($${ledger.spent.toFixed(2)}): ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  }
}

await main();

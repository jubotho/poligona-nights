/**
 * The daily paper's issues written at night (scripts/writers/daily/, a program of its own):
 * one file a day in a folder, `<date>.json`. Once a minute the newest one whose day has come
 * in Sofia is looked for and, if the game can play it, comes out in the shared world. One
 * that is broken is told once and left alone: the last issue stays.
 */
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { DailyIssue } from '../src/data/daily';
import type { Game } from '../src/Game';
import { issueProblems } from '../src/game/issueCheck';

const EVERY = 60_000;
const sofia = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Sofia' });

export class DailyIssues {
  private readonly refused = new Set<string>();

  constructor(private readonly dir: string, private readonly game: Game, private readonly now: () => Date = () => new Date()) {}

  start(): void {
    void this.look();
    setInterval(() => void this.look(), EVERY).unref();
  }

  async look(): Promise<void> {
    const today = sofia.format(this.now());
    const files = await readdir(this.dir).catch(() => []);
    const dates = files.flatMap((f) => /^(\d{4}-\d{2}-\d{2})\.json$/.exec(f)?.[1] ?? []).filter((d) => d <= today && d > this.game.issue.date && !this.refused.has(d));
    for (const date of dates.sort().reverse()) {
      const why = await this.take(date);
      if (!why) return;
      this.refused.add(date);
      console.error(`daily paper: the issue of ${date} is not taken: ${why}`);
    }
  }

  /** Puts the issue on the street; why not, when it cannot. */
  private async take(date: string): Promise<string | null> {
    try {
      const issue = JSON.parse(await readFile(join(this.dir, `${date}.json`), 'utf8')) as DailyIssue;
      const problems = issueProblems(issue);
      if (issue.date !== date) problems.push(`it says it is of ${issue.date}`);
      if (problems.length) return problems.slice(0, 5).join('; ');
      this.game.publish(issue);
      console.log(`daily paper: the issue of ${date} is out: ${issue.missions.map((m) => m.quest.title).join(', ')}`);
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }
}

/**
 * How far the city is with its goal of the day (`src/game/CityGoal.ts`), kept across a restart:
 * one small file of this world's own, read once as the server starts and written when the
 * count has changed. It holds the last days too, so that the nightly paper can see how many
 * points the city made (`scripts/writers/daily/main.ts`).
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { CityState } from '../src/game/CityGoal';
import type { Game } from '../src/Game';

/** Looked at this often: a goal just made is not lost to a crash. */
const EVERY = 2_000;
/** Days kept. */
const DAYS = 7;

/** What a file of it holds: the days, the newest last. Anything else in it is dropped. */
export function cityDays(raw: unknown): CityState[] {
  const days = typeof raw === 'object' && raw !== null && Array.isArray((raw as { days?: unknown }).days) ? (raw as { days: unknown[] }).days : [];
  return days.filter((d): d is CityState => {
    const s = d as Partial<CityState> | null;
    const c = s?.city;
    const text = (x: unknown): boolean => typeof x === 'string' && x.length > 0;
    const whole = (x: unknown): boolean => Number.isInteger(x) && (x as number) >= 0;
    return !!s && typeof s.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.date) && whole(s.count) && typeof s.reached === 'boolean' && typeof c === 'object' && c !== null && whole(c.goal) && whole(c.reward) && text(c.title) && text(c.text) && text(c.doneText);
  });
}

export class CityKeeper {
  private days: CityState[] = [];
  private written = '';

  constructor(private readonly file: string, private readonly game: Game) {}

  /** Takes back what was kept, then keeps it from now on. */
  start(): void {
    try {
      this.days = cityDays(JSON.parse(readFileSync(this.file, 'utf8')));
      this.game.city.restore(this.days);
      console.log(`city goal: ${this.days.length} days taken back from ${this.file}`);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') console.error(`city goal: ${this.file} was not read: ${e instanceof Error ? e.message : String(e)}`);
    }
    mkdirSync(dirname(this.file), { recursive: true });
    setInterval(() => this.save(), EVERY).unref();
  }

  /** Writes it if it has changed: whole or not at all. */
  save(): void {
    const now = this.game.city.days;
    this.days = [...this.days.filter((d) => !now.some((n) => n.date === d.date)), ...now].sort((a, b) => a.date.localeCompare(b.date)).slice(-DAYS);
    const text = JSON.stringify({ days: this.days });
    if (text === this.written) return;
    try {
      writeFileSync(`${this.file}.new`, text);
      renameSync(`${this.file}.new`, this.file);
      this.written = text;
    } catch (e) {
      console.error(`city goal: ${this.file} was not written: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}

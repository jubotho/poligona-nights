import { cleanStats, emptyStats } from '../core/SaveSystem';
import type { SaveStats } from '../core/SaveSystem';

/**
 * What changed of a player's stats since they were last told: each count that changed as
 * it now is (so a count told twice does no harm), and the names come to since.
 */
export interface StatsTold {
  /** In place of what the browser had: the first time, and after the stats began afresh. */
  all?: true;
  n?: Record<string, number>;
  best?: Record<string, number>;
  seen?: Record<string, string[]>;
}

/** Counts are told to a tenth (of a metre, a second, a km/h). */
const tenth = (x: number): number => Math.round(x * 10) / 10;

/** The counts of `from` that are not as `told` last had them; `told` then has them. */
function changed(from: Record<string, number>, told: Map<string, number>): Record<string, number> | undefined {
  let out: Record<string, number> | undefined;
  for (const k in from) {
    const v = tenth(from[k]);
    if (told.get(k) === v) continue;
    told.set(k, v);
    (out ??= {})[k] = v;
  }
  return out;
}

/** The server's side, one for each browser: what it was last told, so only what changed goes. */
export class StatsSender {
  private of: SaveStats | null = null;
  private n = new Map<string, number>();
  private best = new Map<string, number>();
  /** How many of each kind of name were told. */
  private seen = new Map<string, number>();

  /** What to tell of `stats` now; null when nothing changed. */
  tell(stats: SaveStats): StatsTold | null {
    const out: StatsTold = {};
    if (stats !== this.of) {
      this.of = stats;
      this.n.clear();
      this.best.clear();
      this.seen.clear();
      out.all = true;
    }
    const n = changed(stats.n, this.n);
    if (n) out.n = n;
    const best = changed(stats.best, this.best);
    if (best) out.best = best;
    for (const k in stats.seen) {
      const list = stats.seen[k];
      const told = this.seen.get(k) ?? 0;
      if (list.length <= told) continue;
      (out.seen ??= {})[k] = list.slice(told);
      this.seen.set(k, list.length);
    }
    return out.all || out.n || out.best || out.seen ? out : null;
  }
}

/** The browser's side: `stats` with what the server told put in (a new object when it told them all). */
export function applyStatsTold(stats: SaveStats, told: StatsTold): SaveStats {
  // not a change of ours: the whole stats of a server of an older build, taken as they are
  if (!told.all && !told.n && !told.best && !told.seen) return cleanStats(told);
  const out = told.all ? emptyStats() : stats;
  Object.assign(out.n, told.n);
  Object.assign(out.best, told.best);
  for (const k in told.seen) (out.seen[k] ??= []).push(...told.seen[k]);
  return out;
}

import type { SaveStats } from '../core/SaveSystem';
import { PROFILE } from '../data/stats';
import type { ProfileRow } from '../data/stats';
import type { Slot } from './Slot';

/** How many of the newest earned a profile names. */
export const NEWEST = 5;

/**
 * What everyone may see of a player (pause → ИГРАЧИТЕ → them): how many achievements they
 * earned, the counts of `PROFILE`, the newest earned. Told to the others' pages (`who` in
 * the snapshot) as it changes; the title they go by is `slot.title`.
 */
export interface ProfileTold {
  earned: number;
  /** The counts of `PROFILE`, in its order. */
  counts: number[];
  /** The ids of the newest earned, the newest first. */
  newest: string[];
}

/** A profile row's count in these stats. */
export function countOf(row: ProfileRow, stats: SaveStats): number {
  if ('n' in row) return stats.n[row.n] ?? 0;
  if ('best' in row) return stats.best[row.best] ?? 0;
  return stats.seen[row.seen]?.length ?? 0;
}

/** As told: as near as the page shows it (so a profile is told again only when what it shows may have changed). */
function told(row: ProfileRow, v: number): number {
  const unit = 'unit' in row ? row.unit : 'times';
  if (unit === 'km') return Math.round(v / 100) * 100;
  if (unit === 'min') return v < 60 ? Math.round(v / 10) * 10 : Math.round(v / 60) * 60;
  if (unit === 's') return Math.round(v * 10) / 10;
  return Math.round(v);
}

/** The players in the world now, `me` first, then the others by name. */
export function playersOf(me: Slot): Slot[] {
  const others = me.g.slots.filter((o) => o !== me && !!o.name && o.state !== 'menu').sort((a, b) => a.name.localeCompare(b.name, 'bg') || a.id - b.id);
  return [me, ...others];
}

/**
 * A player's profile as the others see it: made from their own stats where they are (the
 * game server, a game alone, a page's own player), else what the server told of them (the
 * other players on a page, who hold no stats there).
 */
export class Profile {
  /** What the server told of this player; null: read from their stats. */
  told: ProfileTold | null = null;

  constructor(private readonly s: Slot) {}

  read(): ProfileTold {
    if (this.told) return this.told;
    const stats = this.s.stats;
    const list = stats.seen.achievement ?? [];
    return { earned: list.length, counts: PROFILE.map((row) => told(row, countOf(row, stats))), newest: list.slice(-NEWEST).reverse() };
  }
}

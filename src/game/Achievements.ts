import type { SaveStats } from '../core/SaveSystem';
import type { AchievementDef } from '../data/achievements';
import { TEXT } from '../data/text';
import { runAction } from './Actions';
import type { Slot } from './Slot';

/** How often a player's achievements are looked at (s): only those whose stat changed. */
const LOOK_EVERY = 0.5;
/** More earned at once than this are told in one banner. */
const AT_ONCE = 3;
const COLOR = '#ffd34d';

/**
 * One player's achievements (`g.achievements` is the book of them all): earned where the
 * world is stepped, as `Tally` counts, never in a browser running ahead. Each look reads
 * only the goals of the stats changed since (`tally.dirty`), all of them when the stats are
 * new (a new game, a save brought along). An achievement earned is kept as
 * `seen.achievement` (so it is saved and told as the stats are), pays its reward
 * (`cash`, `reward`: `ACTIONS`) and is told: a banner and a sound, one at a time.
 */
export class Achievements {
  private wait = 0;
  private looked: SaveStats | null = null;
  /** Earned, still to be told. */
  private toTell: AchievementDef[] = [];
  /** How many were earned since this player came: the browser is told the stats at once when it grows (`net/snapshot.ts`). */
  earned = 0;

  constructor(private readonly s: Slot) {}

  update(dt: number): void {
    this.tell();
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = LOOK_EVERY;
    const s = this.s;
    const book = s.g.achievements;
    const dirty = s.tally.dirty;
    // what changed until now: a reward paid while looking (cash) is looked at next time
    const n = [...dirty.n],
      best = [...dirty.best],
      seen = [...dirty.seen];
    dirty.n.clear();
    dirty.best.clear();
    dirty.seen.clear();
    if (s.stats !== this.looked) {
      // new stats (a new game, a save brought along): what each neighbourhood holds counted from them, then every goal
      this.looked = s.stats;
      this.toTell = [];
      s.tally.recount();
      for (const def of book.list) this.look(def);
      return;
    }
    for (const key of n) for (const def of book.of('n', key)) this.look(def);
    for (const key of best) for (const def of book.of('best', key)) this.look(def);
    for (const kind of seen) for (const def of book.of('seen', kind)) this.look(def);
  }

  /** Whether it is earned. */
  has(id: string): boolean {
    return this.s.tally.has('achievement', id);
  }

  private look(def: AchievementDef): void {
    const s = this.s;
    const t = s.tally;
    if (t.has('achievement', def.id)) return;
    const book = s.g.achievements;
    if (book.have(def, s.stats, t) < book.need(def)) return;
    t.found('achievement', def.id, '');
    // the banner says what it pays: no popup over the street (many at once on joining)
    if (def.cash) s.addCash(def.cash, undefined, undefined, true);
    this.earned++;
    for (const a of def.reward ?? []) runAction(s, a);
    this.toTell.push(def);
  }

  /** The next earned, when nothing else is on the banner. */
  private tell(): void {
    const s = this.s;
    if (!this.toTell.length || s.messages.banner || s.dialog.active || s.state !== 'playing') return;
    const a = TEXT.achievements;
    if (this.toTell.length > AT_ONCE) {
      const cash = this.toTell.reduce((sum, d) => sum + (d.cash ?? 0), 0);
      s.messages.showBanner(a.many(this.toTell.length), a.cash(cash), COLOR, 4);
      this.toTell = [];
    } else {
      const def = this.toTell.shift()!;
      s.messages.showBanner(a.earned, def.cash ? `${def.name}   ${a.cash(def.cash)}` : def.name, COLOR, 3.6);
    }
    s.audio.achievement();
  }
}

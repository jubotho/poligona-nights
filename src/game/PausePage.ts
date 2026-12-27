import { ACHIEVEMENT_GROUPS } from '../data/achievements';
import { DAILY_KINDS } from '../data/daily';
import type { DailyKind } from '../data/daily';
import { playersOf } from './Profile';
import type { Slot } from './Slot';

/** The pages over the pause screen, each opened by its button there (the players' only in the shared world). */
export const PAUSE_PAGES = ['paper', 'stats', 'achievements', 'players'] as const;
export type PageId = (typeof PAUSE_PAGES)[number];

const isPage = (id: string): id is PageId => (PAUSE_PAGES as readonly string[]).includes(id);

/** A row of an earned achievement is a button: the player goes by its name (or no more, if they did). */
export const TITLE_CHOICE = 'title:';
/** A row of the players page is a button: that player's profile (by their slot's id). */
export const PLAYER_CHOICE = 'player:';

/** A mission of the daily paper is a button: play it, or give it up when it is the one being played. */
export const DAILY_CHOICE = 'daily:';

/**
 * The page open over the pause screen (❚❚ → ВЕСТНИК, СТАТИСТИКА, ПОСТИЖЕНИЯ,
 * ИГРАЧИТЕ: `render/hud/PaperPage.ts`, `StatsPage.ts`, `AchievementsPage.ts`, `PlayersPage.ts`), and where it is: the
 * achievements' tab (`ACHIEVEMENT_GROUPS`), the first row shown, whose profile is open. The
 * view only; its buttons' choices come here (`PlayerControls`), and the one the world must
 * hear (a title chosen) goes on as an intent.
 */
export class PausePage {
  open: PageId | '' = '';
  tab = 0;
  first = 0;
  /** Rows the page shows at once (the view sets it as it lays them out). */
  rows = 8;
  /** The player whose profile the players page shows (their slot's id; 0: the list of them). */
  who = 0;

  /** The paper as they come in: closing it starts play, not the pause screen. */
  greeting = false;

  constructor(private readonly s: Slot) {}

  /** The player has just come in: the paper lies open before them, and they close it. */
  greet(): void {
    this.close();
    this.open = 'paper';
    this.greeting = true;
    this.s.state = 'paused';
  }

  /** Back from the page: to the pause screen, or into play when it was the paper they came in to. */
  back(): void {
    const greeted = this.greeting;
    this.close();
    if (!greeted) return;
    this.s.state = 'playing';
    this.s.input.lockPointer();
  }

  /** The player whose profile is open, if they are still here (else the list again). */
  profiled(): Slot | null {
    if (!this.who) return null;
    const o = this.s.g.slots.find((o) => o.id === this.who && (o === this.s || o.state !== 'menu'));
    if (!o) this.who = 0;
    return o ?? null;
  }

  close(): void {
    this.open = '';
    this.who = 0;
    this.greeting = false;
  }

  /** A button's choice; false when it is none of the pages'. */
  choose(choice: string): boolean {
    // a profile goes back to the list of players, a page to the pause screen
    if (choice === 'page_back') {
      if (this.who) this.who = 0;
      else this.back();
    } else if (isPage(choice)) {
      this.open = choice;
      this.first = 0;
      this.who = 0;
    } else if (choice.startsWith(PLAYER_CHOICE)) this.who = Number(choice.slice(PLAYER_CHOICE.length)) || 0;
    else if (choice.startsWith('ach_tab_')) {
      this.tab = Math.max(0, Math.min(ACHIEVEMENT_GROUPS.length - 1, Number(choice.slice('ach_tab_'.length)) || 0));
      this.first = 0;
    } else if (choice.startsWith(TITLE_CHOICE)) {
      const id = choice.slice(TITLE_CHOICE.length);
      this.s.controls.intend({ do: 'title', id: id === this.s.title ? '' : id });
    } else if (choice.startsWith(DAILY_CHOICE)) {
      const kind = DAILY_KINDS.find((k) => k === choice.slice(DAILY_CHOICE.length));
      if (kind) this.daily(kind);
    } else if (choice === 'page_prev') this.first = Math.max(0, this.first - this.rows);
    else if (choice === 'page_next') {
      if (this.first + this.rows < this.shown()) this.first += this.rows;
    } else return false;
    return true;
  }

  /** Give up the mission of the paper being played, or straight into the one chosen. */
  private daily(kind: DailyKind): void {
    const s = this.s;
    const state = s.daily.stateOf(kind);
    if (state === 'playing') s.controls.intend({ do: 'dropDaily' });
    else if (state === 'open') {
      s.controls.intend({ do: 'playDaily', kind });
      this.close();
      s.state = 'playing';
      s.input.lockPointer();
    }
  }

  /** How many rows the page open holds: the achievements of its tab, or the players. */
  private shown(): number {
    if (this.open === 'players') return playersOf(this.s).length;
    const group = ACHIEVEMENT_GROUPS[this.tab]!.id;
    return this.s.g.achievements.list.filter((a) => a.group === group).length;
  }
}

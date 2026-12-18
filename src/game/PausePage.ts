import { ACHIEVEMENT_GROUPS } from '../data/achievements';
import type { Slot } from './Slot';

/** The pages over the pause screen, each opened by its button there. */
export const PAUSE_PAGES = ['stats', 'achievements'] as const;
export type PageId = (typeof PAUSE_PAGES)[number];

const isPage = (id: string): id is PageId => (PAUSE_PAGES as readonly string[]).includes(id);

/** A row of an earned achievement is a button: the player goes by its name (or no more, if they did). */
export const TITLE_CHOICE = 'title:';

/**
 * The page open over the pause screen (❚❚ → СТАТИСТИКА, ПОСТИЖЕНИЯ: `render/hud/StatsPage.ts`,
 * `AchievementsPage.ts`), and where the achievements page is: its tab (`ACHIEVEMENT_GROUPS`)
 * and its first row. The view only; its buttons' choices come here (`PlayerControls`), and
 * the one the world must hear (a title chosen) goes on as an intent.
 */
export class PausePage {
  open: PageId | '' = '';
  tab = 0;
  first = 0;
  /** Rows the achievements page shows at once (the view sets it as it lays them out). */
  rows = 8;

  constructor(private readonly s: Slot) {}

  close(): void {
    this.open = '';
  }

  /** A button's choice; false when it is none of the pages'. */
  choose(choice: string): boolean {
    if (choice === 'page_back') this.open = '';
    else if (isPage(choice)) {
      this.open = choice;
      this.first = 0;
    } else if (choice.startsWith('ach_tab_')) {
      this.tab = Math.max(0, Math.min(ACHIEVEMENT_GROUPS.length - 1, Number(choice.slice('ach_tab_'.length)) || 0));
      this.first = 0;
    } else if (choice.startsWith(TITLE_CHOICE)) {
      const id = choice.slice(TITLE_CHOICE.length);
      this.s.controls.intend({ do: 'title', id: id === this.s.title ? '' : id });
    } else if (choice === 'ach_prev') this.first = Math.max(0, this.first - this.rows);
    else if (choice === 'ach_next') {
      if (this.first + this.rows < this.inTab()) this.first += this.rows;
    } else return false;
    return true;
  }

  /** How many achievements the tab open holds. */
  private inTab(): number {
    const group = ACHIEVEMENT_GROUPS[this.tab]!.id;
    return this.s.g.achievements.list.filter((a) => a.group === group).length;
  }
}

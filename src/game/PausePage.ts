import { M, dist } from '../core/math';
import { ACHIEVEMENT_GROUPS } from '../data/achievements';
import { DAILY_KINDS } from '../data/daily';
import type { DailyKind } from '../data/daily';
import type { StoryQuestDef } from '../data/quests';
import { INVENTORY_TABS, ITEM_BY_ID } from '../data/items';
import { WAYPOINT_REACH } from './Gps';
import { playersOf } from './Profile';
import type { Slot } from './Slot';
import { titlesOf } from './Titles';

/** The pages over the pause screen, each opened by its button there (the players' only in the shared world). */
export const PAUSE_PAGES = ['paper', 'stats', 'achievements', 'inventory', 'album', 'players'] as const;
export type PageId = (typeof PAUSE_PAGES)[number];

const isPage = (id: string): id is PageId => (PAUSE_PAGES as readonly string[]).includes(id);

/** A row of the list of titles is a button: the player goes by it (or no more, if they did). */
export const TITLE_CHOICE = 'title:';
/** A row of the players page is a button: that player's profile (by their slot's id). */
export const PLAYER_CHOICE = 'player:';

/** A mission of the daily paper is a button: play it, or give it up when it is the one being played. */
export const DAILY_CHOICE = 'daily:';
/** A card of the inventory is a button: a thrower of theirs goes in hand, clothes of theirs go on or off, food is eaten; a car of theirs (by its place in the garage) gets the GPS's point, or loses it. */
export const ITEM_CHOICE = 'item:';
export const CAR_CHOICE = 'car:';
/** The picture on the card of a piece of clothing is a button of its own: the next colour it comes in. */
export const COLOUR_CHOICE = 'colour:';
/** The GPS's point is a car's when it is within so many metres of where the car stands: two of them parked side by side are two points. */
export const CAR_POINT = 2;

/**
 * The page open over the pause screen (❚❚ → ВЕСТНИК, СТАТИСТИКА, ПОСТИЖЕНИЯ, ИНВЕНТАР,
 * АЛБУМ, ИГРАЧИТЕ: `render/hud/PaperPage.ts`, `StatsPage.ts`, `AchievementsPage.ts`, `InventoryPage.ts`, `AlbumPage.ts`, `PlayersPage.ts`), and where it is: the
 * achievements' tab (`ACHIEVEMENT_GROUPS`), the inventory's (`INVENTORY_TABS`), the first row shown, whose profile is open. The
 * view only; its buttons' choices come here (`PlayerControls`), and the one the world must
 * hear (a title chosen) goes on as an intent.
 */
export class PausePage {
  /** `story`: the picture of the mission they have come to, after the paper as they come in; no button opens it. */
  open: PageId | 'story' | '' = '';
  tab = 0;
  first = 0;
  /** Rows the page shows at once (the view sets it as it lays them out). */
  rows = 8;
  /** The achievements page shows the player's titles, to choose from (its button on the top right). */
  titles = false;
  /** The player whose profile the players page shows (their slot's id; 0: the list of them). */
  who = 0;

  /** They have just come in: the paper, then the story's picture; closing that starts play, not the pause screen. */
  greeting = false;
  /** The mission of the paper they chose as they came in: it starts with play, after the story's picture. */
  private chosen: DailyKind | '' = '';
  /** The inventory's tab (`INVENTORY_TABS`). */
  bag = 0;
  /** Opened straight from play (the inventory: I, a phone's bag): closing it goes back to play, not to the pause screen. */
  direct = false;

  constructor(private readonly s: Slot) {}

  /** The player has just come in: the paper lies open before them, and they close it. */
  greet(): void {
    this.close();
    this.open = 'paper';
    this.greeting = true;
    this.s.state = 'paused';
  }

  /** Straight from play to a page (the inventory): the player is out of the action as on the pause screen. */
  show(id: PageId): void {
    this.close();
    this.open = id;
    this.first = 0;
    this.direct = true;
    this.s.state = 'paused';
  }

  /** The story mission they have come to, when it has a picture to show before play; null once all are done. */
  get story(): StoryQuestDef | null {
    const q = this.s.quests.nextStoryQuest();
    return q?.cover ? q : null;
  }

  /** Back from the page: to the pause screen, or into play when they have just come in (by the story's picture) or the page was opened from play. */
  back(): void {
    // from a picture of the album to all of them
    if (this.open === 'album' && this.s.album.close()) return;
    if (this.greeting && this.open === 'paper' && this.story) {
      this.open = 'story';
      return;
    }
    const toPlay = this.greeting || this.direct;
    const { chosen } = this;
    this.close();
    if (!toPlay) return;
    if (chosen) this.s.controls.intend({ do: 'playDaily', kind: chosen });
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

  /** From the achievements to the player's titles, or back. */
  private listTitles(on: boolean): void {
    this.titles = on;
    this.first = 0;
  }

  close(): void {
    this.open = '';
    this.titles = false;
    this.s.album.close();
    this.who = 0;
    this.greeting = false;
    this.chosen = '';
    this.direct = false;
  }

  /** A button's choice; false when it is none of the pages'. */
  choose(choice: string): boolean {
    // a profile goes back to the list of players, a page to the pause screen
    if (choice === 'page_back') {
      if (this.who) this.who = 0;
      else if (this.titles) this.listTitles(false);
      else this.back();
    } else if (choice === 'titles') this.listTitles(!this.titles);
    else if (isPage(choice)) {
      this.open = choice;
      this.titles = false;
      this.first = 0;
      this.who = 0;
      if (choice === 'album') this.s.album.enter();
    } else if (this.s.album.choose(choice)) {
      // the album's own button
    } else if (choice.startsWith(PLAYER_CHOICE)) this.who = Number(choice.slice(PLAYER_CHOICE.length)) || 0;
    else if (choice.startsWith('ach_tab_')) {
      this.tab = Math.max(0, Math.min(ACHIEVEMENT_GROUPS.length - 1, Number(choice.slice('ach_tab_'.length)) || 0));
      this.first = 0;
    } else if (choice.startsWith('bag_tab_')) {
      this.bag = Math.max(0, Math.min(INVENTORY_TABS.length - 1, Number(choice.slice('bag_tab_'.length)) || 0));
      this.first = 0;
    } else if (choice.startsWith(ITEM_CHOICE)) {
      const id = choice.slice(ITEM_CHOICE.length);
      const kind = ITEM_BY_ID.get(id)?.kind;
      this.s.controls.intend({ do: kind === 'wear' ? 'dress' : kind === 'food' ? 'eat' : 'arm', id });
    }
    else if (choice.startsWith(COLOUR_CHOICE)) this.s.controls.intend({ do: 'recolour', id: choice.slice(COLOUR_CHOICE.length) });
    else if (choice.startsWith(CAR_CHOICE)) this.car(Number(choice.slice(CAR_CHOICE.length)));
    else if (choice.startsWith(TITLE_CHOICE)) {
      const id = choice.slice(TITLE_CHOICE.length);
      this.s.controls.intend({ do: 'title', id: id === this.s.title ? '' : id });
    } else if (choice.startsWith(DAILY_CHOICE)) {
      const kind = DAILY_KINDS.find((k) => k === choice.slice(DAILY_CHOICE.length));
      if (kind) this.daily(kind);
    } else if (choice === 'page_prev') {
      // from the last page there is, when the rows became fewer under it (a car burnt out)
      const last = Math.max(0, Math.ceil(this.shown() / this.rows) - 1) * this.rows;
      this.first = Math.max(0, Math.min(this.first, last) - this.rows);
    }
    else if (choice === 'page_next') {
      if (this.first + this.rows < this.shown()) this.first += this.rows;
    } else return false;
    return true;
  }

  /** Give up the mission of the paper being played, or straight into the one chosen (as they come in, by the story's picture). */
  private daily(kind: DailyKind): void {
    const s = this.s;
    const state = s.daily.stateOf(kind);
    if (state === 'playing') s.controls.intend({ do: 'dropDaily' });
    else if (state === 'open' && this.greeting) {
      this.chosen = kind;
      this.back();
    } else if (state === 'open') {
      s.controls.intend({ do: 'playDaily', kind });
      this.close();
      s.state = 'playing';
      s.input.lockPointer();
    }
  }

  /** The GPS's point on a car of theirs, or off it when it is there already (the map's own tap does the same). */
  private car(i: number): void {
    const c = this.s.garage.snapshot()[i];
    if (c && !this.beside(c.x, c.y)) this.s.controls.intend({ do: 'waypoint', x: c.x, y: c.y, r: CAR_POINT * M });
  }

  /** They stand by this place already: a point there would be reached, and gone, at once. */
  beside(x: number, y: number): boolean {
    const f = this.s.focus();
    return dist(f.x, f.y, x, y) < WAYPOINT_REACH * M;
  }

  /** The GPS leads to this place (a car of theirs on the inventory's page). */
  leadsTo(x: number, y: number): boolean {
    const w = this.s.gps.waypoint;
    return !!w && dist(w.x, w.y, x, y) < CAR_POINT * M;
  }

  /** How many rows the page open holds: the achievements of its tab, the players, the pictures of the album, the cards of the inventory's tab. */
  private shown(): number {
    if (this.open === 'players') return playersOf(this.s).length;
    if (this.open === 'album') return this.s.album.pictures.length;
    if (this.open === 'inventory') {
      const kind = INVENTORY_TABS[this.bag]!.id;
      return kind === 'cars' ? this.s.garage.snapshot().length : this.s.inventory.all(kind).length;
    }
    // no title is a row too
    if (this.titles) {
      const { own, toEarn } = titlesOf(this.s);
      return 1 + own.length + toEarn.length;
    }
    const group = ACHIEVEMENT_GROUPS[this.tab]!.id;
    return this.s.g.achievements.list.filter((a) => a.group === group).length;
  }
}

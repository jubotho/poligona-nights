import { DAILY_CITY } from '../data/daily';
import type { DailyCity } from '../data/daily';
import { TEXT } from '../data/text';
import type { Game } from '../Game';
import type { Slot } from './Slot';

const GOLD = '#ffd34d';

/** How far the city is with the goal of one issue. Plain data: the server keeps it, a browser is told it. */
export interface CityState {
  /** The issue's day. */
  date: string;
  count: number;
  reached: boolean;
  /** The goal as it was that day: an issue that is no longer out is still paid by it. */
  city: DailyCity;
}

/**
 * THE CITY'S GOAL OF THE DAY — one number for everyone who plays (`DailyIssue.city`): each
 * mission of the issue a player completes is a point (`DailyPaper`), and a step of a mission
 * may promise more (`promise`, the `chipIn` verb), given once that mission is completed: a step
 * played and dropped over and over gives nothing. When the city makes it, everyone who gave a
 * point is paid, once:
 * who is playing at once, who is away when they next come in, also after the next issue is
 * out. It belongs to the world; what one player gave of it is one flag of their save
 * (`<date>:<points>:<paid>`), so nobody gives more than `DAILY_CITY.most` a day.
 */
export class CityGoal {
  static readonly FLAG = 'cityGoal';
  /** The points the mission being played has promised (a flag of the save, like what was given). */
  static readonly HELD = 'cityGoalHeld';
  state: CityState;
  /** The issue before this one. */
  before: CityState | null = null;
  /** What was kept of other days (the server's file), for an issue that comes out later. */
  private kept: CityState[] = [];

  constructor(private readonly g: Game) {
    this.state = this.fresh();
  }

  private fresh(): CityState {
    const issue = this.g.issue;
    const kept = this.kept.find((k) => k.date === issue.date);
    return kept ?? { date: issue.date, count: 0, reached: false, city: issue.city ?? { title: TEXT.daily.city.title, text: TEXT.daily.city.text, doneText: TEXT.daily.city.doneText, goal: DAILY_CITY.goal, reward: DAILY_CITY.reward } };
  }

  /** A new issue is out: its goal starts, the last one's stays to be paid. */
  turn(): void {
    const date = this.g.issue.date;
    if (this.state.date === date) return;
    // the day before it: what was on till now, or a later day that was kept (the server started again)
    this.before = this.kept.filter((k) => k.date < date && k.date > this.state.date).pop() ?? this.state;
    this.state = this.fresh();
    // someone who came in before the day's issue did
    for (const s of this.g.slots) this.enter(s);
  }

  /** What was kept (the newest last) is taken back: the server started again. */
  restore(kept: CityState[]): void {
    this.kept = kept;
    const date = this.state.date;
    this.state = this.fresh();
    this.before = kept.filter((k) => k.date < date).pop() ?? this.before;
    for (const s of this.g.slots) this.enter(s);
  }

  /** The world starts afresh (one player's new game): nothing was made of anything. */
  reset(): void {
    this.kept = [];
    this.before = null;
    this.state = this.fresh();
  }

  /** The mission this player plays promises `n` points, theirs to give when it is completed. */
  promise(s: Slot, n: number): void {
    s.flags[CityGoal.HELD] = Math.min(DAILY_CITY.most, this.held(s) + Math.max(0, Math.floor(n)));
  }
  private held(s: Slot): number {
    return Number(s.flags[CityGoal.HELD]) || 0;
  }
  /** Their mission is over: completed as one of the issue on the street (`counts`), what it promised is given with its own points (`more`); else forgotten. */
  missionOver(s: Slot, counts: boolean, more = 0): void {
    const held = this.held(s);
    delete s.flags[CityGoal.HELD];
    if (counts) this.chipIn(s, held + more);
  }

  /** What is worth keeping: the last issue's and this one's. */
  get days(): CityState[] {
    return [...(this.before ? [this.before] : []), this.state];
  }

  private mine(s: Slot): { date: string; n: number; paid: boolean } {
    const flag = s.flags[CityGoal.FLAG];
    const [date = '', n = '0', paid = '0'] = typeof flag === 'string' ? flag.split(':') : [];
    return { date, n: Number(n) || 0, paid: paid === '1' };
  }

  /** The points this player gave to the goal that is on now. */
  given(s: Slot): number {
    const mine = this.mine(s);
    return mine.date === this.state.date ? mine.n : 0;
  }

  /** This player gives `n` points to the city. */
  chipIn(s: Slot, n: number): void {
    const st = this.state;
    // what they gave to an older goal is settled first: the flag holds one day
    this.settle(s);
    const had = this.given(s);
    const add = Math.min(Math.max(0, Math.floor(n)), DAILY_CITY.most - had);
    if (add <= 0) return;
    // paid already (they give on after the city made it): that stays
    const mine = this.mine(s);
    s.flags[CityGoal.FLAG] = `${st.date}:${had + add}:${mine.date === st.date && mine.paid ? 1 : 0}`;
    st.count += add;
    if (st.reached || st.count < st.city.goal) {
      if (!this.settle(s)) s.messages.notify(TEXT.daily.city.chip(st.count, st.city.goal), GOLD);
      return;
    }
    st.reached = true;
    for (const o of this.g.slots) if (!this.settle(o) && o.state !== 'menu') o.messages.notify(TEXT.daily.city.made(st.city.title), GOLD);
  }

  /**
   * They come in: what the city made while they were away is paid, and a world that forgot (one
   * player's own game, a server whose file was lost) knows again what their save tells: their
   * points, and that the goal was made if they were paid for it.
   */
  enter(s: Slot): void {
    const mine = this.mine(s);
    const st = this.state;
    if (mine.date === st.date) {
      st.count = Math.max(st.count, mine.n);
      if (!st.reached && (mine.paid || st.count >= st.city.goal)) {
        st.reached = true;
        for (const o of this.g.slots) if (o !== s) this.settle(o);
      }
    }
    this.settle(s);
  }

  /** Pays this player for a goal they gave to and the city made; whether it did. */
  private settle(s: Slot): boolean {
    const mine = this.mine(s);
    const of = [this.state, this.before].find((d) => d?.date === mine.date);
    if (!of?.reached || mine.paid || mine.n <= 0) return false;
    s.flags[CityGoal.FLAG] = `${mine.date}:${mine.n}:1`;
    s.addCash(of.city.reward);
    // told once the screen is free: the mission that made it has its own word first
    s.daily.cityMade = of.city;
    return true;
  }

  /** Tells this player the city made it (`DailyPaper` calls it when no other banner is up). */
  static tell(s: Slot, city: DailyCity): void {
    s.messages.showBanner(TEXT.daily.city.reached, `${city.title}   +$${city.reward.toLocaleString('en-US')}`, GOLD, 6, city.doneText);
    s.audio.chime();
  }
}

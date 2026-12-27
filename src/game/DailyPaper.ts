import { DAILY_CITY, DAILY_KINDS, DAILY_LEAD, DAILY_STAMP, dailyQuestId } from '../data/daily';
import type { DailyCity, DailyIssue, DailyKind, DailyMission } from '../data/daily';
import { CityGoal } from './CityGoal';
import { M, dist } from '../core/math';
import { TEXT } from '../data/text';
import type { Slot } from './Slot';

/** What a mission of the paper is to the player now. */
export type DailyState = 'open' | 'playing' | 'done' | 'busy' | 'missing';

const GOLD = '#ffd34d';

/**
 * One player's daily paper (`src/data/daily.ts`): the newest issue's five missions, played in
 * any order, each paid once. A mission is a quest like a street job's: offered to `quests`
 * as it starts, forgotten when it ends. What they did of this issue is one flag of the save
 * (`<date>:<kind>,<kind>`), so it does not grow with the issues; the stamps earned are kept
 * by date in `stats.seen` (`stamp`, `goldStamp`). How each mission ended is remembered
 * (`QuestDef.remembered`), so a later issue may recall it. Each mission done is a point for the
 * city's goal of the day (`CityGoal`). A browser of the shared world only reads
 * both: its choices go to the server as intents (`playDaily`, `dropDaily`).
 *
 * The paper leads: as the player comes in it starts the first mission left, after each one
 * the next (`next`, a flag too, so the page shows it before it starts), until they give one
 * up; then nothing starts by itself until they choose. A mission gives way to the story
 * (`QuestDef.yields`) and starts over after it.
 */
export class DailyPaper {
  static readonly FLAG = 'dailyPaper';
  static readonly NEXT = 'dailyNext';
  /** Seconds of play until the next mission starts. */
  private leadIn: number = DAILY_LEAD.first;
  /** Where they failed one: it starts over once they have gone from there, not for someone who is away. */
  private failedAt: { x: number; y: number } | null = null;

  /** The city made its goal and they were paid for it: told once no other banner is up (`CityGoal`). */
  cityMade: DailyCity | null = null;
  /** The mission being played: of the last issue still, when a new one came out meanwhile. */
  private playing: { date: string; mission: DailyMission } | null = null;
  /** Whether the whole map holds each mission's places, looked for once. */
  private readonly held = new WeakMap<DailyMission, boolean>();

  constructor(private readonly s: Slot) {
    s.bus.on('QUEST_COMPLETED', (e) => {
      const m = this.missionOf(e.quest);
      if (!m) return;
      const old = !!this.playing && this.playing.date !== this.issue.date;
      this.putAway(m);
      if (old) s.g.city.missionOver(s, false);
      // one of the last issue is paid like any other, but counts for no stamp of the new one
      if (!old) this.finish(m.kind);
      this.next = this.after(old ? null : m.kind);
    });
    // what a mission promised the city is given only by one of this issue, completed
    s.bus.on('QUEST_STARTED', () => s.g.city.missionOver(s, false));
    s.bus.on('QUEST_COMPLETED', (e) => void (this.missionOf(e.quest) || s.g.city.missionOver(s, false)));
    s.bus.on('QUEST_FAILED', () => s.g.city.missionOver(s, false));
    s.bus.on('QUEST_FAILED', (e) => {
      const m = this.missionOf(e.quest);
      if (m) this.putAway(m);
      if (m && e.reason) this.failedAt = { x: s.focus().x, y: s.focus().y };
    });
    const ended = (): void => void (this.leadIn = DAILY_LEAD.after);
    s.bus.on('QUEST_COMPLETED', ended);
    s.bus.on('QUEST_FAILED', ended);
  }

  get issue(): DailyIssue {
    return this.s.g.issue;
  }

  /**
   * A new issue is out while they play. What they are playing goes on to its end; then the new
   * one leads them, unless they had chosen to be left alone.
   */
  turn(): void {
    const s = this.s;
    const led = !!s.flags[DailyPaper.NEXT] || !!this.playing || this.allDone;
    this.failedAt = null;
    this.next = led ? this.after(null) : '';
    if (s.state !== 'menu') s.messages.notify(TEXT.daily.out, GOLD);
  }

  reset(): void {
    this.leadIn = DAILY_LEAD.first;
    this.failedAt = null;
  }

  /** They come in: the first mission left is next. `back`: only their line was lost, so what they chose stays. */
  enter(back = false): void {
    this.reset();
    this.s.g.city.enter(this.s);
    if (!back) this.next = this.after(null);
  }

  /** The mission the paper starts by itself ('': none, they choose). */
  get next(): DailyKind | '' {
    const kind = DAILY_KINDS.find((k) => k === this.s.flags[DailyPaper.NEXT]);
    return kind && !this.done().includes(kind) ? kind : '';
  }
  private set next(kind: DailyKind | '') {
    this.s.flags[DailyPaper.NEXT] = kind;
  }

  /** The first mission left after `kind` in the page's order, round to the first again. */
  private after(kind: DailyKind | null): DailyKind | '' {
    const at = kind ? DAILY_KINDS.indexOf(kind) + 1 : 0;
    const done = this.done();
    return [...DAILY_KINDS.slice(at), ...DAILY_KINDS.slice(0, at)].find((k) => {
      const m = this.issue.missions.find((o) => o.kind === k);
      return m && !done.includes(k) && this.onMap(m);
    }) ?? '';
  }

  private missionOf(quest: string): DailyMission | undefined {
    return [...(this.playing ? [this.playing.mission] : []), ...this.issue.missions].find((m) => m.quest.id === quest);
  }

  /** The kinds done of this issue; the flag of an older one counts for nothing. */
  private done(): DailyKind[] {
    const flag = this.s.flags[DailyPaper.FLAG];
    const [date, kinds] = typeof flag === 'string' ? flag.split(':') : [];
    if (date !== this.issue.date) return [];
    const list = (kinds ?? '').split(',');
    return DAILY_KINDS.filter((k) => list.includes(k));
  }

  /** Whether they had nothing left of the issue the flag tells of. */
  private get allDone(): boolean {
    const flag = this.s.flags[DailyPaper.FLAG];
    return typeof flag === 'string' && flag.split(',').length === DAILY_KINDS.length;
  }

  /** How many of the issue's missions they did. */
  get count(): number {
    return this.done().length;
  }

  /** Missions of the issue left to its stamp, and to the gold one (0 or less: earned). */
  get toStamp(): number {
    return DAILY_STAMP.stamp - this.count;
  }
  get toGold(): number {
    return DAILY_STAMP.gold - this.count;
  }

  /** The stamps in their album, and how many of them are gold. */
  get stamps(): { all: number; gold: number } {
    const seen = this.s.stats.seen;
    return { all: seen.stamp?.length ?? 0, gold: seen.goldStamp?.length ?? 0 };
  }

  stateOf(kind: DailyKind): DailyState {
    const s = this.s;
    if (this.done().includes(kind)) return 'done';
    const active = s.quests.active;
    if (active?.def.id === dailyQuestId(this.issue.date, kind)) return 'playing';
    if (active && !active.def.yields) return 'busy';
    const m = this.issue.missions.find((o) => o.kind === kind);
    if (!m || !this.onMap(m)) return 'missing';
    if (!active && this.next === kind) return 'playing';
    return this.free ? 'open' : 'busy';
  }

  /** Nothing of the moment stands in the way of starting one. */
  private get free(): boolean {
    const s = this.s;
    return !s.dialog.active && !s.player.dead && !s.player.indoor && !s.life.downKind;
  }

  /** Whether the map holds its places. A browser that has only the map round its player leaves it to the server. */
  private onMap(m: DailyMission): boolean {
    const w = this.s.g.world;
    if (w.partial) return true;
    let on = this.held.get(m);
    if (on === undefined) this.held.set(m, (on = (m.needs ?? []).every((spec) => w.locate(spec) !== null)));
    return on;
  }

  /** Play a mission from the page; told when it cannot be now (the page of a shared world asks a moment late). */
  start(kind: DailyKind): boolean {
    const ok = this.begin(kind);
    if (!ok) this.s.messages.notify(TEXT.daily.refused);
    return ok;
  }

  private begin(kind: DailyKind, led = false): boolean {
    const s = this.s;
    const m = this.issue.missions.find((o) => o.kind === kind);
    const state = this.stateOf(kind);
    if (!m || s.state === 'menu' || !this.free || (state !== 'open' && !(state === 'playing' && !s.quests.active))) return false;
    s.quests.offer({ ...m.quest, yields: true, remembered: true });
    for (const d of m.dialogs ?? []) s.dialog.add(d);
    if (s.story.begin(m.quest.id, led)) {
      this.next = kind;
      this.failedAt = null;
      this.playing = { date: this.issue.date, mission: m };
      return true;
    }
    this.putAway(m);
    return false;
  }

  /** Give up the mission of the paper being played, or about to start: they choose from here on. */
  drop(): boolean {
    const q = this.s.quests.active;
    if (q ? !this.missionOf(q.def.id) : !this.next) return false;
    this.next = '';
    if (q) this.s.quests.fail(TEXT.daily.dropped);
    return true;
  }

  private putAway(m: DailyMission): void {
    this.playing = null;
    this.s.quests.withdraw(m.quest.id);
    for (const d of m.dialogs ?? []) this.s.dialog.remove(d.id);
  }

  private finish(kind: DailyKind): void {
    const s = this.s;
    const done = this.done();
    if (done.includes(kind)) return s.g.city.missionOver(s, false);
    s.flags[DailyPaper.FLAG] = `${this.issue.date}:${[...done, kind].join(',')}`;
    // a point for the city, and what the mission promised it
    s.g.city.missionOver(s, true, DAILY_CITY.mission);
    const n = done.length + 1;
    if (n >= DAILY_STAMP.stamp && s.tally.saw('stamp', this.issue.date)) s.messages.notify(TEXT.daily.stamped, GOLD);
    if (n >= DAILY_STAMP.gold && s.tally.saw('goldStamp', this.issue.date)) s.messages.notify(TEXT.daily.goldStamped, GOLD);
  }

  /** The next mission starts by itself, once they have closed the paper and read how the last one ended. */
  update(dt: number): void {
    const s = this.s;
    if (this.cityMade && !s.messages.banner && !s.halted) {
      CityGoal.tell(s, this.cityMade);
      this.cityMade = null;
    }
    const next = this.next;
    if (!next || s.quests.active || s.halted || s.messages.banner || !this.free) return;
    const f = s.focus();
    if (this.failedAt && dist(f.x, f.y, this.failedAt.x, this.failedAt.y) < DAILY_LEAD.gone * M) return;
    this.leadIn -= dt;
    if (this.leadIn > 0) return;
    this.leadIn = DAILY_LEAD.after;
    this.begin(next, true);
  }
}

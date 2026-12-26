import { DAILY_ISSUES, DAILY_KINDS, DAILY_STAMP, DAILY_TOLD_AFTER, dailyQuestId } from '../data/daily';
import type { DailyIssue, DailyKind, DailyMission } from '../data/daily';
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
 * by date in `stats.seen` (`stamp`, `goldStamp`). A browser of the shared world only reads
 * both: its choices go to the server as intents (`playDaily`, `dropDaily`).
 */
export class DailyPaper {
  static readonly FLAG = 'dailyPaper';
  readonly issue: DailyIssue = DAILY_ISSUES[DAILY_ISSUES.length - 1]!;
  /** Seconds of play until they are told what is left of the issue; Infinity once told. */
  private tellIn = DAILY_TOLD_AFTER;

  /** Whether the whole map holds each mission's places, looked for once. */
  private readonly held = new Map<DailyMission, boolean>();

  constructor(private readonly s: Slot) {
    s.bus.on('QUEST_COMPLETED', (e) => {
      const m = this.missionOf(e.quest);
      if (!m) return;
      this.putAway(m);
      this.finish(m.kind);
    });
    s.bus.on('QUEST_FAILED', (e) => {
      const m = this.missionOf(e.quest);
      if (m) this.putAway(m);
    });
  }

  reset(): void {
    this.tellIn = DAILY_TOLD_AFTER;
  }

  private missionOf(quest: string): DailyMission | undefined {
    return this.issue.missions.find((m) => m.quest.id === quest);
  }

  /** The kinds done of this issue; the flag of an older one counts for nothing. */
  private done(): DailyKind[] {
    const flag = this.s.flags[DailyPaper.FLAG];
    const [date, kinds] = typeof flag === 'string' ? flag.split(':') : [];
    if (date !== this.issue.date) return [];
    const list = (kinds ?? '').split(',');
    return DAILY_KINDS.filter((k) => list.includes(k));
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
    if (active) return active.def.id === dailyQuestId(this.issue.date, kind) ? 'playing' : 'busy';
    const m = this.issue.missions.find((o) => o.kind === kind);
    if (!m || !this.onMap(m)) return 'missing';
    return s.dialog.active || s.player.dead || s.player.indoor || s.life.downKind ? 'busy' : 'open';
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

  private begin(kind: DailyKind): boolean {
    const s = this.s;
    const m = this.issue.missions.find((o) => o.kind === kind);
    if (!m || s.state === 'menu' || this.stateOf(kind) !== 'open') return false;
    s.quests.offer(m.quest);
    for (const d of m.dialogs ?? []) s.dialog.add(d);
    if (s.story.begin(m.quest.id)) return true;
    this.putAway(m);
    return false;
  }

  /** Give up the mission of the paper being played: it can be started again. */
  drop(): boolean {
    const q = this.s.quests.active;
    if (!q || !this.missionOf(q.def.id)) return false;
    this.s.quests.fail(TEXT.daily.dropped);
    return true;
  }

  private putAway(m: DailyMission): void {
    this.s.quests.withdraw(m.quest.id);
    for (const d of m.dialogs ?? []) this.s.dialog.remove(d.id);
  }

  private finish(kind: DailyKind): void {
    const s = this.s;
    const done = this.done();
    if (done.includes(kind)) return;
    s.flags[DailyPaper.FLAG] = `${this.issue.date}:${[...done, kind].join(',')}`;
    const n = done.length + 1;
    if (n >= DAILY_STAMP.stamp && s.tally.saw('stamp', this.issue.date)) s.messages.notify(TEXT.daily.stamped, GOLD);
    if (n >= DAILY_STAMP.gold && s.tally.saw('goldStamp', this.issue.date)) s.messages.notify(TEXT.daily.goldStamped, GOLD);
  }

  update(dt: number): void {
    const s = this.s;
    // only while they can read it, and could start one
    if (this.tellIn === Infinity || s.quests.active || s.halted || s.dialog.active || s.player.indoor || s.player.dead || s.life.downKind) return;
    this.tellIn -= dt;
    if (this.tellIn > 0) return;
    this.tellIn = Infinity;
    const left = this.issue.missions.filter((m) => this.stateOf(m.kind) === 'open').length;
    if (left) this.s.messages.notify(TEXT.daily.waiting(left), GOLD);
  }
}

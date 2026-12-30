import { TEXT } from '../data/text';
import { SaveSystem, emptyStats } from '../core/SaveSystem';
import type { SaveData } from '../core/SaveSystem';
import { DAY_CYCLE } from '../data/timeOfDay';
import type { Slot } from './Slot';
import { mayGoBy } from './Titles';
import type { SavedPlace } from './Whereabouts';

/** Seconds of quiet play between autosaves. */
const AUTOSAVE_EVERY = 25;

function placeOf(s: Slot): { place?: SavedPlace } {
  const place = s.whereabouts.now();
  return place ? { place } : {};
}

/** Starting, continuing and saving a game. */
export class Session {
  hasSave = SaveSystem.exists();
  /**
   * The menu offers only the shared world (the page a player opens): no playing alone,
   * no new game. False for a game with no page of its own (the server, tests) and for
   * automated runs of the page (`?solo=1`, set in `main.ts`).
   */
  sharedOnly = false;
  /**
   * Nothing is saved while this holds: a browser that has joined the shared world knows
   * nothing of this player yet, until the server's first snapshot tells what they have.
   * Saving before that would write an empty hero over their progress.
   */
  hold = false;
  private sinceSave = 0;

  constructor(private readonly s: Slot) {}

  newGame(): void {
    const s = this.s;
    SaveSystem.clear();
    s.quests.completed.clear();
    if (s.quests.active) s.quests.fail('');
    s.stats = emptyStats();
    s.flags = {};
    s.title = '';
    // on your own the world starts afresh too; a shared one goes on
    const g = s.g;
    if (g.solo === s) {
      g.time = 0;
      g.clock.set(DAY_CYCLE.startHour, true);
      g.clock.day = 0;
      g.resetWorld();
      g.city.reset();
    }
    s.reset();
    this.begin();
    // a phone has the GPS arrow and the ringing banner; the page would cover half its screen
    if (!s.input.touch) s.messages.page('player', TEXT.notice.welcome);
    s.messages.notify(
      s.input.touch ? TEXT.notice.helpTouch : TEXT.notice.helpKeys,
      '#28e0ff',
    );
  }

  continueGame(): void {
    const s = this.s;
    const save = SaveSystem.load();
    if (!save) {
      this.newGame();
      return;
    }
    const g = s.g;
    if (g.solo === s) {
      g.clock.set(save.hour ?? DAY_CYCLE.startHour, true);
      g.clock.day = save.day ?? 0;
      g.resetWorld();
    }
    s.reset();
    this.restore(save);
    s.audio.setMuted(save.muted);
    this.begin();
    s.messages.notify(TEXT.notice.restored, '#7ee081');
  }

  /** Give the (fresh) player what a save holds: money, missions done, flags, stats, their title, their cars, their home's safe, where they were. */
  restore(save: SaveData): void {
    const s = this.s;
    s.player.cash = Math.max(0, Math.round(save.cash));
    s.displayCash = s.player.cash;
    s.quests.completed = new Set(save.completedQuests.filter((q) => typeof q === 'string'));
    s.flags = save.flags;
    s.stats = save.stats;
    // only one they have
    s.title = save.title && mayGoBy(s.name, save.stats.seen.achievement, save.title) ? save.title : '';
    s.garage.restore(save.garage);
    s.home.restore(save.home);
    s.whereabouts.restore(save.place);
  }

  save(): void {
    if (this.hold) return;
    this.hasSave = SaveSystem.save(this.data());
    this.sinceSave = 0;
  }

  /** What this player has, as a save: kept in the browser, and by the game server for a player of the shared world. */
  data(): Omit<SaveData, 'version' | 'savedAt'> {
    const s = this.s;
    const p = s.player;
    const home = s.home.snapshot();
    return {
      cash: p.cash, completedQuests: [...s.quests.completed],
      flags: s.flags, stats: s.stats, hour: s.g.clock.hour, day: s.g.clock.day, muted: s.audio.muted, garage: s.garage.snapshot(),
      ...(home ? { home } : {}),
      ...(s.g.shared && s.name ? { name: s.name } : {}),
      ...(s.title ? { title: s.title } : {}),
      ...placeOf(s),
    };
  }

  /** Save now and then, never in the middle of a mission (the paper's are nearly always on, and start over) or a respawn. */
  update(dt: number): void {
    const s = this.s;
    this.sinceSave += dt;
    if (this.sinceSave > AUTOSAVE_EVERY && (!s.quests.active || s.quests.active.def.yields) && !s.life.downKind) this.save();
  }

  private begin(): void {
    const s = this.s;
    s.state = 'playing';
    s.mapOpen = false;
    s.photo.close();
    s.daily.enter();
    s.page.greet();
    s.audio.unlock();
    s.audio.uiSelect();
  }
}

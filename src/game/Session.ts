import { TEXT } from '../data/text';
import { SaveSystem, emptyStats } from '../core/SaveSystem';
import { DAY_CYCLE } from '../data/timeOfDay';
import type { Game } from '../Game';

/** Seconds of quiet play between autosaves. */
const AUTOSAVE_EVERY = 25;

/** Starting, continuing and saving a game. */
export class Session {
  hasSave = SaveSystem.exists();
  private sinceSave = 0;

  constructor(private readonly g: Game) {}

  newGame(): void {
    const g = this.g;
    SaveSystem.clear();
    g.quests.completed.clear();
    if (g.quests.active) g.quests.fail('');
    g.stats = emptyStats();
    g.flags = {};
    g.time = 0;
    g.clock.set(DAY_CYCLE.startHour, true);
    g.clock.day = 0;
    g.resetWorld();
    this.begin();
    // a phone has the GPS arrow and the ringing banner; the page would cover half its screen
    if (!g.input.touch) g.messages.page('player', TEXT.notice.welcome);
    g.messages.notify(
      g.input.touch ? TEXT.notice.helpTouch : TEXT.notice.helpKeys,
      '#28e0ff',
    );
  }

  continueGame(): void {
    const g = this.g;
    const save = SaveSystem.load();
    if (!save) {
      this.newGame();
      return;
    }
    g.clock.set(save.hour ?? DAY_CYCLE.startHour, true);
    g.clock.day = save.day ?? 0;
    g.resetWorld();
    const p = g.player;
    p.cash = save.cash;
    g.displayCash = p.cash;
    g.quests.completed = new Set(save.completedQuests);
    g.flags = save.flags;
    g.stats = save.stats;
    g.audio.setMuted(save.muted);
    g.garage.restore(save.garage);
    this.begin();
    g.messages.notify(TEXT.notice.restored, '#7ee081');
  }

  save(): void {
    const g = this.g;
    const p = g.player;
    this.hasSave = SaveSystem.save({
      cash: p.cash, completedQuests: [...g.quests.completed],
      flags: g.flags, stats: g.stats, hour: g.clock.hour, day: g.clock.day, muted: g.audio.muted, garage: g.garage.snapshot(),
    });
    this.sinceSave = 0;
  }

  /** Save now and then, never in the middle of a mission or a respawn. */
  update(dt: number): void {
    const g = this.g;
    this.sinceSave += dt;
    if (this.sinceSave > AUTOSAVE_EVERY && !g.quests.active && !g.life.downKind) this.save();
  }

  private begin(): void {
    const g = this.g;
    g.state = 'playing';
    g.mapOpen = false;
    g.audio.unlock();
    g.audio.uiSelect();
  }
}

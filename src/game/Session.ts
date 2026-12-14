import { SaveSystem, emptyStats } from '../core/SaveSystem';
import { TIME_PRESETS } from '../data/timeOfDay';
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
    g.timeIndex = 0;
    g.time = 0;
    g.resetWorld();
    this.begin();
    g.messages.page('player', 'New in Poligona. Somewhere a payphone is ringing — follow the pink GPS arrow and answer it.');
    g.messages.notify(
      g.input.touch
        ? '◀ ▶ steer · GAS / BRAKE · orange button: get out · tap the minimap: map'
        : 'WASD drive · Mouse looks · F in / out of cars · H horn · Tab map · V view',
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
    g.resetWorld();
    const p = g.player;
    p.cash = save.cash;
    g.displayCash = p.cash;
    g.quests.completed = new Set(save.completedQuests);
    g.flags = save.flags;
    g.stats = save.stats;
    g.timeIndex = Math.max(0, TIME_PRESETS.findIndex((t) => t.id === save.timeOfDay));
    g.audio.setMuted(save.muted);
    this.begin();
    g.messages.notify('Progress restored', '#7ee081');
  }

  save(): void {
    const g = this.g;
    const p = g.player;
    this.hasSave = SaveSystem.save({
      cash: p.cash, completedQuests: [...g.quests.completed],
      flags: g.flags, stats: g.stats, timeOfDay: g.timePreset.id, muted: g.audio.muted,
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

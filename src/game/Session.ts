import { SaveSystem, emptyStats } from '../core/SaveSystem';
import { clamp } from '../core/math';
import { TIME_PRESETS } from '../data/timeOfDay';
import { WEAPON_BY_ID } from '../data/weapons';
import { WORLD_CONFIG } from '../data/world';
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
    g.messages.page('player', 'New in Poligona. Somewhere a payphone is ringing — follow the pink GPS arrow and press F to answer.');
    const look = g.views.current.mouseLook;
    g.messages.notify(`WASD move · ${look ? 'Click, then mouse looks' : 'Mouse aim'} · Click fire · F enter cars · Tab map · V view`, '#28e0ff');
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
    p.weapons.clear();
    const basic = WORLD_CONFIG.startingWeapons[0]!.weapon;
    p.giveWeapon(basic, 0);
    for (const [id, ammo] of Object.entries(save.weapons)) {
      if (!WEAPON_BY_ID[id]) continue; // weapon removed from the registry since the save
      p.giveWeapon(id, 0);
      const slot = p.weapons.get(id);
      if (slot) {
        slot.mag = clamp(ammo.mag, 0, slot.def.magSize);
        slot.reserve = Math.max(0, ammo.reserve);
      }
    }
    p.select(basic);
    p.select(save.currentWeapon);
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
    const weapons: Record<string, { mag: number; reserve: number }> = {};
    for (const [id, s] of p.weapons) weapons[id] = { mag: s.mag, reserve: s.reserve };
    this.hasSave = SaveSystem.save({
      cash: p.cash, weapons, currentWeapon: p.current.def.id, completedQuests: [...g.quests.completed],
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

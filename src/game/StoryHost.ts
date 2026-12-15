import { TEXT } from '../data/text';
import type { EventBus, GameEvents } from '../core/EventBus';
import { hashStr } from '../core/math';
import { getCharacter } from '../data/characters';
import type { Action } from '../data/actions';
import { QUESTS } from '../data/quests';
import type { QuestDef } from '../data/quests';
import type { Game } from '../Game';
import type { DialogHost } from '../systems/DialogSystem';
import { QuestSystem } from '../systems/QuestSystem';
import type { QuestHost, TaggedState } from '../systems/QuestSystem';
import type { AnchorSpec, ResolvedAnchor } from '../world/WorldMap';
import { runAction } from './Actions';

/**
 * The bridge between the story systems and the live world. `QuestSystem` and
 * `DialogSystem` only ever see these two interfaces, which keeps them free of
 * DOM and Game imports (and unit-testable against a fake host).
 */
export class StoryHost implements QuestHost, DialogHost {
  /** Flags set during the current conversation (cleared when a new one starts). */
  private talkFlags: Record<string, string | number | boolean> = {};
  /** Quest a dialog agreed to; it starts once the dialog closes. */
  private pendingQuest = '';

  constructor(private readonly g: Game) {}

  get bus(): EventBus<GameEvents> {
    return this.g.bus;
  }

  // ------------------------------------------------------------- QuestHost
  resolveAnchor(spec: AnchorSpec): ResolvedAnchor {
    return this.g.world.resolveAnchor(spec);
  }
  wantedLevel(): number {
    return this.g.wanted.level;
  }
  questPlayer(): { x: number; y: number; speed: number; vehicleTag: string; vehicleType: string } {
    const v = this.g.player.vehicle;
    const b = v ?? this.g.player;
    return { x: b.x, y: b.y, speed: Math.hypot(b.vx, b.vy), vehicleTag: v ? v.tag : '', vehicleType: v ? v.def.id : '' };
  }
  tagged(tag: string): TaggedState {
    const g = this.g;
    if (tag) {
      for (const v of g.vehicles) if (v.tag === tag && v.alive && !v.brain) return { exists: true, alive: !v.wreck, x: v.x, y: v.y };
      for (const n of g.npcs) if (n.tag === tag && n.alive) return { exists: true, alive: true, x: n.x, y: n.y };
      for (const pk of g.pickups) if (pk.tag === tag && pk.active) return { exists: true, alive: true, x: pk.x, y: pk.y };
    }
    return { exists: false, alive: false, x: 0, y: 0 };
  }
  passengerTags(): string[] {
    return (this.g.player.vehicle?.passengers ?? []).filter((n) => n.alive).map((n) => n.tag);
  }
  claimPlayerVehicle(tag: string): void {
    const v = this.g.player.vehicle;
    if (v) {
      v.tag = tag;
      v.persistent = true;
    }
  }
  runAction(action: Action): void {
    runAction(this.g, action);
  }

  questEnded(def: QuestDef, result: 'completed' | 'failed', reward: number, reason: string): void {
    const g = this.g;
    this.releaseTagged(QuestSystem.tagsOf(def));
    if (!reason && result === 'failed') return; // silent reset (new game)
    const msg = g.messages;
    const story = !!g.quests.story(def.id);
    if (result === 'completed') {
      if (story) g.stats.missionsCompleted++;
      else g.stats.jobsCompleted++;
      g.addCash(reward);
      msg.showBanner(story ? TEXT.mission.passed : TEXT.mission.jobPassed, `${def.title}   +$${reward.toLocaleString('en-US')}`, '#7ee081', 5);
      g.audio.chime();
      msg.page(def.giver, def.completeText);
      if (g.quests.completed.size >= QUESTS.length && !g.flags.finished) {
        g.flags.finished = true;
        msg.page('player', TEXT.mission.allDone);
      }
    } else {
      msg.showBanner(story ? TEXT.mission.failed : TEXT.mission.jobFailed, reason, '#ff4d5e', 4.5);
      msg.page(getCharacter(def.giver).id, def.failText);
    }
    g.session.save();
  }

  /** A finished quest lets go of its cars, people and pickups. */
  private releaseTagged(tags: string[]): void {
    const g = this.g;
    for (const v of g.vehicles) {
      if (!tags.includes(v.tag)) continue;
      v.persistent = false;
      if (v.brain?.kind === 'pursuit') v.brain.state = v.brain.state === 'deployed' ? 'deployed' : 'leaving';
      v.tag = '';
    }
    for (const n of g.npcs) {
      if (!tags.includes(n.tag)) continue;
      if (n.vehicle) {
        n.vehicle.passengers = n.vehicle.passengers.filter((o) => o !== n);
        n.vehicle = null;
      }
      n.tag = '';
      n.brain = 'civilian';
      n.fading = true;
    }
    g.pickups = g.pickups.filter((pk) => !pk.tag || !tags.includes(pk.tag));
    g.intel = [];
  }

  // ------------------------------------------------------------ DialogHost
  /** A dialog agreed to `quest`: it starts once the conversation closes. */
  queueQuest(quest: string): void {
    this.pendingQuest = quest;
  }
  setTalkFlag(flag: string, value: string | number | boolean): void {
    this.talkFlags[flag] = value;
  }
  getFlag(flag: string): unknown {
    return this.talkFlags[flag] ?? this.g.flags[flag];
  }
  dialogBlip(speaker: string): void {
    this.g.audio.blip(0.75 + (hashStr(speaker) % 7) * 0.09);
  }
  dialogStarted(id: string): void {
    const g = this.g;
    this.talkFlags = {};
    g.messages.dismissPager();
    // a fresh call renegotiates from scratch
    for (const q of QUESTS) if (q.offer === id) g.quests.resetBonus(q.id);
    g.bus.emit('DIALOG_STARTED', { dialog: id });
  }
  pay(amount: number): boolean {
    const g = this.g;
    if (g.player.cash < amount) {
      g.audio.fail();
      return false;
    }
    g.addCash(-amount);
    g.audio.cash();
    return true;
  }
  dialogEnded(id: string, outcome: string): void {
    const g = this.g;
    g.bus.emit('DIALOG_ENDED', { dialog: id, outcome });
    if (!this.pendingQuest) return;
    const q = this.pendingQuest;
    this.pendingQuest = '';
    if (g.quests.start(q)) {
      const def = g.quests.byId(q)!;
      g.messages.showBanner(def.title.toUpperCase(), def.tagline, getCharacter(def.giver).color, 4.6);
      g.audio.missionStart();
      g.gps.waypoint = null;
      g.gps.reroute();
    }
  }
}

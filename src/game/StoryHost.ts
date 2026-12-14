import type { EventBus, GameEvents } from '../core/EventBus';
import { hashStr } from '../core/math';
import { getCharacter } from '../data/characters';
import type { DialogEffect } from '../data/dialogs';
import { QUESTS } from '../data/quests';
import type { QuestAction, QuestDef } from '../data/quests';
import { getWeapon } from '../data/weapons';
import type { Game } from '../Game';
import type { DialogHost } from '../systems/DialogSystem';
import { QuestSystem } from '../systems/QuestSystem';
import type { QuestHost, TaggedState } from '../systems/QuestSystem';
import type { AnchorSpec, ResolvedAnchor } from '../world/WorldMap';
import { QUEST_ACTIONS } from './QuestActions';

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
      for (const v of g.vehicles) if (v.tag === tag && v.alive && !v.brain) return { exists: true, alive: !v.wreck, x: v.x, y: v.y, hostile: false };
      for (const n of g.npcs) if (n.tag === tag && n.alive) return { exists: true, alive: !n.dead, x: n.x, y: n.y, hostile: n.hostile };
      for (const pk of g.pickups) if (pk.tag === tag && pk.active) return { exists: true, alive: true, x: pk.x, y: pk.y, hostile: false };
    }
    return { exists: false, alive: false, x: 0, y: 0, hostile: false };
  }
  aliveTargets(tags: string[]): { x: number; y: number }[] {
    return this.g.npcs.filter((n) => n.alive && !n.dead && n.tag !== '' && tags.includes(n.tag));
  }
  passengerTags(): string[] {
    return (this.g.player.vehicle?.passengers ?? []).filter((n) => n.alive && !n.dead).map((n) => n.tag);
  }
  claimPlayerVehicle(tag: string): void {
    const v = this.g.player.vehicle;
    if (v) {
      v.tag = tag;
      v.persistent = true;
    }
  }
  runQuestAction(action: QuestAction, quest: QuestDef): void {
    QUEST_ACTIONS[action.do](this.g, action as never, quest);
  }

  questEnded(def: QuestDef, result: 'completed' | 'failed', reward: number, reason: string): void {
    const g = this.g;
    this.releaseTagged(QuestSystem.tagsOf(def), result);
    if (!reason && result === 'failed') return; // silent reset (new game)
    const msg = g.messages;
    if (result === 'completed') {
      g.stats.missionsCompleted++;
      g.addCash(reward);
      if (def.rewardWeapon) {
        const fresh = g.player.giveWeapon(def.rewardWeapon.weapon, def.rewardWeapon.ammo);
        msg.notify(`${getWeapon(def.rewardWeapon.weapon).name} ${fresh ? 'unlocked' : 'ammo'}`, '#ffc233');
      }
      msg.showBanner('MISSION PASSED', `${def.title}   +$${reward.toLocaleString('en-US')}`, '#7ee081', 5);
      g.audio.chime();
      msg.page(def.giver, def.completeText);
      if (g.quests.completed.size >= QUESTS.length && !g.flags.finished) {
        g.flags.finished = true;
        msg.page('player', 'Every phone in Poligona has gone quiet. The district is yours — any payphone will replay its job.');
      }
    } else {
      msg.showBanner('MISSION FAILED', reason, '#ff4d5e', 4.5);
      msg.page(getCharacter(def.giver).id, def.failText);
    }
    g.session.save();
  }

  /** A finished quest lets go of its cars, people and pickups. */
  private releaseTagged(tags: string[], result: 'completed' | 'failed'): void {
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
      if (!n.hostile) {
        n.brain = 'civilian';
        n.fading = true;
      } else if (result === 'failed') n.fading = true;
    }
    g.pickups = g.pickups.filter((pk) => !pk.tag || !tags.includes(pk.tag));
    g.intel = [];
  }

  // ------------------------------------------------------------ DialogHost
  applyDialogEffect(fx: DialogEffect): void {
    const g = this.g;
    switch (fx.type) {
      case 'startQuest':
        this.pendingQuest = fx.quest;
        break;
      case 'bonus':
        g.quests.setBonus(fx.quest, fx.mult);
        g.messages.notify(`Payout +${Math.round((fx.mult - 1) * 100)}%`, '#7ee081');
        break;
      case 'intel': {
        const a = g.world.resolveAnchor(fx.at);
        g.intel.push({ x: a.x, y: a.y, label: fx.label });
        g.messages.notify(`Map updated: ${fx.label}`, '#28e0ff');
        break;
      }
      case 'cash':
        g.addCash(fx.amount);
        break;
      case 'setFlag':
        this.talkFlags[fx.flag] = fx.value;
        break;
      case 'action':
        this.runQuestAction(fx.action, g.quests.active?.def ?? QUESTS[0]!);
        break;
      case 'outcome':
        break;
    }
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
    g.player.wantFire = false;
    g.bus.emit('DIALOG_STARTED', { dialog: id });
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

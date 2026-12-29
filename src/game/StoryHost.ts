import { TEXT } from '../data/text';
import type { EventBus, GameEvents } from '../core/EventBus';
import { M, hashStr } from '../core/math';
import { heightOf } from '../entities/flight';
import { ART } from '../data/art';
import { getCharacter } from '../data/characters';
import type { DialogChoice } from '../data/dialogs';
import { priceToday } from '../systems/offers';
import type { Action } from '../data/actions';
import { QUESTS, QUEST_TUNING } from '../data/quests';
import type { QuestDef, VehicleClass } from '../data/quests';
import { vehicleProfile } from '../data/vehicleProfile';
import type { VehicleDef } from '../data/vehicles';
import type { PhotoCamera } from '../core/EventBus';
import { letGoPerson, ownedBy } from '../entities/ownership';
import { makeBrain } from '../entities/Vehicle';
import type { Vehicle } from '../entities/Vehicle';
import { jetOf, wetness } from '../systems/Hoses';
import type { Slot } from './Slot';
import type { DialogHost } from '../systems/DialogSystem';
import { QuestSystem } from '../systems/QuestSystem';
import type { QuestHost, TaggedState } from '../systems/QuestSystem';
import type { AnchorSpec, ResolvedAnchor } from '../world/WorldMap';
import { remembering, remembers } from '../systems/quest/memory';
import { runAction, stepOut } from './Actions';

/** The save's flag that holds what the player did before (`systems/quest/memory.ts`). */
const MEMORY = 'questMemory';

/** What kind of thing a vehicle is, for a step that asks to be driven in one (`by`). */
export const vehicleClass = (def: VehicleDef): VehicleClass => vehicleProfile(def).questClass;

/** What a browser that must not look for a place says of it: the game server's answer is the one shown. */
const NOWHERE: ResolvedAnchor = { x: 0, y: 0, angle: 0, label: '' };

/**
 * The bridge between one player's story systems and the live world. `QuestSystem` and
 * `DialogSystem` only ever see these two interfaces, which keeps them free of
 * DOM and Game imports (and unit-testable against a fake host).
 */
export class StoryHost implements QuestHost, DialogHost {
  /** Flags set during the current conversation (cleared when a new one starts). */
  private talkFlags: Record<string, string | number | boolean> = {};
  /** Quest a dialog agreed to; it starts once the dialog closes. */
  private pendingQuest = '';

  constructor(private readonly s: Slot) {}

  get bus(): EventBus<GameEvents> {
    return this.s.bus;
  }

  // ------------------------------------------------------------- QuestHost
  resolveAnchor(spec: AnchorSpec): ResolvedAnchor {
    // a browser of the shared world holds only part of the map: where a place of the story is, the
    // game server says (`ActiveQuest.told`), and nothing is looked for by name here
    if (this.s.g.shared && this.s.g.world.partial) return NOWHERE;
    return this.s.g.world.resolveAnchor(spec);
  }
  wantedLevel(): number {
    return this.s.wanted.level;
  }
  questPlayer(): { x: number; y: number; speed: number; vehicleTag: string; vehicleType: string; vehicleClass: VehicleClass | ''; inVehicle: boolean; look: number; height: number; siren: boolean } {
    // where they are is where the car is, whoever drives it; what car they have is the one they drive
    const b = this.s.player.vehicle ?? this.s.player;
    const v = this.s.driving;
    return {
      x: b.x, y: b.y, speed: Math.hypot(b.vx, b.vy), vehicleTag: v ? v.tag : '', vehicleType: v ? v.def.id : '',
      vehicleClass: v ? vehicleClass(v.def) : '', inVehicle: !!this.s.player.vehicle, look: this.s.player.lookYaw,
      height: this.s.player.vehicle ? heightOf(this.s.player.vehicle) / M : 0,
      siren: !!v?.sirenOn,
    };
  }
  inPicture(camera: PhotoCamera, x: number, y: number, reach: number): boolean {
    return this.s.sightseeing.inPicture(camera, x, y, { reach, aside: QUEST_TUNING.photo.aside });
  }
  tagged(tag: string): TaggedState {
    const s = this.s;
    if (tag) {
      // only this player's: another player on the same quest has things of the same tags
      // a car the quest sent driving (`drive`) is still its own; a crew's tailing cars are not
      for (const v of s.g.vehicles) {
        if (v.tag !== tag || !ownedBy(v, s) || !v.alive || (v.brain && v.brain.kind !== 'errand')) continue;
        return {
          exists: true, alive: !v.wreck, x: v.x, y: v.y, byPlayer: v.driver === 'player', errand: v.brain?.kind === 'errand' && v.driver === 'ai',
          burning: v.onFire, spent: v.health <= 0, carried: this.carried(v),
        };
      }
      for (const n of s.g.npcs) if (n.tag === tag && ownedBy(n, s) && n.alive) return { exists: true, alive: true, x: n.x, y: n.y };
      for (const pk of s.g.pickups) if (pk.tag === tag && ownedBy(pk, s) && pk.active) return { exists: true, alive: true, x: pk.x, y: pk.y };
    }
    return { exists: false, alive: false, x: 0, y: 0 };
  }
  everyTagged(tag: string): TaggedState[] {
    const s = this.s;
    if (!tag) return [];
    const out: TaggedState[] = s.g.pickups.flatMap((pk) => (pk.tag === tag && ownedBy(pk, s) && pk.active ? [{ exists: true, alive: true, x: pk.x, y: pk.y }] : []));
    for (const n of s.g.npcs) if (n.tag === tag && ownedBy(n, s) && n.alive) out.push({ exists: true, alive: true, x: n.x, y: n.y, aboard: !!n.vehicle && n.vehicle === s.driving });
    return out;
  }
  /** Whether the truck this player drives has `v` on its crane or its bed. */
  private carried(v: Vehicle): TaggedState['carried'] {
    const truck = this.s.driving;
    if (!truck || !v.towedById || v.towedById !== truck.id) return undefined;
    return this.s.g.hitches.aboard(truck, v) ? 'aboard' : 'lifting';
  }
  sprays(x: number, y: number, r: number): boolean {
    const v = this.s.driving;
    return !!v?.hose?.on && wetness(jetOf(this.s.g, v), x, y, r) > 0;
  }
  remembers(key: string): boolean {
    return remembers(this.s.flags[MEMORY], key);
  }
  remember(id: string, ending: string): void {
    this.s.flags[MEMORY] = remembering(this.s.flags[MEMORY], id, ending);
  }
  passengerTags(): string[] {
    return (this.s.driving?.passengers ?? []).filter((n) => n.alive).map((n) => n.tag);
  }
  claimPlayerVehicle(tag: string): void {
    const v = this.s.driving;
    if (v) {
      v.tag = tag;
      v.owner = this.s.id;
      v.persistent = true;
    }
  }
  runAction(action: Action): void {
    runAction(this.s, action);
  }

  questEnded(def: QuestDef, result: 'completed' | 'failed', reward: number, reason: string, said: string): void {
    const s = this.s;
    this.releaseTagged(QuestSystem.tagsOf(def));
    if (!reason && result === 'failed') return; // silent reset (new game)
    const msg = s.messages;
    const told = s.quests.story(def.id);
    const story = !!told;
    if (result === 'completed') {
      s.tally.add(story ? 'missions' : 'jobs');
      s.addCash(reward);
      msg.showBanner(story ? TEXT.mission.passed : TEXT.mission.jobPassed, `${def.title}   +$${reward.toLocaleString('en-US')}`, '#7ee081', told?.finale ? ART.finale : 5, '', told?.finale ? { art: told.finale, show: 'card' } : undefined);
      s.audio.chime();
      msg.page(def.giver, said);
      if (s.quests.stories.every((q) => s.quests.completed.has(q.id)) && !s.flags.finished) {
        s.flags.finished = true;
        msg.page('player', TEXT.mission.allDone);
      }
    } else {
      msg.showBanner(story ? TEXT.mission.failed : TEXT.mission.jobFailed, reason, '#ff4d5e', 4.5);
      msg.page(getCharacter(def.giver).id, said);
    }
    s.session.save();
  }

  /**
   * A finished quest lets go of its cars, people and pickups (this player's: another's may share
   * the tags). A car only loses its tag: its `owner` stays until they leave or start anew.
   */
  private releaseTagged(tags: string[]): void {
    const s = this.s;
    for (const v of s.g.vehicles) {
      if (!ownedBy(v, s) || !tags.includes(v.tag)) continue;
      v.persistent = false;
      if (v.brain?.kind === 'pursuit') v.brain.state = v.brain.state === 'deployed' ? 'deployed' : 'leaving';
      // a car the quest sent somewhere joins the traffic
      if (v.brain?.kind === 'errand') v.brain = makeBrain('traffic');
      v.tag = '';
    }
    for (const n of s.g.npcs) {
      if (!ownedBy(n, s) || !tags.includes(n.tag)) continue;
      stepOut(s.g, n);
      letGoPerson(n);
    }
    s.g.pickups = s.g.pickups.filter((pk) => !ownedBy(pk, s) || !pk.tag || !tags.includes(pk.tag));
    s.intel = [];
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
    return this.talkFlags[flag] ?? this.s.flags[flag];
  }
  dialogBlip(speaker: string): void {
    this.s.audio.blip(0.75 + (hashStr(speaker) % 7) * 0.09);
  }
  dialogStarted(id: string): void {
    const s = this.s;
    this.talkFlags = {};
    s.messages.dismissPager();
    // a fresh call renegotiates from scratch
    for (const q of QUESTS) if (q.offer === id) s.quests.resetBonus(q.id);
    s.bus.emit('DIALOG_STARTED', { dialog: id });
  }
  owns(item: string): boolean {
    return this.s.inventory.full(item);
  }
  priceOf(c: DialogChoice): number {
    return priceToday(c, this.s.g.clock.day);
  }
  sold(c: DialogChoice): void {
    if (c.market) this.s.indoors.boughtFood();
  }
  pay(amount: number): boolean {
    const s = this.s;
    if (s.player.cash < amount) {
      s.audio.fail();
      return false;
    }
    s.addCash(-amount);
    s.audio.cash();
    return true;
  }
  dialogEnded(id: string, outcome: string): void {
    const s = this.s;
    s.bus.emit('DIALOG_ENDED', { dialog: id, outcome });
    if (!this.pendingQuest) return;
    const q = this.pendingQuest;
    this.pendingQuest = '';
    this.begin(q);
  }

  /** Start a quest that can be started (`QuestSystem.start`), with its banner, its sound and the GPS on it. `led`: it starts by itself, so the point the player marked on the map stays. */
  begin(id: string, led = false): boolean {
    const s = this.s;
    if (!s.quests.start(id)) return false;
    const def = s.quests.byId(id)!;
    const cover = s.quests.story(id)?.cover;
    s.messages.showBanner(def.title.toUpperCase(), def.tagline, getCharacter(def.giver).color, cover ? ART.cover : 4.6, '', cover ? { art: cover, show: 'cover' } : undefined);
    s.audio.missionStart();
    if (!led) s.gps.waypoint = null;
    s.gps.reroute();
    return true;
  }
}

import { TEXT } from '../src/data/text';
import { JOB_TEMPLATES } from '../src/data/jobs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import type { GameEvents } from '../src/core/EventBus';
import { CHARACTER_BY_ID } from '../src/data/characters';
import { DIALOGS, DIALOG_BY_ID } from '../src/data/dialogs';
import type { Action } from '../src/data/actions';
import type { DialogTree } from '../src/data/dialogs';
import { NPC_BY_ID } from '../src/data/npcs';
import { QUESTS, QUEST_MEMORY, QUEST_TUNING } from '../src/data/quests';
import type { QuestDef, StoryQuestDef } from '../src/data/quests';
import { VEHICLE_BY_ID, VEHICLES } from '../src/data/vehicles';
import { PICKUP_BY_ID, WORLD_CONFIG } from '../src/data/world';
import type { Vehicle } from '../src/entities/Vehicle';
import { ACTIONS } from '../src/game/Actions';
import { DialogSystem } from '../src/systems/DialogSystem';
import type { DialogHost } from '../src/systems/DialogSystem';
import { QuestSystem, STEP_HANDLERS, boothsOn, storyOn } from '../src/systems/QuestSystem';
import { BOOTH, BOOTHS, BOOTH_BY_ID } from '../src/data/booths';
import type { BoothDef } from '../src/data/booths';
import { questProblems } from '../src/systems/quest/check';
import { recallSets, remembering, remembers } from '../src/systems/quest/memory';
import { questWays } from '../src/systems/quest/ways';
import { EXAMPLES } from '../scripts/writers/daily/examples';
import { AIRPORTS } from '../src/data/airports';
import mapArea from '../src/data/mapArea.json';
import { project, projectBBox } from '../src/world/GeoProjection';
import type { QuestHost, TaggedState } from '../src/systems/QuestSystem';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';
import type { AnchorSpec, ResolvedAnchor } from '../src/world/WorldMap';

const M = 14;
const at = (u: number, v: number): AnchorSpec => ({ kind: 'rel', u, v });
const fakeVehicle = (tag: string, type: string): Vehicle => ({ tag, def: { id: type }, persistent: false }) as unknown as Vehicle;

/** Minimal world: anchors map `rel` (u, v) to (u, v) × 1000 px. */
class FakeHost implements QuestHost {
  bus = new EventBus<GameEvents>();
  player = { x: 0, y: 0, speed: 0, vehicleTag: '', vehicleType: '', look: 0, height: 0 };
  wanted = 0;
  actions: Action[] = [];
  entities = new Map<string, TaggedState>();
  passengers: string[] = [];
  ended: { id: string; result: string; reward: number; reason: string }[] = [];
  events: string[] = [];

  constructor() {
    for (const e of ['QUEST_STARTED', 'QUEST_STEP_DONE', 'QUEST_COMPLETED', 'QUEST_FAILED'] as const) {
      this.bus.on(e, () => this.events.push(e));
    }
  }
  resolveAnchor(spec: AnchorSpec): ResolvedAnchor {
    if (spec.kind !== 'rel') throw new Error('fake host only resolves rel anchors');
    return { x: spec.u * 1000, y: spec.v * 1000, angle: 0, label: 'Test Street' };
  }
  runAction(action: Action): void {
    this.actions.push(action);
    if (action.do === 'note') this.quests?.note(action.fact);
  }
  questPlayer(): typeof this.player {
    return this.player;
  }
  /** Where the water of what the player drives falls (px), when it falls anywhere. */
  water: { x: number; y: number } | null = null;
  sprays(x: number, y: number, r: number): boolean {
    return !!this.water && Math.hypot(this.water.x - x, this.water.y - y) <= r;
  }
  wantedLevel(): number {
    return this.wanted;
  }
  tagged(tag: string): TaggedState {
    return this.entities.get(tag) ?? { exists: false, alive: false, x: 0, y: 0 };
  }
  /** What the save remembers (`recalls`). */
  memory = '';
  remembers(key: string): boolean {
    return remembers(this.memory, key);
  }
  remember(id: string, ending: string): void {
    this.memory = remembering(this.memory, id, ending);
  }
  /** Things lying about, by tag (`COLLECT`). */
  things = new Map<string, { x: number; y: number }[]>();
  everyTagged(tag: string): TaggedState[] {
    return (this.things.get(tag) ?? []).map((t) => ({ exists: true, alive: true, ...t }));
  }
  passengerTags(): string[] {
    return this.passengers;
  }
  claimPlayerVehicle(tag: string): void {
    this.player.vehicleTag = tag;
  }
  /** The pictures taken see whatever stands within `seen` px of the camera. */
  seen = 0;
  inPicture(camera: { x: number; y: number }, x: number, y: number): boolean {
    return Math.hypot(camera.x - x, camera.y - y) <= this.seen;
  }
  questEnded(quest: QuestDef, result: 'completed' | 'failed', reward: number, reason: string, said: string): void {
    this.ended.push({ id: quest.id, result, reward, reason });
    this.said = said;
  }
  /** The giver's last words of the quest that ended last. */
  said = '';
  /** Runs a `note` as the game does (the other verbs are only kept in `actions`). */
  quests: QuestSystem | null = null;
  moveTo(u: number, v: number): void {
    this.player.x = u * 1000;
    this.player.y = v * 1000;
  }
}

function quest(id: string, steps: QuestDef['steps'], extra: Partial<StoryQuestDef> = {}): StoryQuestDef {
  return {
    id, title: id, tagline: '', giver: 'andy', booth: BOOTHS[0]!.id, requires: [], reward: 1000, offer: 'offer',
    steps, completeText: 'done', failText: 'failed', ...extra,
  };
}

describe('QuestSystem state machine', () => {
  let host: FakeHost;
  beforeEach(() => {
    host = new FakeHost();
  });
  const tick = (qs: QuestSystem, n = 1, dt = 1 / 60): void => {
    for (let i = 0; i < n; i++) qs.update(dt);
  };

  it('starts a quest, runs onStart actions and reports the objective', () => {
    const qs = new QuestSystem(host, [
      quest('q', [{ type: 'GO_TO_LOCATION', at: at(1, 0), radius: 5, text: 'Go to {place}', onStart: [{ do: 'message', from: 'andy', text: 'hi' }] }]),
    ]);
    expect(qs.isAvailable('q')).toBe(true);
    expect(qs.start('q')).toBe(true);
    expect(qs.start('q')).toBe(false); // already running
    expect(host.events).toEqual(['QUEST_STARTED']);
    expect(host.actions).toEqual([{ do: 'message', from: 'andy', text: 'hi' }]);
    expect(qs.objectiveText()).toBe('Go to Test Street');
    expect(qs.marker()).toEqual({ x: 1000, y: 0, radius: 5 * M, kind: 'place' });
    expect(qs.isAvailable('q')).toBe(false);
  });

  it('a step for one certain vehicle leads to it first, tells who sits elsewhere, and ends the quest when it is gone', () => {
    const qs = new QuestSystem(host, [quest('q', [{ type: 'GO_TO_LOCATION', at: at(2, 0), radius: 5, inVehicle: 'bus', siren: true, text: 'a' }])]);
    host.entities.set('bus', { exists: true, alive: true, x: 700, y: 0 });
    qs.start('q');
    tick(qs);
    expect(qs.marker()).toMatchObject({ x: 700, y: 0, kind: 'vehicle' });
    expect(qs.active!.hint).toBe(TEXT.mission.hints.rightCar);
    // at its wheel the arrow leads on; the siren is asked for there
    host.player.vehicleTag = 'bus';
    host.moveTo(2, 0);
    tick(qs);
    expect(qs.marker()).toMatchObject({ x: 2000, y: 0 });
    expect(qs.active!.hint).toBe(TEXT.mission.hints.siren);
    host.player.vehicleTag = '';
    host.entities.delete('bus');
    tick(qs);
    expect(host.ended[0]).toMatchObject({ result: 'failed' });
  });

  it('the speed limit of a step for one vehicle holds only at its wheel', () => {
    const qs = new QuestSystem(host, [quest('q', [{ type: 'GO_TO_LOCATION', at: at(2, 0), radius: 5, inVehicle: 'learner', maxKmh: 30, text: 'a' }])]);
    host.entities.set('learner', { exists: true, alive: true, x: 700, y: 0 });
    qs.start('q');
    host.player.speed = 20 * M;
    tick(qs, 1200);
    expect(qs.active, 'on the way to it').not.toBeNull();
    host.player.vehicleTag = 'learner';
    tick(qs, 1200);
    expect(host.ended[0]).toMatchObject({ result: 'failed' });
  });

  it('a car brought on a truck and lost on the way ends the quest', () => {
    const qs = new QuestSystem(host, [quest('q', [{ type: 'DELIVER_VEHICLE', at: at(2, 0), radius: 10, tag: 'golf', inVehicle: 'tow', text: 'a' }])]);
    host.entities.set('tow', { exists: true, alive: true, x: 0, y: 0 });
    host.entities.set('golf', { exists: true, alive: true, x: 0, y: 0, carried: 'aboard' });
    host.player.vehicleTag = 'tow';
    qs.start('q');
    tick(qs);
    expect(qs.active).not.toBeNull();
    host.entities.delete('golf');
    tick(qs);
    expect(host.ended[0]).toMatchObject({ result: 'failed' });
  });

  it('SPRAY counts only the seconds its water falls on the place, from the vehicle it is for', () => {
    const qs = new QuestSystem(host, [quest('q', [{ type: 'SPRAY', at: at(1, 0), seconds: 1, inVehicle: 'engine', text: 'a' }])]);
    host.entities.set('engine', { exists: true, alive: true, x: 900, y: 0 });
    qs.start('q');
    host.moveTo(1, 0);
    host.water = { x: 1000, y: 0 };
    tick(qs, 120);
    expect(qs.active, 'not at the wheel').not.toBeNull();
    host.player.vehicleTag = 'engine';
    host.water = { x: 1000 + 10 * M, y: 0 };
    tick(qs, 120);
    expect(qs.active, 'the water falls beside it').not.toBeNull();
    host.water = { x: 1000, y: 0 };
    tick(qs, 120);
    expect(host.ended[0]).toMatchObject({ result: 'completed' });
  });

  it('GO_TO_LOCATION completes inside the radius and honours vehicle / wanted conditions', () => {
    const qs = new QuestSystem(host, [
      quest('q', [
        { type: 'GO_TO_LOCATION', at: at(1, 0), radius: 5, text: 'a' },
        { type: 'GO_TO_LOCATION', at: at(2, 0), radius: 5, inVehicle: 'cab', maxWanted: 0, text: 'b' },
      ]),
    ]);
    host.entities.set('cab', { exists: true, alive: true, x: 1000, y: 0 });
    qs.start('q');
    host.player.x = 1000 - 6 * M;
    tick(qs);
    expect(qs.active!.index).toBe(0); // 6 m away: not yet
    host.player.x = 1000 - 4 * M;
    tick(qs);
    expect(qs.active!.index).toBe(1);

    host.moveTo(2, 0);
    tick(qs);
    expect(qs.active!.index).toBe(1);
    expect(qs.active!.hint).toBe(TEXT.mission.hints.rightCar);
    host.player.vehicleTag = 'cab';
    host.wanted = 2;
    tick(qs);
    expect(qs.active!.hint).toBe(TEXT.mission.hints.loseCops);
    host.wanted = 0;
    tick(qs);
    expect(qs.active).toBeNull();
    expect(host.ended).toEqual([{ id: 'q', result: 'completed', reward: 1000, reason: '' }]);
  });

  it('STEAL_VEHICLE reacts to VEHICLE_ENTERED by tag or by vehicle type', () => {
    const qs = new QuestSystem(host, [
      quest('q', [
        { type: 'STEAL_VEHICLE', tag: 'coupe', at: at(1, 1), text: 'steal it', onDone: [{ do: 'setWanted', level: 2 }] },
        { type: 'STEAL_VEHICLE', tag: 'cab', vehicleType: 'taxi', text: 'any taxi' },
        { type: 'LOSE_WANTED_LEVEL', text: 'lose them' },
      ]),
    ]);
    qs.start('q');
    host.entities.set('coupe', { exists: true, alive: true, x: 40, y: 50 });
    expect(qs.marker()).toEqual({ x: 40, y: 50, radius: 0, kind: 'vehicle' });
    host.bus.emit('VEHICLE_ENTERED', { vehicle: fakeVehicle('', 'sedan'), stolen: true });
    tick(qs);
    expect(qs.active!.index).toBe(0); // wrong car
    host.bus.emit('VEHICLE_ENTERED', { vehicle: fakeVehicle('coupe', 'coupe'), stolen: true });
    tick(qs);
    expect(qs.active!.index).toBe(1);
    expect(host.actions).toContainEqual({ do: 'setWanted', level: 2 });

    const taxi = fakeVehicle('', 'taxi');
    host.bus.emit('VEHICLE_ENTERED', { vehicle: taxi, stolen: true });
    expect(taxi.tag).toBe('cab'); // the hijacked taxi becomes the mission vehicle
    expect(taxi.persistent).toBe(true);
    host.wanted = 2;
    tick(qs);
    expect(qs.active!.index).toBe(2);
  });

  it('STEAL_VEHICLE also accepts a matching car the player is already driving', () => {
    const qs = new QuestSystem(host, [quest('q', [{ type: 'STEAL_VEHICLE', tag: 'cab', vehicleType: 'taxi', text: 't' }, { type: 'SURVIVE_TIMER', seconds: 5, text: 's' }])]);
    host.player.vehicleType = 'taxi';
    qs.start('q');
    tick(qs);
    expect(qs.active!.index).toBe(1);
    expect(host.player.vehicleTag).toBe('cab');
  });

  it('LOSE_WANTED_LEVEL waits for the stars to clear', () => {
    const qs = new QuestSystem(host, [quest('q', [{ type: 'LOSE_WANTED_LEVEL', text: 'lose' }, { type: 'SURVIVE_TIMER', seconds: 9, text: 's' }])]);
    host.wanted = 3;
    qs.start('q');
    tick(qs, 30);
    expect(qs.active!.index).toBe(0);
    expect(qs.marker()).toBeNull();
    host.bus.emit('WANTED_CHANGED', { level: 2, previous: 3 });
    tick(qs);
    expect(qs.active!.index).toBe(0);
    host.wanted = 0;
    host.bus.emit('WANTED_CHANGED', { level: 0, previous: 2 });
    tick(qs);
    expect(qs.active!.index).toBe(1);
  });

  it('SURVIVE_TIMER counts down in fixed steps and can end early when the heat is gone', () => {
    const qs = new QuestSystem(host, [
      quest('q', [
        { type: 'SURVIVE_TIMER', seconds: 2, text: 'Hold on — {time}' },
        { type: 'SURVIVE_TIMER', seconds: 45, orWantedCleared: true, text: 'Raid — {time}' },
      ]),
    ]);
    host.wanted = 3;
    qs.start('q');
    expect(qs.objectiveText()).toBe('Hold on — 0:02');
    tick(qs, 62); // just over one second of fixed steps
    expect(qs.objectiveText()).toBe('Hold on — 0:01');
    expect(qs.active!.index).toBe(0);
    tick(qs, 61);
    expect(qs.active!.index).toBe(1);
    expect(qs.objectiveText()).toBe('Raid — 0:45');
    tick(qs, 60 * 5);
    expect(qs.active!.index).toBe(1); // still wanted, 40 s left
    host.wanted = 0;
    tick(qs);
    expect(qs.active).toBeNull(); // lost the cops: no need to wait out the clock
  });

  it('DELIVER_VEHICLE needs the right car, the passenger, low heat and a stop', () => {
    const qs = new QuestSystem(host, [
      quest('q', [{ type: 'DELIVER_VEHICLE', tag: 'cab', withNpc: 'courier', at: at(3, 0), radius: 8, maxWanted: 0, text: 'Drop at {place}' }]),
    ]);
    qs.start('q');
    host.entities.set('cab', { exists: true, alive: true, x: 10, y: 20 });
    expect(qs.marker()).toEqual({ x: 10, y: 20, radius: 0, kind: 'vehicle' }); // on foot: go back to the car
    host.moveTo(3, 0);
    tick(qs);
    expect(qs.active!.hint).toBe(TEXT.mission.hints.bringCar);
    host.player.vehicleTag = 'cab';
    expect(qs.marker()).toEqual({ x: 3000, y: 0, radius: 8 * M, kind: 'place' });
    tick(qs);
    expect(qs.active!.hint).toBe(TEXT.mission.hints.passenger);
    host.passengers = ['courier'];
    host.wanted = 1;
    tick(qs);
    expect(qs.active!.hint).toBe(TEXT.mission.hints.loseCops);
    host.wanted = 0;
    host.player.speed = 12 * M;
    tick(qs);
    expect(qs.active!.hint).toBe(TEXT.mission.hints.stop);
    host.player.speed = 1 * M;
    tick(qs);
    expect(qs.active).toBeNull();
  });

  it('DELIVER_VEHICLE also counts when you got out of the car in the spot, the passenger with you', () => {
    const qs = new QuestSystem(host, [
      quest('q', [{ type: 'DELIVER_VEHICLE', tag: 'cab', withNpc: 'courier', at: at(3, 0), radius: 8, text: 'Drop at {place}' }]),
    ]);
    qs.start('q');
    host.moveTo(3, 0);
    // the car is still down the road: walking there is not a delivery
    host.entities.set('cab', { exists: true, alive: true, x: 3000 + 20 * M, y: 0 });
    host.entities.set('courier', { exists: true, alive: true, x: 3000 + 2 * M, y: 0 });
    tick(qs);
    expect(qs.active!.hint).toBe(TEXT.mission.hints.bringCar);
    // parked in the spot, but the passenger is lost somewhere
    host.entities.set('cab', { exists: true, alive: true, x: 3000 + 3 * M, y: 0 });
    host.entities.set('courier', { exists: true, alive: true, x: 0, y: 0 });
    tick(qs);
    expect(qs.active!.hint).toBe(TEXT.mission.hints.passenger);
    // he climbed out beside you
    host.entities.set('courier', { exists: true, alive: true, x: 3000 + 2 * M, y: 0 });
    tick(qs);
    expect(qs.active).toBeNull();
    expect(host.ended[0]!.result).toBe('completed');
  });

  it('TALK_TO_NPC offers the dialog for the tagged NPC and advances when it ends', () => {
    const qs = new QuestSystem(host, [
      quest('q', [{ type: 'TALK_TO_NPC', tag: 'kiro', dialog: 'confront', text: 'talk', onDone: [{ do: 'dismiss', tag: 'kiro' }] }, { type: 'SURVIVE_TIMER', seconds: 30, text: 'wait' }]),
    ]);
    host.entities.set('kiro', { exists: true, alive: true, x: 70, y: 80 });
    qs.start('q');
    expect(qs.dialogFor('kiro')).toBe('confront');
    expect(qs.dialogFor('someone-else')).toBeNull();
    expect(qs.marker()).toEqual({ x: 70, y: 80, radius: 0, kind: 'person' });
    host.bus.emit('DIALOG_ENDED', { dialog: 'unrelated', outcome: '' });
    tick(qs);
    expect(qs.active!.index).toBe(0);
    host.bus.emit('DIALOG_ENDED', { dialog: 'confront', outcome: 'negotiated' });
    tick(qs);
    expect(qs.active!.index).toBe(1);
    expect(host.actions).toContainEqual({ do: 'dismiss', tag: 'kiro' });
    expect(qs.dialogFor('kiro')).toBeNull();
  });

  it('TALK_TO_NPC is skipped when the contact is gone', () => {
    const qs = new QuestSystem(host, [quest('q', [{ type: 'TALK_TO_NPC', tag: 'kiro', dialog: 'confront', text: 'talk' }, { type: 'SURVIVE_TIMER', seconds: 3, text: 's' }])]);
    qs.start('q');
    tick(qs);
    expect(qs.active!.index).toBe(1);
  });

  it('pays the negotiated bonus, unlocks the next mission and emits events in order', () => {
    const a = quest('a', [{ type: 'SURVIVE_TIMER', seconds: 0.05, text: 's' }], { reward: 2000 });
    const b = quest('b', [{ type: 'SURVIVE_TIMER', seconds: 0.05, text: 's' }], { requires: ['a'] });
    const qs = new QuestSystem(host, [a, b]);
    expect(qs.isAvailable('b')).toBe(false);
    expect(qs.start('b')).toBe(false);
    expect(qs.nextStoryQuest()!.id).toBe('a');
    qs.setBonus('a', 1.25);
    qs.start('a');
    tick(qs, 5);
    expect(host.ended).toEqual([{ id: 'a', result: 'completed', reward: 2500, reason: '' }]);
    expect(host.events).toEqual(['QUEST_STARTED', 'QUEST_STEP_DONE', 'QUEST_COMPLETED']);
    expect(qs.completed.has('a')).toBe(true);
    expect(qs.getBonus('a')).toBe(1); // bonus is spent
    expect(qs.nextStoryQuest()!.id).toBe('b');
    expect(qs.isAvailable('a')).toBe(true); // replayable
    expect(qs.start('b')).toBe(true);
    tick(qs, 5);
    expect(qs.nextStoryQuest()).toBeNull();
  });

  it('fails on a trip to hospital, an arrest, or the loss of a car the step protects', () => {
    const def = quest('q', [
      { type: 'SURVIVE_TIMER', seconds: 30, text: 's', protect: ['van'] },
      { type: 'SURVIVE_TIMER', seconds: 30, text: 's' },
    ]);
    const run = (emit: (h: FakeHost) => void): FakeHost => {
      const h = new FakeHost();
      const qs = new QuestSystem(h, [def]);
      qs.start('q');
      emit(h);
      expect(qs.active).toBeNull();
      expect(qs.completed.size).toBe(0);
      return h;
    };
    expect(run((h) => h.bus.emit('PLAYER_DIED', { cause: 'explosion' })).ended[0]).toMatchObject({ result: 'failed', reason: TEXT.mission.hospital });
    expect(run((h) => h.bus.emit('PLAYER_BUSTED', {})).ended[0]!.reason).toBe(TEXT.mission.arrested);
    expect(run((h) => h.bus.emit('VEHICLE_DESTROYED', { vehicle: fakeVehicle('van', 'van'), byPlayer: false, by: 0 })).events).toEqual(['QUEST_STARTED', 'QUEST_FAILED']);

    // unrelated losses do not fail the mission
    const h = new FakeHost();
    const qs = new QuestSystem(h, [def]);
    qs.start('q');
    h.bus.emit('VEHICLE_DESTROYED', { vehicle: fakeVehicle('random', 'sedan'), byPlayer: true, by: 1 });
    expect(qs.active).not.toBeNull();
    qs.dispose();
    h.bus.emit('PLAYER_DIED', { cause: 'x' });
    expect(qs.active).not.toBeNull(); // disposed systems stop listening
  });

  it('runs a job someone offers: startable by id until it ends, never kept as a story mission', () => {
    const story = quest('story', [{ type: 'SURVIVE_TIMER', seconds: 30, text: 's' }]);
    const qs = new QuestSystem(host, [story]);
    const job: QuestDef = { id: 'job1', title: 'Job', tagline: '', giver: 'andy', reward: 300, steps: [{ type: 'SURVIVE_TIMER', seconds: 0.05, text: 's' }], completeText: 'ok', failText: 'no' };
    expect(qs.isAvailable('job1')).toBe(false);
    qs.offer(job);
    expect(qs.byId('job1')).toBe(job);
    expect(qs.story('job1')).toBeUndefined();
    expect(qs.isAvailable('job1')).toBe(true);
    expect(qs.start('job1')).toBe(true);
    expect(qs.isAvailable('story')).toBe(false); // one quest at a time
    tick(qs, 5);
    expect(host.ended).toEqual([{ id: 'job1', result: 'completed', reward: 300, reason: '' }]);
    expect(qs.completed.size).toBe(0);
    expect(qs.byId('job1')).toBeUndefined(); // made up once: gone when it ends
    expect(qs.nextStoryQuest()!.id).toBe('story');
    // withdrawn before anyone took it
    qs.offer({ ...job, id: 'job2' });
    qs.withdraw('job2');
    expect(qs.start('job2')).toBe(false);
  });

  it('fails a quest whose time limit runs out, and shows the time left', () => {
    const qs = new QuestSystem(host, [quest('q', [{ type: 'GO_TO_LOCATION', at: at(5, 0), radius: 5, text: 'Go, {time}' }], { limit: 90 })]);
    qs.start('q');
    expect(qs.objectiveText()).toBe('Go, 1:30');
    tick(qs, 60, 1);
    expect(qs.objectiveText()).toBe('Go, 0:30');
    tick(qs, 31, 1);
    expect(qs.active).toBeNull();
    expect(host.ended[0]).toMatchObject({ result: 'failed', reason: TEXT.mission.tooLate });
  });

  it('FIND_ITEM rings the area to search and is done when the thing is picked up', () => {
    const qs = new QuestSystem(host, [quest('q', [{ type: 'FIND_ITEM', at: at(1, 1), radius: 30, tag: 'keys', text: 'find' }])]);
    qs.start('q');
    expect(qs.marker()).toEqual({ x: 1000, y: 1000, radius: 30 * M, kind: 'place' });
    host.moveTo(1, 1);
    tick(qs, 10);
    expect(qs.active).not.toBeNull(); // standing in the ring is not finding it
    // a thing that lies further than the ring (it was moved to where there is room) widens it
    host.entities.set('keys', { exists: true, alive: true, x: 1000 + 10 * M, y: 1000 });
    expect(qs.marker()!.radius).toBeCloseTo(30 * M);
    host.entities.set('keys', { exists: true, alive: true, x: 1000 + 40 * M, y: 1000 });
    expect(qs.marker()!.radius).toBeGreaterThan(40 * M);
    host.bus.emit('PICKUP_COLLECTED', { kind: 'bag', id: '1', tag: 'other' });
    tick(qs);
    expect(qs.active).not.toBeNull();
    host.bus.emit('PICKUP_COLLECTED', { kind: 'bag', id: '2', tag: 'keys' });
    tick(qs);
    expect(host.ended[0]!.result).toBe('completed');
  });

  it('DELIVER_VEHICLE counts someone walked to the spot as delivered', () => {
    const qs = new QuestSystem(host, [quest('q', [{ type: 'DELIVER_VEHICLE', at: at(2, 0), radius: 6, withNpc: 'gran', text: 'walk her home' }])]);
    qs.start('q');
    host.moveTo(2, 0);
    host.entities.set('gran', { exists: true, alive: true, x: 2000 + 20 * M, y: 0 });
    tick(qs);
    expect(qs.active!.hint).toBe(TEXT.mission.hints.passenger); // she is still on the way
    host.entities.set('gran', { exists: true, alive: true, x: 2000 + 2 * M, y: 0 });
    tick(qs);
    expect(host.ended[0]!.result).toBe('completed');
  });

  it('WAIT_AT holds the player still in the spot for its seconds, and starts over when they leave', () => {
    const qs = new QuestSystem(host, [quest('q', [{ type: 'WAIT_AT', at: at(1, 0), radius: 8, seconds: 2, text: 'wait {time}' }])]);
    qs.start('q');
    tick(qs, 60);
    expect(qs.objectiveText()).toBe('wait 0:02'); // not there yet: the clock does not run
    host.moveTo(1, 0);
    tick(qs, 60);
    expect(qs.active!.hint).toBe(TEXT.mission.hints.stay);
    host.player.speed = 10 * M;
    tick(qs);
    expect(qs.active!.hint).toBe(TEXT.mission.hints.stop);
    host.player.speed = 0;
    tick(qs, 110);
    expect(host.ended).toEqual([]); // stopping again started it over
    tick(qs, 15);
    expect(host.ended[0]!.result).toBe('completed');
  });

  it('LOOK_AT is done once the player is close and looks at the place', () => {
    const qs = new QuestSystem(host, [quest('q', [{ type: 'LOOK_AT', at: at(1, 0), radius: 30, seconds: 1, text: 'check' }])]);
    qs.start('q');
    host.moveTo(1, 0);
    host.player.x -= 20 * M; // 20 m west of it
    host.player.look = Math.PI; // looking west, away from it
    tick(qs, 90);
    expect(qs.active!.hint).toBe(TEXT.mission.hints.look);
    host.player.look = 0.2; // east, nearly at it
    tick(qs, 65);
    expect(host.ended[0]!.result).toBe('completed');
  });

  it('fails a step whose own time runs out, and shows that time', () => {
    const qs = new QuestSystem(host, [
      quest('q', [
        { type: 'GO_TO_LOCATION', at: at(1, 0), radius: 5, within: 30, text: 'Go, {time}' },
        { type: 'GO_TO_LOCATION', at: at(2, 0), radius: 5, text: 'Back' },
      ], { limit: 300 }),
    ]);
    qs.start('q');
    expect(qs.objectiveText()).toBe('Go, 0:30'); // the step's time, not the quest's
    host.moveTo(1, 0);
    tick(qs);
    expect(qs.objectiveText()).toBe('Back');
    tick(qs, 60 * 40);
    expect(host.ended).toEqual([]); // the next step has no time of its own
    const q2 = new QuestSystem(new FakeHost(), [quest('q2', [{ type: 'GO_TO_LOCATION', at: at(1, 0), within: 30, text: 'x' }])]);
    q2.start('q2');
    for (let i = 0; i < 60 * 31; i++) q2.update(1 / 60);
    expect(q2.active).toBeNull();
  });

  it('breaks a fragile load on the knock after the ones it can take', () => {
    const qs = new QuestSystem(host, [quest('q', [{ type: 'GO_TO_LOCATION', at: at(5, 0), text: 'carry' }], { fragile: { knocks: 1, speed: 4 } })]);
    qs.start('q');
    const car = { driver: 'player' } as unknown as Vehicle;
    host.bus.emit('VEHICLE_HIT', { vehicle: car, speed: 3 }); // a nudge does not count
    host.bus.emit('VEHICLE_HIT', { vehicle: { driver: 'ai' } as unknown as Vehicle, speed: 9 }); // nor someone else's crash
    host.bus.emit('VEHICLE_HIT', { vehicle: car, speed: 6 });
    tick(qs);
    expect(qs.active!.hint).toBe(TEXT.mission.hints.careful(0));
    host.bus.emit('VEHICLE_HIT', { vehicle: car, speed: 6 });
    expect(host.ended[0]).toMatchObject({ result: 'failed', reason: TEXT.mission.broken });
  });

  it('counts the knocks of a fragile load only from the step it is taken in', () => {
    const go = { type: 'GO_TO_LOCATION', at: at(0, 0), radius: 5, text: '' } as const;
    const qs = new QuestSystem(host, [quest('q', [go, { ...go, at: at(1, 0) }], { fragile: { knocks: 0, speed: 5, from: 1 } })]);
    const knock = (): void => host.bus.emit('VEHICLE_HIT', { vehicle: { driver: 'player' } as unknown as Vehicle, speed: 9 });
    host.moveTo(0.5, 0);
    qs.start('q');
    knock();
    expect(qs.active!.knocks).toBe(0);
    host.moveTo(0, 0);
    tick(qs);
    expect(qs.active!.index).toBe(1);
    knock();
    expect(host.ended[0]!.reason).toBe(TEXT.mission.broken);
  });

  it('hides a riddle\'s place: no marker, how warm you are, the clues one by one, then the marker', () => {
    const qs = new QuestSystem(host, [quest('riddle', [{ type: 'GO_TO_LOCATION', at: at(1, 0), radius: 5, hidden: true, clues: ['първа', 'втора'], text: 'Намери го' }])]);
    qs.start('riddle');
    const every = QUEST_TUNING.hidden.clueEvery;
    host.moveTo(0, 0); // 1000 px = 71 m away
    qs.update(1 / 60);
    expect(qs.marker()).toBeNull();
    expect(qs.active!.hint).toBe(TEXT.mission.hints.heat[1]);
    for (let t = 0; t < every; t += 1) qs.update(1);
    expect(qs.active!.hint).toBe(`${TEXT.mission.hints.heat[1]} · първа`);
    for (let t = 0; t < every; t += 1) qs.update(1);
    expect(qs.active!.hint).toContain('втора');
    expect(qs.marker()).toBeNull();
    for (let t = 0; t < every; t += 1) qs.update(1);
    expect(qs.marker()).not.toBeNull();
    host.moveTo(1, 0);
    qs.update(1 / 60);
    expect(qs.active).toBeNull();
  });

  it('counts an arrival only on foot, or only in the kind of vehicle asked for', () => {
    const qs = new QuestSystem(host, [
      quest('walk', [{ type: 'GO_TO_LOCATION', at: at(1, 0), radius: 5, onFoot: true, text: '' }]),
      quest('van', [{ type: 'GO_TO_LOCATION', at: at(1, 0), radius: 5, by: ['van', 'truck'], text: '' }]),
    ]);
    const p = host.player as typeof host.player & { inVehicle?: boolean; vehicleClass?: string };
    host.moveTo(1, 0);
    p.inVehicle = true;
    p.vehicleClass = 'car';
    qs.start('walk');
    qs.update(1 / 60);
    expect(qs.active!.hint).toBe(TEXT.mission.hints.onFoot);
    p.inVehicle = false;
    p.vehicleClass = '';
    qs.update(1 / 60);
    expect(qs.active).toBeNull();
    qs.start('van');
    p.inVehicle = true;
    p.vehicleClass = 'car';
    qs.update(1 / 60);
    expect(qs.active!.hint).toBe(TEXT.mission.hints.by(['бус', 'камион']));
    p.vehicleClass = 'van';
    qs.update(1 / 60);
    expect(qs.active).toBeNull();
  });

  it('warns over a speed limit, then fails the strike after the ones it forgives', () => {
    const qs = new QuestSystem(host, [quest('slow', [{ type: 'GO_TO_LOCATION', at: at(9, 9), maxKmh: 40, text: '' }])]);
    qs.start('slow');
    host.player.speed = (50 / 3.6) * M; // 50 km/h
    const T = QUEST_TUNING.speeding;
    for (let k = 0; k < T.strikes; k++) {
      for (let t = 0; t < T.strike + 0.1; t += 0.1) qs.update(0.1);
      expect(qs.active, `strike ${k + 1} only warns`).not.toBeNull();
      expect(qs.active!.hint).toContain('40 км/ч');
    }
    host.player.speed = (30 / 3.6) * M;
    for (let t = 0; t < 10; t += 0.1) qs.update(0.1); // slow again: nothing more
    expect(qs.active).not.toBeNull();
    host.player.speed = (50 / 3.6) * M;
    for (let t = 0; t < T.strike + 0.2; t += 0.1) qs.update(0.1);
    expect(host.ended.at(-1)).toMatchObject({ result: 'failed', reason: TEXT.mission.tooFast });
  });

  it('PHOTO_OF is done by a picture with the place in it, and says so when it is not', () => {
    const qs = new QuestSystem(host, [quest('pic', [{ type: 'PHOTO_OF', at: at(1, 0), radius: 50, text: '' }])]);
    qs.start('pic');
    host.seen = 300;
    const camera = (x: number): { camera: { x: number; y: number; up: number; yaw: number; pitch: number; eye: { x: number; y: number } } } => ({ camera: { x, y: 0, up: 1.6, yaw: 0, pitch: 0, eye: { x, y: 0 } } });
    host.bus.emit('PHOTO_TAKEN', camera(0)); // 1000 px off
    qs.update(1 / 60);
    expect(qs.active!.hint).toBe(TEXT.mission.hints.notInPicture);
    host.bus.emit('PHOTO_TAKEN', camera(800));
    qs.update(1 / 60);
    expect(qs.active).toBeNull();
  });

  it('VISIT_ALL takes its stops in any order, pointing at the nearest left', () => {
    const qs = new QuestSystem(host, [quest('round', [{ type: 'VISIT_ALL', stops: [at(1, 0), at(2, 0), at(3, 0)], radius: 5, text: '' }])]);
    qs.start('round');
    host.moveTo(3, 0);
    qs.update(1 / 60);
    expect(qs.active!.hint).toBe(TEXT.mission.hints.visited(1, 3));
    expect(qs.marker()).toMatchObject({ x: 2000, y: 0 });
    host.moveTo(1, 0);
    qs.update(1 / 60);
    expect(qs.marker()).toMatchObject({ x: 2000, y: 0 });
    host.moveTo(2, 0);
    qs.update(1 / 60);
    expect(qs.active).toBeNull();
  });

  it('FOLLOW puts a driver in the car, sends it off once you are near in a car, and loses you when you fall behind', () => {
    const p = host.player as typeof host.player & { vehicleClass?: string };
    const follow = quest('tail', [{ type: 'FOLLOW', tag: 'taxi', at: at(5, 0), radius: 70, text: '' }]);
    const qs = new QuestSystem(host, [follow]);
    host.entities.set('taxi', { exists: true, alive: true, x: 300, y: 0 });
    qs.start('tail');
    qs.update(1 / 60);
    // its driver gets in and waits at the wheel
    expect(host.actions.at(-1)).toMatchObject({ do: 'drive', tag: 'taxi', wait: true });
    host.entities.set('taxi', { exists: true, alive: true, x: 300, y: 0, errand: true });
    const n = host.actions.length;
    qs.update(1 / 60);
    expect(host.actions).toHaveLength(n); // on foot: it waits
    expect(qs.active!.hint).toBe(TEXT.mission.hints.reachCar);
    p.vehicleClass = 'car';
    qs.update(1 / 60);
    expect(host.actions.at(-1)).toMatchObject({ do: 'drive', tag: 'taxi' });
    expect(host.actions.at(-1)).not.toHaveProperty('wait');
    // it drives on, the player stays behind
    host.entities.set('taxi', { exists: true, alive: true, x: 2000, y: 0, errand: true });
    for (let t = 0; t < QUEST_TUNING.follow.lose + 1; t += 0.5) qs.update(0.5);
    expect(host.ended.at(-1)).toMatchObject({ result: 'failed', reason: TEXT.mission.lostCar });
    // the player takes the taxi itself: it was someone else's
    host.entities.set('taxi', { exists: true, alive: true, x: 300, y: 0, errand: true });
    qs.start('tail');
    qs.update(1 / 60);
    host.entities.set('taxi', { exists: true, alive: true, x: 0, y: 0, byPlayer: true });
    qs.update(1 / 60);
    expect(host.ended.at(-1)).toMatchObject({ result: 'failed', reason: TEXT.mission.tookCar });
    // again, keeping up all the way to where it stops
    host.entities.set('taxi', { exists: true, alive: true, x: 300, y: 0, errand: true });
    qs.start('tail');
    qs.update(1 / 60);
    host.entities.set('taxi', { exists: true, alive: true, x: 5000, y: 0, errand: true });
    host.moveTo(4.5, 0);
    qs.update(1 / 60);
    expect(qs.active).toBeNull();
    expect(host.ended.at(-1)!.result).toBe('completed');
  });

  it('RACE counts down beside the rival, and the first to the finish wins', () => {
    const race = quest('race', [{ type: 'RACE', tag: 'rival', at: at(5, 0), radius: 10, text: '' }]);
    const qs = new QuestSystem(host, [race]);
    host.entities.set('rival', { exists: true, alive: true, x: 100, y: 0, errand: true });
    qs.start('race');
    qs.update(1 / 60);
    expect(qs.active!.hint).toBe(TEXT.mission.hints.count(QUEST_TUNING.race.count));
    for (let t = 0; t < QUEST_TUNING.race.count + 0.2; t += 0.1) qs.update(0.1);
    expect(host.actions.at(-1)).toMatchObject({ do: 'drive', tag: 'rival' });
    expect(qs.marker()).toMatchObject({ x: 5000, kind: 'place' });
    // the rival gets there first
    host.entities.set('rival', { exists: true, alive: true, x: 5000, y: 0, errand: true });
    qs.update(1 / 60);
    expect(host.ended.at(-1)).toMatchObject({ result: 'failed', reason: TEXT.mission.lostRace });
    // the player does
    host.entities.set('rival', { exists: true, alive: true, x: 100, y: 0, errand: true });
    host.moveTo(0, 0);
    qs.start('race');
    for (let t = 0; t < QUEST_TUNING.race.count + 0.2; t += 0.1) qs.update(0.1);
    host.moveTo(5, 0);
    qs.update(1 / 60);
    expect(host.ended.at(-1)!.result).toBe('completed');
  });

  it('counts a step only high enough, or low enough, above the ground', () => {
    const host = new FakeHost();
    const qs = new QuestSystem(host, [
      quest('fly', [
        { type: 'GO_TO_LOCATION', text: 'take off', above: 60 },
        { type: 'VISIT_ALL', text: 'low pass', stops: [at(1, 0)], radius: 50, below: 200 },
      ]),
    ]);
    qs.start('fly');
    host.player.height = 20;
    qs.update(1 / 60);
    expect(qs.active!.index).toBe(0);
    expect(qs.active!.hint).toBe(TEXT.mission.hints.above(60));
    host.player.height = 75;
    qs.update(1 / 60);
    expect(qs.active!.index).toBe(1);
    // over the stop, but too high
    host.moveTo(1, 0);
    host.player.height = 400;
    qs.update(1 / 60);
    expect(qs.active!.hint).toBe(TEXT.mission.hints.below(200));
    host.player.height = 150;
    qs.update(1 / 60);
    expect(host.ended[0]).toMatchObject({ id: 'fly', result: 'completed' });
  });

  it('WRECK_VEHICLE is done once the car burns out, telling whoever is still in it to get out', () => {
    const host = new FakeHost();
    const qs = new QuestSystem(host, [quest('burn', [{ type: 'WRECK_VEHICLE', text: 'run', tag: 'jet' }])]);
    host.entities.set('jet', { exists: true, alive: true, x: 500, y: 0 });
    host.player.vehicleTag = 'jet';
    qs.start('burn');
    qs.update(1 / 60);
    expect(qs.active!.hint).toBe(TEXT.mission.hints.getOut);
    expect(qs.marker()).toMatchObject({ x: 500, kind: 'vehicle' });
    host.player.vehicleTag = '';
    qs.update(1 / 60);
    expect(qs.active).not.toBeNull();
    host.entities.set('jet', { exists: true, alive: false, x: 500, y: 0 });
    qs.update(1 / 60);
    expect(host.ended[0]).toMatchObject({ id: 'burn', result: 'completed' });
  });

  it('LEAVE_VEHICLE is done once the player is out of the vehicle, on the ground or under a parachute', () => {
    const host = new FakeHost();
    const qs = new QuestSystem(host, [quest('jump', [{ type: 'LEAVE_VEHICLE', text: 'jump', tag: 'jet' }])]);
    host.entities.set('jet', { exists: true, alive: true, x: 500, y: 0 });
    host.player.vehicleTag = 'jet';
    qs.start('jump');
    qs.update(1 / 60);
    expect(qs.active).not.toBeNull();
    expect(qs.marker()).toBeNull();
    host.player.vehicleTag = '';
    qs.update(1 / 60);
    expect(host.ended[0]).toMatchObject({ id: 'jump', result: 'completed' });
  });

  it('WRECK_VEHICLE also ends when water put the fire out, and a burning car in the spot is delivered', () => {
    const host = new FakeHost();
    const qs = new QuestSystem(host, [
      quest('land', [
        { type: 'DELIVER_VEHICLE', text: 'land', tag: 'jet', at: at(1, 0), radius: 100 },
        { type: 'WRECK_VEHICLE', text: 'run', tag: 'jet' },
      ]),
    ]);
    host.player.vehicleTag = 'jet';
    host.moveTo(1, 0);
    host.player.speed = 30 * M;
    host.entities.set('jet', { exists: true, alive: true, x: 1000, y: 0, burning: true, spent: true });
    qs.start('land');
    qs.update(1 / 60);
    // still rolling, but on fire in the spot: there
    expect(qs.active!.index).toBe(1);
    host.entities.set('jet', { exists: true, alive: true, x: 1000, y: 0, burning: false, spent: true });
    qs.update(1 / 60);
    expect(host.ended[0]).toMatchObject({ id: 'land', result: 'completed' });
  });

  it('plays a story mission only on a map that holds what it needs', () => {
    const needs: AnchorSpec[] = [{ kind: 'airport', airport: 'sofia', spot: 'apron' }];
    const list = [quest('here', []), quest('airport', [], { needs }), quest('after', [])];
    expect(storyOn(() => ({}), list).map((q) => q.id)).toEqual(['here', 'airport', 'after']);
    expect(storyOn((spec) => (spec.kind === 'airport' ? null : {}), list).map((q) => q.id)).toEqual(['here', 'after']);
    // the next one is the first of those this map plays
    const host = new FakeHost();
    const qs = new QuestSystem(host, storyOn((spec) => (spec.kind === 'airport' ? null : {}), list));
    expect(qs.nextStoryQuest()!.id).toBe('here');
    expect(qs.isAvailable('airport')).toBe(false);
  });

  it('plays a story mission only on a map that holds its booth', () => {
    // a booth past the district names no fallback: on a map without its place it is not there
    const far: BoothDef = { id: 'far', name: 'Далече', at: { kind: 'airport', airport: 'sofia', spot: 'apron' } };
    const booths = [BOOTHS[0]!, far];
    const list = [quest('here', []), quest('there', [], { booth: 'far' }), quest('nowhere', [], { booth: 'none' })];
    const district = (spec: AnchorSpec): unknown => (spec.kind === 'airport' ? null : {});
    expect(boothsOn(() => ({}), booths).map((b) => b.id)).toEqual([BOOTHS[0]!.id, 'far']);
    expect(boothsOn(district, booths).map((b) => b.id)).toEqual([BOOTHS[0]!.id]);
    expect(storyOn(() => ({}), list, booths).map((q) => q.id)).toEqual(['here', 'there']);
    expect(storyOn(district, list, booths).map((q) => q.id)).toEqual(['here']);
  });

  it('a booth is the player\'s own once a mission it gave is done, and offers what it can in turn', () => {
    const list = [
      quest('a', [{ type: 'SURVIVE_TIMER', seconds: 0.05, text: 'a' }], { booth: 'home' }),
      quest('b', [{ type: 'SURVIVE_TIMER', seconds: 0.05, text: 'b' }], { booth: 'far', requires: ['a'] }),
      quest('c', [{ type: 'SURVIVE_TIMER', seconds: 0.05, text: 'c' }], { booth: 'home', requires: ['b'] }),
    ];
    const qs = new QuestSystem(host, list);
    expect([qs.owns('home'), qs.owns('far')]).toEqual([false, false]);
    expect(qs.offers('home').map((q) => q.id)).toEqual(['a']);
    expect(qs.offers('far')).toEqual([]);
    // nothing is offered while a mission is played
    qs.start('a');
    expect(qs.offers('home')).toEqual([]);
    tick(qs, 5);
    expect(host.ended[0]).toMatchObject({ id: 'a', result: 'completed' });
    expect([qs.owns('home'), qs.owns('far')]).toEqual([true, false]);
    // the one done before can be played again; the other booth has the next
    expect(qs.offers('home').map((q) => q.id)).toEqual(['a']);
    expect(qs.offers('far').map((q) => q.id)).toEqual(['b']);
    qs.completed.add('b');
    expect(qs.owns('far')).toBe(true);
    // what is not done yet comes before what is
    expect(qs.offers('home').map((q) => q.id)).toEqual(['c', 'a']);
  });

  it('STEAL_VEHICLE with search rings where the car may be, not the car itself', () => {
    const qs = new QuestSystem(host, [quest('q', [{ type: 'STEAL_VEHICLE', at: at(1, 1), radius: 40, search: true, tag: 'car', text: 'find it' }])]);
    qs.start('q');
    host.entities.set('car', { exists: true, alive: true, x: 1010, y: 990 });
    expect(qs.marker()).toEqual({ x: 1000, y: 1000, radius: 40 * M, kind: 'place' });
  });
});

describe('a quest that branches', () => {
  let host: FakeHost;
  beforeEach(() => {
    host = new FakeHost();
  });
  const tick = (qs: QuestSystem, n = 1, dt = 1 / 60): void => {
    for (let i = 0; i < n; i++) qs.update(dt);
  };
  const made = (def: StoryQuestDef): QuestSystem => {
    const qs = new QuestSystem(host, [def]);
    host.quests = qs;
    qs.start(def.id);
    return qs;
  };
  const go = (u: number, extra: Partial<QuestDef['steps'][number]> = {}): QuestDef['steps'][number] => ({ type: 'GO_TO_LOCATION', at: at(u, 0), radius: 5, text: `to ${u}`, ...extra }) as QuestDef['steps'][number];
  /** Asks, then goes one of two ways, and both meet again at the end. */
  const secret = quest('secret', [
    { type: 'TALK_TO_NPC', tag: 'maria', dialog: 'ask', text: 'talk' },
    go(1, { if: 'told', onDone: [{ do: 'message', from: 'andy', text: 'home' }] }),
    go(2, { unless: 'told' }),
    go(3, { onStart: [{ do: 'message', from: 'andy', text: 'thanks', if: 'told' }, { do: 'message', from: 'andy', text: 'phew', unless: 'told' }] }),
  ], { endings: [{ if: 'told', completeText: 'you told her', reward: 400 }] });
  const ask: DialogTree = {
    id: 'ask', start: 'a',
    nodes: {
      a: { speaker: 'andy', text: 'Where is he?', choices: [{ label: 'At the garages', tone: 'accept', effects: [{ do: 'note', fact: 'told' }], next: 'b' }, { label: 'No idea', tone: 'decline' }] },
      b: { speaker: 'andy', text: 'I knew it.' },
    },
  };

  it('plays only the steps of the answer given, runs only its actions, and ends as that answer ends', () => {
    const qs = made(secret);
    host.entities.set('maria', { exists: true, alive: true, x: 0, y: 0 });
    qs.note('told'); // the answer's effect, as the talk runs it
    host.bus.emit('DIALOG_ENDED', { dialog: 'ask', outcome: '' });
    tick(qs);
    expect(qs.objectiveText()).toBe('to 1');
    host.moveTo(1, 0);
    tick(qs);
    expect(qs.objectiveText()).toBe('to 3'); // the other branch's step is passed over
    expect(host.actions.filter((a) => a.do === 'message').map((a) => (a as { text: string }).text)).toEqual(['home', 'thanks']);
    host.moveTo(3, 0);
    tick(qs);
    expect(host.ended).toEqual([{ id: 'secret', result: 'completed', reward: 400, reason: '' }]);
    expect(host.said).toBe('you told her');
  });

  it('keeps to the plain steps and the plain end when nothing was noted', () => {
    const qs = made(secret);
    const ended: string[] = [];
    host.bus.on('QUEST_COMPLETED', (e) => ended.push(e.ending));
    host.entities.set('maria', { exists: true, alive: true, x: 0, y: 0 });
    host.bus.emit('DIALOG_ENDED', { dialog: 'ask', outcome: '' });
    tick(qs);
    expect(qs.objectiveText()).toBe('to 2');
    host.moveTo(2, 0);
    tick(qs);
    host.moveTo(3, 0);
    tick(qs);
    expect(host.ended[0]).toMatchObject({ result: 'completed', reward: 1000 });
    expect(host.said).toBe('done');
    expect(ended).toEqual(['']);
    expect(host.actions.map((a) => (a as { text?: string }).text)).toEqual(['phew']);
  });

  it('a step whose time runs out goes on with no clock when it says what happens instead', () => {
    const qs = made(quest('late', [go(1, { within: 10, orElse: [{ do: 'note', fact: 'late' }, { do: 'message', from: 'andy', text: 'come anyway' }], text: 'go, {time}' })], { endings: [{ if: 'late', completeText: 'cold soup' }] }));
    tick(qs, 60 * 11);
    expect(qs.active).not.toBeNull();
    expect(host.actions).toEqual([{ do: 'note', fact: 'late' }, { do: 'message', from: 'andy', text: 'come anyway' }]);
    tick(qs, 60 * 30);
    expect(qs.active, 'no clock any more').not.toBeNull();
    host.moveTo(1, 0);
    tick(qs);
    expect(host.said).toBe('cold soup');
    expect(host.ended[0]).toMatchObject({ result: 'completed', reward: 1000 });
  });

  it('a speed limit broken once too often is forgiven the same way, once', () => {
    const qs = made(quest('tray', [go(9, { maxKmh: 7, orElse: [{ do: 'note', fact: 'spilt' }] }), go(1, { maxKmh: 7 })]));
    host.player.speed = (20 / 3.6) * M;
    tick(qs, 60 * 20);
    expect(qs.active!.facts).toEqual(['spilt']);
    expect(qs.active!.hint).toBe(''); // no more warnings: the limit is off
    host.moveTo(9, 0);
    tick(qs);
    expect(qs.active!.index).toBe(1);
    tick(qs, 60 * 20); // the next step has a limit of its own and nothing instead
    expect(host.ended[0]).toMatchObject({ result: 'failed', reason: TEXT.mission.tooFast });
  });

  it('a fragile load that breaks is forgiven when it says what happens instead', () => {
    const qs = made(quest('cake', [go(5)], { fragile: { knocks: 0, speed: 4, orElse: [{ do: 'note', fact: 'flat' }] }, endings: [{ if: 'flat', completeText: 'a pancake', reward: 100 }] }));
    const knock = (): void => host.bus.emit('VEHICLE_HIT', { vehicle: { driver: 'player' } as unknown as Vehicle, speed: 9 });
    knock();
    knock();
    expect(qs.active!.facts).toEqual(['flat']);
    host.moveTo(5, 0);
    tick(qs);
    expect(host.said).toBe('a pancake');
    expect(host.ended[0]!.reward).toBe(100);
  });

  it('ASK_ALL hears everyone in any order, pointing at the nearest left; who is gone has nothing more to say', () => {
    const people = [{ tag: 'pena', dialog: 'd.pena' }, { tag: 'bobi', dialog: 'd.bobi', note: 'heard_bobi' }, { tag: 'sasho', dialog: 'd.sasho' }];
    const qs = made(quest('ask', [{ type: 'ASK_ALL', people, text: 'ask them' }, go(1)]));
    host.entities.set('pena', { exists: true, alive: true, x: 900, y: 0 });
    host.entities.set('bobi', { exists: true, alive: true, x: 50, y: 0 });
    host.entities.set('sasho', { exists: true, alive: true, x: 300, y: 0 });
    expect(qs.marker()).toEqual({ x: 50, y: 0, radius: 0, kind: 'person' });
    expect([qs.dialogFor('pena'), qs.dialogFor('bobi'), qs.dialogFor('nobody')]).toEqual(['d.pena', 'd.bobi', null]);
    host.bus.emit('DIALOG_ENDED', { dialog: 'd.bobi', outcome: '' });
    host.bus.emit('DIALOG_ENDED', { dialog: 'd.bobi', outcome: '' }); // heard twice is heard once
    tick(qs);
    expect(qs.active!.hint).toBe(TEXT.mission.hints.visited(1, 3));
    expect(qs.active!.facts).toEqual(['heard_bobi']);
    expect(qs.marker()).toEqual({ x: 300, y: 0, radius: 0, kind: 'person' });
    host.bus.emit('DIALOG_ENDED', { dialog: 'd.pena', outcome: '' });
    tick(qs);
    expect(qs.active!.index).toBe(0);
    host.entities.delete('sasho');
    tick(qs);
    expect(qs.objectiveText()).toBe('to 1');
  });

  it('CHOOSE_ONE ends with the one the player talks to, and notes what that one stands for', () => {
    const pick = quest('pick', [{ type: 'CHOOSE_ONE', people: [{ tag: 'bobi', dialog: 'it.bobi', note: 'right' }, { tag: 'sasho', dialog: 'it.sasho', note: 'wrong' }], text: 'who was it' }], {
      endings: [{ if: 'right', completeText: 'it was him' }, { if: 'wrong', completeText: 'it was not him' }],
    });
    const qs = made(pick);
    host.entities.set('bobi', { exists: true, alive: true, x: 500, y: 0 });
    host.entities.set('sasho', { exists: true, alive: true, x: 100, y: 0 });
    expect(qs.marker()).toEqual({ x: 100, y: 0, radius: 0, kind: 'person' });
    expect(qs.dialogFor('sasho')).toBe('it.sasho');
    tick(qs, 60);
    expect(qs.active, 'it waits for the choice').not.toBeNull();
    host.bus.emit('DIALOG_ENDED', { dialog: 'it.sasho', outcome: '' });
    tick(qs);
    expect(host.said).toBe('it was not him');
    // each of them is a way through it, and both must be people put in the world, each with a talk of their own
    const talks = Object.fromEntries(['it.bobi', 'it.sasho'].map((id) => [id, { id, start: 'a', nodes: { a: { speaker: 'andy', text: 'me?' } } }]));
    expect(questWays(pick, talks).ways.map((w) => [w.who, w.ending])).toEqual([[{ 0: 0 }, 'right'], [{ 0: 1 }, 'wrong']]);
    expect(questProblems(pick, talks, [['bobi', 'person']])).toEqual(["quests: 'pick' step 0 CHOOSE_ONE: people 'sasho' is nothing put in the world before it"]);
    const alone = quest('alone', [{ type: 'CHOOSE_ONE', people: [{ tag: 'bobi', dialog: 'it.bobi' }], text: '' }]);
    expect(questProblems(alone, talks, [['bobi', 'person']])).toEqual(["quests: 'alone' step 0 CHOOSE_ONE: nobody to choose between: two people or more"]);
  });

  it('COLLECT counts the things gathered, marks the nearest left, and is done when none lies about', () => {
    const qs = made(quest('letters', [{ type: 'COLLECT', tag: 'letter', text: 'gather them' }, go(1)]));
    host.things.set('letter', [{ x: 900, y: 0 }, { x: 40, y: 0 }, { x: 300, y: 0 }]);
    tick(qs);
    expect(qs.active!.hint).toBe(TEXT.mission.hints.visited(0, 3));
    expect(qs.marker()).toEqual({ x: 40, y: 0, radius: 2 * M, kind: 'place' });
    const take = (i: number): void => {
      host.things.get('letter')!.splice(i, 1);
      host.bus.emit('PICKUP_COLLECTED', { kind: 'letter', id: '1', tag: 'letter' });
    };
    host.bus.emit('PICKUP_COLLECTED', { kind: 'cash', id: '9', tag: '' }); // something else found on the way
    take(1);
    tick(qs);
    expect(qs.active!.hint).toBe(TEXT.mission.hints.visited(1, 3));
    expect(qs.marker()).toMatchObject({ x: 300 });
    take(1);
    take(0);
    tick(qs);
    expect(qs.objectiveText()).toBe('to 1');
    // with a ring to search, no thing is pointed at
    const ring = made(quest('ring', [{ type: 'COLLECT', tag: 'letter', at: at(2, 0), radius: 30, search: true, text: '' }]));
    host.things.set('letter', [{ x: 2010, y: 0 }]);
    expect(ring.marker()).toEqual({ x: 2000, y: 0, radius: 30 * M, kind: 'place' });
  });

  it('CATCH sends them running, counts only on foot and within reach, and then they stand', () => {
    const qs = made(quest('tag', [{ type: 'CATCH', tag: 'kolyo', text: 'catch him' }, go(1)]));
    const p = host.player as typeof host.player & { inVehicle?: boolean };
    host.entities.set('kolyo', { exists: true, alive: true, x: 20 * M, y: 0 });
    tick(qs);
    expect(host.actions).toEqual([{ do: 'runAway', tag: 'kolyo' }]);
    expect(qs.marker()).toEqual({ x: 20 * M, y: 0, radius: 0, kind: 'person' });
    p.inVehicle = true;
    p.x = 19 * M;
    tick(qs);
    expect(qs.active!.index, 'a car never catches anyone').toBe(0);
    expect(qs.active!.hint).toBe(TEXT.mission.hints.onFoot);
    p.inVehicle = false;
    p.x = 17 * M;
    tick(qs);
    expect(qs.active!.index).toBe(0);
    p.x = 18.5 * M;
    tick(qs);
    expect(qs.objectiveText()).toBe('to 1');
    expect(host.actions.at(-1)).toEqual({ do: 'stay', tag: 'kolyo' });
  });

  it('SHADOW sends them walking once the player is near; too near for long they notice, too far for long they are lost', () => {
    const T = QUEST_TUNING.shadow;
    const shadow = (extra: object = {}): QuestSystem => {
      host = new FakeHost();
      host.entities.set('gosho', { exists: true, alive: true, x: 0, y: 0 });
      host.player.x = 60 * M;
      return made(quest('shadow', [{ type: 'SHADOW', tag: 'gosho', at: at(1, 0), text: 'follow him', ...extra }, go(2)], { endings: [{ if: 'seen', completeText: 'he saw you' }] }));
    };
    let qs = shadow();
    tick(qs, 30);
    expect(host.actions).toEqual([]);
    expect(qs.active!.hint).toBe(TEXT.mission.hints.comeNear);
    host.player.x = 20 * M;
    tick(qs);
    expect(host.actions).toEqual([{ do: 'walk', tag: 'gosho', to: at(1, 0), pace: T.pace }]);
    // a few steps behind: fine for as long as it takes
    tick(qs, 60 * 20);
    expect(qs.active!.index).toBe(0);
    // on their heels: a warning, then they notice
    host.player.x = 3 * M;
    tick(qs, 60);
    expect(qs.active!.hint).toBe(TEXT.mission.hints.tooClose);
    tick(qs, 60 * T.seen);
    expect(host.ended[0]).toMatchObject({ result: 'failed', reason: TEXT.mission.noticed });
    expect(host.actions.at(-1)).toEqual({ do: 'stay', tag: 'gosho' });

    // far behind for longer than it forgives: lost
    qs = shadow();
    host.player.x = 20 * M;
    tick(qs);
    host.player.x = 90 * M;
    tick(qs, 60 * (T.lose + 1));
    expect(host.ended[0]).toMatchObject({ result: 'failed', reason: TEXT.mission.lostPerson });

    // with an orElse, being noticed only ends the step and is noted
    qs = shadow({ orElse: [{ do: 'note', fact: 'seen' }] });
    host.player.x = 20 * M;
    tick(qs);
    host.player.x = 2 * M;
    tick(qs, 60 * (T.seen + 1));
    expect(qs.objectiveText()).toBe('to 2');
    host.moveTo(2, 0);
    tick(qs);
    expect(host.said).toBe('he saw you');

    // kept behind them all the way: done when they arrive
    qs = shadow();
    host.player.x = 20 * M;
    tick(qs);
    host.entities.set('gosho', { exists: true, alive: true, x: 1000 - M, y: 0 });
    host.player.x = 1000 - 20 * M;
    tick(qs);
    expect(qs.objectiveText()).toBe('to 2');
    expect(host.said).toBe('');
  });

  it('a race lost or a car lost from sight is forgiven too, when the step says what happens instead', () => {
    const qs = made(quest('race', [{ type: 'RACE', tag: 'rival', at: at(1, 0), text: 'race', orElse: [{ do: 'note', fact: 'second' }] }, go(2)], { endings: [{ if: 'second', completeText: 'silver' }] }));
    host.entities.set('rival', { exists: true, alive: true, x: 0, y: 0, errand: true });
    const p = host.player as typeof host.player & { vehicleClass?: string };
    p.vehicleClass = 'car';
    tick(qs, 60 * (QUEST_TUNING.race.count + 1));
    expect(qs.active!.started).toBe(true);
    host.entities.set('rival', { exists: true, alive: true, x: 1000, y: 0, errand: true });
    tick(qs, 2);
    expect(qs.active!.facts).toEqual(['second']);
    expect(qs.objectiveText()).toBe('to 2');
    expect(questWays(quest('r', [{ type: 'RACE', tag: 'rival', at: at(1, 0), text: '', orElse: [{ do: 'note', fact: 'second' }] }]), {}).ways.map((w) => w.slips)).toEqual([[], [0]]);
  });

  it('someone who hides: no marker on them, how warm, the clues, and found by talking to them', () => {
    const qs = made(quest('hide', [{ type: 'TALK_TO_NPC', tag: 'niki', dialog: 'found', at: at(1, 0), hidden: true, clues: ['behind the garages'], text: 'find Niki' }]));
    host.entities.set('niki', { exists: true, alive: true, x: 1000, y: 0 });
    tick(qs);
    expect(qs.marker()).toBeNull();
    expect(qs.active!.hint).toBe(TEXT.mission.hints.heat[1]);
    expect(qs.dialogFor('niki')).toBe('found');
    host.bus.emit('DIALOG_ENDED', { dialog: 'found', outcome: '' });
    tick(qs);
    expect(host.ended[0]!.result).toBe('completed');
  });

  it('remembers how a quest ended, and a later quest recalls it as a fact from its start', () => {
    const first = () => quest('first', [{ type: 'GO_TO_LOCATION', at: at(1, 0), within: 5, text: 'go', orElse: [{ do: 'note', fact: 'late' }] }], { remembered: true, endings: [{ if: 'late', completeText: 'late' }] });
    const second = quest('second', [
      { type: 'GO_TO_LOCATION', at: at(1, 0), text: 'again', if: 'met' },
      { type: 'GO_TO_LOCATION', at: at(2, 0), text: 'new here', unless: 'met' },
      { type: 'GO_TO_LOCATION', at: at(3, 0), text: 'end' },
    ], { recalls: { met: 'first', slow: 'first:late' }, endings: [{ if: 'slow', completeText: 'on time this once?' }, { if: 'met', completeText: 'you again' }] });
    // someone new: nothing is recalled
    let qs = made(second);
    expect(qs.active!.facts).toEqual([]);
    expect(qs.objectiveText()).toBe('new here');
    // they did the first one, the plain way
    host = new FakeHost();
    qs = made(first());
    host.moveTo(1, 0);
    tick(qs);
    expect(host.memory).toBe('first:');
    host.ended = [];
    qs.offer(second);
    qs.start('second');
    expect(qs.active!.facts).toEqual(['met']);
    expect(qs.objectiveText()).toBe('again');
    host.moveTo(1, 0);
    tick(qs);
    host.moveTo(3, 0);
    tick(qs);
    expect(host.said).toBe('you again');
    expect(host.memory, 'only a quest that asks is remembered').toBe('first:');
    // they did it late: that ending is recalled too
    host = new FakeHost();
    qs = made(first());
    tick(qs, 60 * 6);
    host.moveTo(1, 0);
    tick(qs);
    expect(host.memory).toBe('first:late');
    qs.offer(second);
    qs.start('second');
    expect(qs.active!.facts).toEqual(['met', 'slow']);

    // every set of them that can be true is a way of its own, none first; an ending without its quest is not one
    expect(questWays(second, {}).ways.map((w) => [w.recalled, w.ending])).toEqual([[[], ''], [['met'], 'met'], [['met', 'slow'], 'slow']]);
    expect(recallSets({ a: 'x:', b: 'x:late', c: 'y' })).toEqual([[], ['a'], ['b'], ['c'], ['a', 'c'], ['b', 'c']]);
    expect(questProblems(quest('idle', [go(1)], { recalls: { met: 'first' } }), {})).toEqual(["quests: 'idle' recalls 'met', which nothing reads"]);
    // the save never grows
    let kept = '';
    for (let i = 0; i < 100; i++) kept = remembering(kept, `q${i}`, i % 2 ? 'x' : '');
    expect(kept.split(',')).toHaveLength(QUEST_MEMORY.most);
    expect(remembers(kept, 'q99:x') && remembers(kept, 'q98') && remembers(kept, 'q98:') && !remembers(kept, 'q98:x') && !remembers(kept, 'q9')).toBe(true);
    expect(remembering(remembering('', 'a', 'x'), 'a', '')).toBe('a:');
  });

  it('lists every way through it: the steps played, the answers given, how it ends', () => {
    const { ways, more } = questWays(secret, { ask });
    expect(more).toBe(false);
    expect(ways.map((w) => [w.steps.map((p) => p.index), w.picks, w.ending])).toEqual([
      [[0, 1, 3], { 0: [0] }, 'told'],
      [[0, 2, 3], { 0: [1] }, ''],
    ]);
    // a rule that may be broken and a load that may break double the ways
    const both = quest('both', [go(1, { within: 9, orElse: [{ do: 'note', fact: 'late' }] })], { fragile: { knocks: 1, speed: 4, orElse: [{ do: 'note', fact: 'flat' }] } });
    expect(questWays(both, {}).ways.map((w) => [w.slips, w.broke, w.facts])).toEqual([[[], false, []], [[0], false, ['late']], [[], true, ['flat']], [[0], true, ['flat', 'late']]]);
    expect(questWays(both, {}, 3).more).toBe(true);
  });

  it('is checked on every way: what only another branch put in the world, a fact nothing notes, an ending never reached', () => {
    expect(questProblems(secret, { ask }, [['maria', 'person']])).toEqual([]);
    const lean = quest('lean', [
      { type: 'TALK_TO_NPC', tag: 'maria', dialog: 'ask', text: 'talk', onStart: [{ do: 'spawnNpc', tag: 'maria', npc: 'civilian', at: at(0, 0) }] },
      go(1, { if: 'told', onDone: [{ do: 'spawnNpc', tag: 'niki', npc: 'civilian', at: at(1, 0) }] }),
      { type: 'TALK_TO_NPC', tag: 'niki', dialog: 'ask', text: 'talk' },
    ]);
    expect(questProblems(lean, { ask })).toEqual(["quests: 'lean' step 2 TALK_TO_NPC: tag 'niki' is nothing put in the world before it"]);
    const typo = quest('typo', [go(1, { if: 'tould' }), go(2)], { endings: [{ if: 'told', completeText: '' }] });
    expect(questProblems(typo, {})).toEqual([
      "quests: 'typo' reads 'tould', which nothing notes",
      "quests: 'typo' reads 'told', which nothing notes",
      "quests: 'typo' never comes to its ending 'told' (an ending before it takes its place)",
      "quests: 'typo' step 0 GO_TO_LOCATION: is never played",
    ]);
  });
});

describe('DialogSystem', () => {
  class Host implements DialogHost {
    effects: Action[] = [];
    flags: Record<string, unknown> = {};
    blips = 0;
    log: string[] = [];
    runAction(e: Action): void {
      this.effects.push(e);
      if (e.do === 'setFlag') this.flags[e.flag] = e.value;
    }
    getFlag(f: string): unknown {
      return this.flags[f];
    }
    dialogBlip(): void {
      this.blips++;
    }
    dialogStarted(id: string): void {
      this.log.push('start:' + id);
    }
    owns(): boolean {
      return false;
    }
    dialogEnded(id: string, outcome: string): void {
      this.log.push(`end:${id}:${outcome}`);
    }
    cash = 0;
    pay(amount: number): boolean {
      if (this.cash < amount) return false;
      this.cash -= amount;
      return true;
    }
  }
  const tree: DialogTree = {
    id: 't', start: 'a',
    nodes: {
      a: { speaker: 'andy', text: 'Hello there, friend.', next: 'b' },
      b: {
        speaker: 'andy', text: 'Deal?',
        choices: [
          { label: 'Yes', tone: 'accept', next: 'yes' },
          { label: 'More money', tone: 'push', next: 'haggle', hideIfFlag: 'haggled' },
          { label: 'No', tone: 'decline', effects: [{ do: 'outcome', value: 'declined' }] },
        ],
      },
      haggle: { speaker: 'andy', text: 'Fine.', effects: [{ do: 'bonus', quest: 'q', mult: 1.25 }, { do: 'setFlag', flag: 'haggled', value: true }], next: 'b' },
      yes: { speaker: 'andy', text: 'Go.', effects: [{ do: 'startQuest', quest: 'q' }, { do: 'outcome', value: 'accepted' }] },
    },
  };

  it('types text out, then walks nodes, choices and effects', () => {
    const host = new Host();
    const d = new DialogSystem(host, { t: tree });
    expect(d.start('missing')).toBe(false);
    expect(d.start('t')).toBe(true);
    expect(d.typing).toBe(true);
    d.update(0.1);
    expect(d.visibleText.length).toBeGreaterThan(2);
    expect(d.visibleText.length).toBeLessThan(tree.nodes.a!.text.length);
    expect(host.blips).toBeGreaterThan(0);
    d.advance(); // skip the typewriter
    expect(d.typing).toBe(false);
    d.advance();
    expect(d.nodeId).toBe('b');
    expect(d.choose(1)).toBe(false); // still typing: the key only completes the line
    expect(d.awaitingChoice).toBe(true);
    d.advance(); // cannot skip past a question
    expect(d.nodeId).toBe('b');
    expect(d.choices.map((c) => c.label)).toEqual(['Yes', 'More money', 'No']);

    expect(d.choose(1)).toBe(true);
    expect(d.nodeId).toBe('haggle');
    expect(host.effects.map((e) => e.do)).toEqual(['bonus', 'setFlag']);
    d.advance();
    d.advance();
    expect(d.nodeId).toBe('b');
    d.advance();
    expect(d.choices.map((c) => c.label)).toEqual(['Yes', 'No']); // haggling is offered once
    expect(d.choose(0)).toBe(true);
    d.advance();
    d.advance();
    expect(d.active).toBe(false);
    expect(host.effects.map((e) => e.do)).toEqual(['bonus', 'setFlag', 'startQuest']);
    expect(host.log).toEqual(['start:t', 'end:t:accepted']);
  });

  it('ends immediately on a terminal choice and reports its outcome', () => {
    const host = new Host();
    const d = new DialogSystem(host, { t: tree });
    d.start('t');
    d.advance();
    d.advance();
    d.advance();
    expect(d.choose(2)).toBe(true);
    expect(d.active).toBe(false);
    expect(host.log.at(-1)).toBe('end:t:declined');
  });
});

describe('Mission content', () => {
  it('ships chained Poligona missions built only from known step types', () => {
    // the first five, in their order: a new mission goes after them
    expect(QUESTS.slice(0, 5).map((q) => q.title)).toEqual(['Купето от Мола', 'Самолетът на Сандо Киборга', 'Жълтото такси', 'Касата на блока', 'Среднощно бягство']);
    const used = new Set<string>();
    QUESTS.forEach((q, i) => {
      // each needs the one before it that every map plays: one played only on the city's map
      // (`needs`) is never what the next waits for, or the district would stop there
      const before = QUESTS.slice(0, i).filter((o) => !o.needs).at(-1);
      expect(q.requires).toEqual(before ? [before.id] : []);
      expect(q.steps.length).toBeGreaterThanOrEqual(3);
      expect(CHARACTER_BY_ID[q.giver]).toBeDefined();
      expect(DIALOG_BY_ID[q.offer]).toBeDefined();
      for (const s of q.steps) {
        expect(STEP_HANDLERS[s.type]).toBeDefined();
        used.add(s.type);
        if (s.dialog) expect(DIALOG_BY_ID[s.dialog]).toBeDefined();
      }
    });
    // between them the missions, the jobs and the small missions the paper's writer is shown exercise every objective type
    for (const t of JOB_TEMPLATES) for (const v of t.variants) for (const s of v.steps) used.add(s.type);
    for (const e of Object.values(EXAMPLES)) for (const s of e.steps) used.add(s.type);
    expect([...used].sort()).toEqual(Object.keys(STEP_HANDLERS).sort());
  });

  it('only references registered vehicles, NPC types, pickups and characters', () => {
    const actions: Action[] = [];
    for (const q of QUESTS) for (const s of q.steps) actions.push(...(s.onStart ?? []), ...(s.onDone ?? []));
    for (const d of DIALOGS) {
      for (const n of Object.values(d.nodes)) {
        expect(CHARACTER_BY_ID[n.speaker]).toBeDefined();
        const effects = [...(n.effects ?? []), ...(n.choices ?? []).flatMap((c) => c.effects ?? [])];
        actions.push(...effects);
      }
    }
    for (const a of actions) {
      expect(ACTIONS[a.do], a.do).toBeDefined();
      if (a.do === 'startQuest' || a.do === 'bonus') expect(QUESTS.some((q) => q.id === a.quest)).toBe(true);
      if (a.do === 'spawnVehicle' || a.do === 'chase') expect(VEHICLE_BY_ID[a.vehicle]).toBeDefined();
      if (a.do === 'spawnNpc') expect(NPC_BY_ID[a.npc]).toBeDefined();
      if (a.do === 'spawnPickup') expect(PICKUP_BY_ID[a.pickup]).toBeDefined();
      if (a.do === 'message') expect(CHARACTER_BY_ID[a.from]).toBeDefined();
    }
    for (const p of WORLD_CONFIG.pickups) expect(PICKUP_BY_ID[p.pickup]).toBeDefined();
    for (const id of WORLD_CONFIG.starterVehicle.vehicles) expect(VEHICLE_BY_ID[id]).toBeDefined();
    for (const v of Object.values(VEHICLE_BY_ID)) for (const c of [v.driver, ...v.crew]) expect(NPC_BY_ID[c]).toBeDefined();
  });

  it('has dialog trees whose every branch leads somewhere', () => {
    for (const d of DIALOGS) {
      expect(d.nodes[d.start]).toBeDefined();
      for (const [id, n] of Object.entries(d.nodes)) {
        if (n.next) expect(d.nodes[n.next], `${d.id}.${id} → ${n.next}`).toBeDefined();
        for (const c of n.choices ?? []) if (c.next) expect(d.nodes[c.next], `${d.id}.${id} choice → ${c.next}`).toBeDefined();
      }
    }
    // every offer lets the player accept, negotiate, ask for intel and decline
    for (const q of QUESTS) {
      const tones = new Set(Object.values(DIALOG_BY_ID[q.offer]!.nodes).flatMap((n) => (n.choices ?? []).map((c) => c.tone)));
      expect([...tones].sort()).toEqual(['accept', 'ask', 'decline', 'push']);
    }
  });

  it('starts behind the wheel of a top car on Tsarigradsko shose, heading out towards Mladost', () => {
    const file = fileURLToPath(new URL('../data/map/osm.json', import.meta.url));
    const world = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');
    const start = world.resolveAnchor(WORLD_CONFIG.playerStart);
    const car = world.resolveAnchor(WORLD_CONFIG.starterVehicle.at);
    expect(WORLD_CONFIG.starterVehicle.startInside).toBe(true);
    expect(Math.hypot(car.x - start.x, car.y - start.y)).toBeLessThan(1);
    // in a lane of the boulevard, facing the way it drives (south-east), the booth by the Shell ahead
    const lane = world.nav.nearestEdge(car.x, car.y, 10 * M)!.edge;
    expect(lane.road.name).toContain('Цариградско');
    expect(Math.cos(car.angle) * lane.dirX + Math.sin(car.angle) * lane.dirY).toBeGreaterThan(0.99);
    expect(Math.cos(car.angle)).toBeGreaterThan(0.5);
    expect(Math.sin(car.angle)).toBeGreaterThan(0.5);
    const shell = world.resolveAnchor({ kind: 'landmark', name: 'Shell', snap: 'none' });
    expect(Math.hypot(shell.x - car.x, shell.y - car.y) / M).toBeLessThan(200);
    // each is faster than anything common in traffic, and none of them is common
    const common = Math.max(...VEHICLES.filter((v) => v.trafficWeight >= 1).map((v) => v.maxSpeed));
    for (const id of WORLD_CONFIG.starterVehicle.vehicles) {
      const def = VEHICLE_BY_ID[id]!;
      expect(def.maxSpeed, id).toBeGreaterThan(common);
      expect(def.trafficWeight, id).toBeLessThan(1);
    }
  });

  it('anchors every objective to the real Poligona map: on the map, out of walls, reachable by road', () => {
    const file = fileURLToPath(new URL('../data/map/osm.json', import.meta.url));
    const world = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');
    const anchors: { name: string; spec: AnchorSpec }[] = [
      { name: 'player start', spec: WORLD_CONFIG.playerStart },
      { name: 'home car', spec: WORLD_CONFIG.starterVehicle.at },
      { name: 'hospital', spec: WORLD_CONFIG.comeRound.dead.else },
      { name: 'police', spec: WORLD_CONFIG.comeRound.busted.else },
    ];
    for (const p of WORLD_CONFIG.pickups) anchors.push({ name: 'pickup ' + p.pickup, spec: p.at });
    // a place at the airport or past it is on the city's map only: checked against its data below
    const airport = (spec: AnchorSpec): boolean => spec.kind === 'airport' || (spec.kind === 'near' && airport(spec.of));
    const far: { name: string; spec: AnchorSpec }[] = [];
    // (a booth there is one of them: its missions are not played without it, so it is in nobody's `needs`)
    const farBooths: { name: string; spec: AnchorSpec }[] = [];
    for (const b of BOOTHS) (airport(b.at) ? farBooths : anchors).push({ name: 'booth ' + b.id, spec: b.at });
    for (const q of QUESTS) {
      expect(BOOTH_BY_ID[q.booth], `${q.id} rings on a booth there is`).toBeTruthy();
      q.steps.forEach((s, i) => {
        const specs: { name: string; spec: AnchorSpec }[] = [];
        if (s.at) specs.push({ name: `${q.id} step ${i}`, spec: s.at });
        s.stops?.forEach((spec, k) => specs.push({ name: `${q.id} step ${i} stop ${k}`, spec }));
        for (const a of [...(s.onStart ?? []), ...(s.onDone ?? [])]) if ('at' in a) specs.push({ name: `${q.id} step ${i} ${a.do}`, spec: a.at });
        for (const a of specs) (airport(a.spec) ? far : anchors).push(a);
      });
    }
    // those are only where the mission needs them, nowhere on the district's map, and inside the city's
    const city = projectBBox(mapArea.city.bbox);
    for (const { name, spec } of [...far, ...farBooths]) {
      let base = spec;
      while (base.kind === 'near') base = base.of;
      expect(base.kind, name).toBe('airport');
      if (base.kind !== 'airport') continue;
      const spot = AIRPORTS.find((a) => a.id === base.airport)?.spots[base.spot];
      expect(spot, `${name}: ${base.airport}.${base.spot}`).toBeDefined();
      const p = project(spot!.at[0], spot!.at[1]);
      expect(p.x > city.minX && p.x < city.maxX && p.y > city.minY && p.y < city.maxY, `${name} in the city`).toBe(true);
      expect(world.locate(base), `${name} not on the district's map`).toBeNull();
      if (name.startsWith('booth ')) {
        expect(spec.fallback, `${name} is not there without its place`).toBeUndefined();
        continue;
      }
      const q = QUESTS.find((o) => name.startsWith(o.id + ' '))!;
      expect(q.needs?.some((n) => JSON.stringify(n) === JSON.stringify({ ...base, snap: n.snap })), `${q.id} needs ${base.spot}`).toBe(true);
    }
    expect(storyOn((spec) => world.locate(spec)).map((q) => q.id)).toEqual(QUESTS.filter((q) => !q.needs).map((q) => q.id));
    const start = world.resolveAnchor(WORLD_CONFIG.playerStart);
    const from = world.nav.nearestCore(start.x, start.y)!;
    for (const { name, spec } of anchors) {
      // named real-world places must exist on the baked map (no silent fallbacks)
      if (spec.kind !== 'rel' && spec.kind !== 'near') expect(world.locate(spec), `${name} resolves by name`).not.toBeNull();
      const a = world.resolveAnchor(spec);
      expect(world.inBounds(a.x, a.y), `${name} in bounds`).toBe(true);
      expect(world.isInsideBuilding(a.x, a.y), `${name} outside walls`).toBe(false);
      const node = world.nav.nearestCore(a.x, a.y, 120 * M);
      expect(node, `${name} near a road`).not.toBeNull();
      expect(world.nav.findPath(from, node!), `${name} reachable by road`).not.toBeNull();
      expect(world.nav.findPath(node!, from), `${name} has a way back`).not.toBeNull();
    }
    // the headline landmarks are really there
    for (const name of ['Shell', 'Gabco', 'Liguria', 'Novotel', 'McDonald', 'Печатница на БНБ', 'Касов център на БНБ', 'Бизнес Център Евротур', 'Зора', 'кв. Полигона', 'СБАЛОБ|Очна Болница']) {
      expect(world.findLandmark(name), name).not.toBeNull();
    }
    for (const street of ['Иван Абаджиев', 'Петър Протич', 'Проф. Петър Мутафчиев', 'Посланик Джеймс Пардю', 'Цариградско шосе']) {
      expect(world.roads.some((r) => r.drivable && r.name.includes(street)), street).toBe(true);
    }
    // a booth is a neighbourhood's: no two stand near each other, and every one gives a mission
    // (one past the district is at an airport's spot, as that data has it)
    const here = boothsOn((spec) => world.locate(spec));
    expect(here.length).toBeGreaterThan(0);
    const phones = BOOTHS.map((b) => {
      if (here.includes(b)) return world.resolveAnchor(b.at);
      const at = b.at;
      expect(at.kind, `${b.id} past the district is at an airport's spot`).toBe('airport');
      const spot = at.kind === 'airport' ? AIRPORTS.find((a) => a.id === at.airport)?.spots[at.spot] : undefined;
      expect(spot, `${b.id} names a spot there is`).toBeTruthy();
      return project(spot!.at[0], spot!.at[1]);
    });
    for (let i = 0; i < phones.length; i++) {
      for (let j = i + 1; j < phones.length; j++) {
        expect(Math.hypot(phones[i]!.x - phones[j]!.x, phones[i]!.y - phones[j]!.y) / M).toBeGreaterThan(BOOTH.apart);
      }
    }
    expect(new Set(BOOTHS.map((b) => b.id)).size).toBe(BOOTHS.length);
    for (const b of BOOTHS) expect(QUESTS.some((q) => q.booth === b.id), `${b.id} gives a mission`).toBe(true);
  });
});

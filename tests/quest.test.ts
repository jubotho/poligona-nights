import { inHomeArea } from '../src/world/GeoProjection';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import { EventBus } from '../src/core/EventBus';
import type { GameEvents } from '../src/core/EventBus';
import { CHARACTER_BY_ID } from '../src/data/characters';
import { DIALOGS, DIALOG_BY_ID } from '../src/data/dialogs';
import type { DialogEffect, DialogTree } from '../src/data/dialogs';
import { NPC_BY_ID } from '../src/data/npcs';
import { QUESTS } from '../src/data/quests';
import type { QuestAction, QuestDef } from '../src/data/quests';
import { VEHICLE_BY_ID } from '../src/data/vehicles';
import { WEAPON_BY_ID } from '../src/data/weapons';
import { PICKUP_BY_ID, WORLD_CONFIG } from '../src/data/world';
import type { Npc } from '../src/entities/Npc';
import type { Vehicle } from '../src/entities/Vehicle';
import { DialogSystem } from '../src/systems/DialogSystem';
import type { DialogHost } from '../src/systems/DialogSystem';
import { QuestSystem, STEP_HANDLERS } from '../src/systems/QuestSystem';
import type { QuestHost, TaggedState } from '../src/systems/QuestSystem';
import { parseOsm } from '../src/world/OsmParser';
import type { OsmData } from '../src/world/OsmParser';
import { WorldMap } from '../src/world/WorldMap';
import type { AnchorSpec, ResolvedAnchor } from '../src/world/WorldMap';

const M = 14;
const at = (u: number, v: number): AnchorSpec => ({ kind: 'rel', u, v });
const fakeVehicle = (tag: string, type: string): Vehicle => ({ tag, def: { id: type }, persistent: false }) as unknown as Vehicle;
const fakeNpc = (tag: string): Npc => ({ tag }) as unknown as Npc;

/** Minimal world: anchors map `rel` (u, v) to (u, v) × 1000 px. */
class FakeHost implements QuestHost {
  bus = new EventBus<GameEvents>();
  player = { x: 0, y: 0, speed: 0, vehicleTag: '', vehicleType: '' };
  wanted = 0;
  actions: QuestAction[] = [];
  entities = new Map<string, TaggedState>();
  targets: { tag: string; x: number; y: number }[] = [];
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
  runQuestAction(action: QuestAction): void {
    this.actions.push(action);
  }
  questPlayer(): typeof this.player {
    return this.player;
  }
  wantedLevel(): number {
    return this.wanted;
  }
  tagged(tag: string): TaggedState {
    return this.entities.get(tag) ?? { exists: false, alive: false, x: 0, y: 0, hostile: false };
  }
  aliveTargets(tags: string[]): { x: number; y: number }[] {
    return this.targets.filter((t) => tags.includes(t.tag));
  }
  passengerTags(): string[] {
    return this.passengers;
  }
  claimPlayerVehicle(tag: string): void {
    this.player.vehicleTag = tag;
  }
  questEnded(quest: QuestDef, result: 'completed' | 'failed', reward: number, reason: string): void {
    this.ended.push({ id: quest.id, result, reward, reason });
  }
  moveTo(u: number, v: number): void {
    this.player.x = u * 1000;
    this.player.y = v * 1000;
  }
}

function quest(id: string, steps: QuestDef['steps'], extra: Partial<QuestDef> = {}): QuestDef {
  return {
    id, title: id, tagline: '', giver: 'vasko', payphone: at(0, 0), requires: [], reward: 1000, offer: 'offer',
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
      quest('q', [{ type: 'GO_TO_LOCATION', at: at(1, 0), radius: 5, text: 'Go to {place}', onStart: [{ do: 'message', from: 'vasko', text: 'hi' }] }]),
    ]);
    expect(qs.isAvailable('q')).toBe(true);
    expect(qs.start('q')).toBe(true);
    expect(qs.start('q')).toBe(false); // already running
    expect(host.events).toEqual(['QUEST_STARTED']);
    expect(host.actions).toEqual([{ do: 'message', from: 'vasko', text: 'hi' }]);
    expect(qs.objectiveText()).toBe('Go to Test Street');
    expect(qs.marker()).toEqual({ x: 1000, y: 0, radius: 5 * M, kind: 'place' });
    expect(qs.isAvailable('q')).toBe(false);
  });

  it('GO_TO_LOCATION completes inside the radius and honours vehicle / wanted conditions', () => {
    const qs = new QuestSystem(host, [
      quest('q', [
        { type: 'GO_TO_LOCATION', at: at(1, 0), radius: 5, text: 'a' },
        { type: 'GO_TO_LOCATION', at: at(2, 0), radius: 5, inVehicle: 'cab', maxWanted: 0, text: 'b' },
      ]),
    ]);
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
    expect(qs.active!.hint).toBe('Bring the right vehicle');
    host.player.vehicleTag = 'cab';
    host.wanted = 2;
    tick(qs);
    expect(qs.active!.hint).toBe('Lose the cops first');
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
    host.entities.set('coupe', { exists: true, alive: true, x: 40, y: 50, hostile: false });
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

  it('ELIMINATE_TARGET tracks the remaining targets across several groups', () => {
    const qs = new QuestSystem(host, [quest('q', [{ type: 'ELIMINATE_TARGET', tag: 'boss,guns', text: '{n} left' }])]);
    host.targets = [{ tag: 'boss', x: 500, y: 0 }, { tag: 'guns', x: 90, y: 0 }, { tag: 'guns', x: 300, y: 0 }, { tag: 'bystander', x: 1, y: 1 }];
    qs.start('q');
    tick(qs);
    expect(qs.objectiveText()).toBe('3 left');
    expect(qs.marker()).toEqual({ x: 90, y: 0, radius: 0, kind: 'target' }); // nearest one
    host.targets = host.targets.filter((t) => t.x !== 90);
    tick(qs);
    expect(qs.objectiveText()).toBe('2 left');
    host.targets = [{ tag: 'bystander', x: 1, y: 1 }];
    tick(qs);
    expect(qs.active).toBeNull();
    expect(host.ended[0]!.result).toBe('completed');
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
    host.entities.set('cab', { exists: true, alive: true, x: 10, y: 20, hostile: false });
    expect(qs.marker()).toEqual({ x: 10, y: 20, radius: 0, kind: 'vehicle' }); // on foot: go back to the car
    host.moveTo(3, 0);
    tick(qs);
    expect(qs.active!.hint).toBe('Bring the vehicle');
    host.player.vehicleTag = 'cab';
    expect(qs.marker()).toEqual({ x: 3000, y: 0, radius: 8 * M, kind: 'place' });
    tick(qs);
    expect(qs.active!.hint).toBe('Your passenger is not on board');
    host.passengers = ['courier'];
    host.wanted = 1;
    tick(qs);
    expect(qs.active!.hint).toBe('Lose the cops first');
    host.wanted = 0;
    host.player.speed = 12 * M;
    tick(qs);
    expect(qs.active!.hint).toBe('Stop the vehicle');
    host.player.speed = 1 * M;
    tick(qs);
    expect(qs.active).toBeNull();
  });

  it('TALK_TO_NPC offers the dialog for the tagged NPC and advances when it ends', () => {
    const qs = new QuestSystem(host, [
      quest('q', [{ type: 'TALK_TO_NPC', tag: 'kiro', dialog: 'confront', text: 'talk', onDone: [{ do: 'makeHostile', tag: 'kiro' }] }, { type: 'ELIMINATE_TARGET', tag: 'kiro', text: 'fight' }]),
    ]);
    host.entities.set('kiro', { exists: true, alive: true, x: 70, y: 80, hostile: false });
    host.targets = [{ tag: 'kiro', x: 70, y: 80 }];
    qs.start('q');
    expect(qs.dialogFor('kiro')).toBe('confront');
    expect(qs.dialogFor('someone-else')).toBeNull();
    expect(qs.marker()).toEqual({ x: 70, y: 80, radius: 0, kind: 'person' });
    host.bus.emit('DIALOG_ENDED', { dialog: 'unrelated', outcome: '' });
    tick(qs);
    expect(qs.active!.index).toBe(0);
    host.bus.emit('DIALOG_ENDED', { dialog: 'confront', outcome: 'firefight' });
    tick(qs);
    expect(qs.active!.index).toBe(1);
    expect(host.actions).toContainEqual({ do: 'makeHostile', tag: 'kiro' });
    expect(qs.dialogFor('kiro')).toBeNull();
  });

  it('TALK_TO_NPC is skipped when the contact already turned hostile', () => {
    const qs = new QuestSystem(host, [quest('q', [{ type: 'TALK_TO_NPC', tag: 'kiro', dialog: 'confront', text: 'talk' }, { type: 'SURVIVE_TIMER', seconds: 3, text: 's' }])]);
    host.entities.set('kiro', { exists: true, alive: true, x: 0, y: 0, hostile: true });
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

  it('fails on death, arrest, or the loss of something the step protects', () => {
    const def = quest('q', [
      { type: 'SURVIVE_TIMER', seconds: 30, text: 's', protect: ['van', 'courier'] },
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
    expect(run((h) => h.bus.emit('PLAYER_DIED', { cause: 'bullet' })).ended[0]).toMatchObject({ result: 'failed', reason: 'You were wiped out' });
    expect(run((h) => h.bus.emit('PLAYER_BUSTED', {})).ended[0]!.reason).toBe('You were arrested');
    expect(run((h) => h.bus.emit('VEHICLE_DESTROYED', { vehicle: fakeVehicle('van', 'van'), byPlayer: false })).ended[0]!.reason).toBe('The vehicle was destroyed');
    expect(run((h) => h.bus.emit('NPC_KILLED', { npc: fakeNpc('courier'), byPlayer: false, headshot: false, cause: 'smg' })).events).toEqual(['QUEST_STARTED', 'QUEST_FAILED']);

    // unrelated losses do not fail the mission
    const h = new FakeHost();
    const qs = new QuestSystem(h, [def]);
    qs.start('q');
    h.bus.emit('VEHICLE_DESTROYED', { vehicle: fakeVehicle('random', 'sedan'), byPlayer: true });
    h.bus.emit('NPC_KILLED', { npc: fakeNpc(''), byPlayer: true, headshot: true, cause: 'pistol' });
    expect(qs.active).not.toBeNull();
    qs.dispose();
    h.bus.emit('PLAYER_DIED', { cause: 'x' });
    expect(qs.active).not.toBeNull(); // disposed systems stop listening
  });
});

describe('DialogSystem', () => {
  class Host implements DialogHost {
    effects: DialogEffect[] = [];
    flags: Record<string, unknown> = {};
    blips = 0;
    log: string[] = [];
    applyDialogEffect(e: DialogEffect): void {
      this.effects.push(e);
      if (e.type === 'setFlag') this.flags[e.flag] = e.value;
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
    dialogEnded(id: string, outcome: string): void {
      this.log.push(`end:${id}:${outcome}`);
    }
  }
  const tree: DialogTree = {
    id: 't', start: 'a',
    nodes: {
      a: { speaker: 'vasko', text: 'Hello there, friend.', next: 'b' },
      b: {
        speaker: 'vasko', text: 'Deal?',
        choices: [
          { label: 'Yes', tone: 'accept', next: 'yes' },
          { label: 'More money', tone: 'push', next: 'haggle', hideIfFlag: 'haggled' },
          { label: 'No', tone: 'decline', effects: [{ type: 'outcome', value: 'declined' }] },
        ],
      },
      haggle: { speaker: 'vasko', text: 'Fine.', effects: [{ type: 'bonus', quest: 'q', mult: 1.25 }, { type: 'setFlag', flag: 'haggled', value: true }], next: 'b' },
      yes: { speaker: 'vasko', text: 'Go.', effects: [{ type: 'startQuest', quest: 'q' }, { type: 'outcome', value: 'accepted' }] },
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
    expect(host.effects.map((e) => e.type)).toEqual(['bonus', 'setFlag']);
    d.advance();
    d.advance();
    expect(d.nodeId).toBe('b');
    d.advance();
    expect(d.choices.map((c) => c.label)).toEqual(['Yes', 'No']); // haggling is offered once
    expect(d.choose(0)).toBe(true);
    d.advance();
    d.advance();
    expect(d.active).toBe(false);
    expect(host.effects.map((e) => e.type)).toEqual(['bonus', 'setFlag', 'startQuest']);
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
  it('ships four chained Poligona missions built only from known step types', () => {
    expect(QUESTS.map((q) => q.title)).toEqual(['Tsarigradsko Boost', 'Yellow Cab Hustle', 'Panelka Shakedown', 'Midnight Escape']);
    const used = new Set<string>();
    QUESTS.forEach((q, i) => {
      expect(q.requires).toEqual(i === 0 ? [] : [QUESTS[i - 1]!.id]);
      expect(q.steps.length).toBeGreaterThanOrEqual(3);
      expect(CHARACTER_BY_ID[q.giver]).toBeDefined();
      expect(DIALOG_BY_ID[q.offer]).toBeDefined();
      for (const s of q.steps) {
        expect(STEP_HANDLERS[s.type]).toBeDefined();
        used.add(s.type);
        if (s.dialog) expect(DIALOG_BY_ID[s.dialog]).toBeDefined();
      }
      if (q.rewardWeapon) expect(WEAPON_BY_ID[q.rewardWeapon.weapon]).toBeDefined();
    });
    // between them the missions exercise every objective type
    expect([...used].sort()).toEqual(Object.keys(STEP_HANDLERS).sort());
  });

  it('only references registered vehicles, NPC types, weapons, pickups and characters', () => {
    const actions: QuestAction[] = [];
    for (const q of QUESTS) for (const s of q.steps) actions.push(...(s.onStart ?? []), ...(s.onDone ?? []));
    for (const d of DIALOGS) {
      for (const n of Object.values(d.nodes)) {
        expect(CHARACTER_BY_ID[n.speaker]).toBeDefined();
        const effects = [...(n.effects ?? []), ...(n.choices ?? []).flatMap((c) => c.effects ?? [])];
        for (const e of effects) {
          if (e.type === 'action') actions.push(e.action);
          if (e.type === 'startQuest' || e.type === 'bonus') expect(QUESTS.some((q) => q.id === e.quest)).toBe(true);
        }
      }
    }
    for (const a of actions) {
      if (a.do === 'spawnVehicle' || a.do === 'ambush') expect(VEHICLE_BY_ID[a.vehicle]).toBeDefined();
      if (a.do === 'spawnNpc') expect(NPC_BY_ID[a.npc]).toBeDefined();
      if (a.do === 'spawnPickup') expect(PICKUP_BY_ID[a.pickup]).toBeDefined();
      if (a.do === 'giveWeapon') expect(WEAPON_BY_ID[a.weapon]).toBeDefined();
      if (a.do === 'message') expect(CHARACTER_BY_ID[a.from]).toBeDefined();
    }
    for (const p of WORLD_CONFIG.pickups) expect(PICKUP_BY_ID[p.pickup]).toBeDefined();
    expect(VEHICLE_BY_ID[WORLD_CONFIG.starterVehicle.vehicle]).toBeDefined();
    for (const n of Object.values(NPC_BY_ID)) if (n.weapon) expect(WEAPON_BY_ID[n.weapon]).toBeDefined();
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

  it('starts in front of бл. 55 with the family car parked by the kerb', () => {
    const file = fileURLToPath(new URL('../public/poligona_map.json', import.meta.url));
    const world = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');
    // block numbers repeat across Sofia: the game means Poligona's бл. 55
    const block = world.buildings.find((b) => b.houseNumber === 'бл. 55' && inHomeArea(b.center.x, b.center.y))!;
    const start = world.resolveAnchor(WORLD_CONFIG.playerStart);
    const car = world.resolveAnchor(WORLD_CONFIG.starterVehicle.at);
    const def = VEHICLE_BY_ID[WORLD_CONFIG.starterVehicle.vehicle]!;
    // a few steps from the block, and beside it as the north-looking camera sees it: a start
    // straight behind the block would open on a see-through building
    expect(Math.hypot(start.x - block.center.x, start.y - block.center.y) / M).toBeLessThan(40);
    expect(start.x < block.bbox.minX || start.x > block.bbox.maxX).toBe(true);
    expect(world.isInsideBuilding(start.x, start.y)).toBe(false);
    // the car is yours alone, stands within a few steps, and is off the tarmac along its whole length
    expect(def.trafficWeight + def.parkedWeight).toBe(0);
    expect(def.colors).toHaveLength(1);
    const gap = Math.hypot(car.x - start.x, car.y - start.y) / M;
    expect(gap).toBeGreaterThan(def.length / 2 + 1);
    expect(gap).toBeLessThan(12);
    for (const along of [-def.length / 2, 0, def.length / 2]) {
      const x = car.x + Math.cos(car.angle) * along * M,
        y = car.y + Math.sin(car.angle) * along * M;
      expect(world.isInsideBuilding(x, y)).toBe(false);
      expect(world.roadClearance(x, y, 12 * M, (r) => r.drivable)).toBeGreaterThan((def.width / 2) * M);
    }
    // parallel to the street it is parked on
    const street = world.nav.nearestEdge(car.x, car.y, 12 * M)!.edge;
    expect(Math.abs(Math.cos(car.angle) * street.dirX + Math.sin(car.angle) * street.dirY)).toBeGreaterThan(0.99);
  });

  it('anchors every objective to the real Poligona map: on the map, out of walls, reachable by road', () => {
    const file = fileURLToPath(new URL('../public/poligona_map.json', import.meta.url));
    const world = new WorldMap(parseOsm(JSON.parse(readFileSync(file, 'utf8')) as OsmData), 'baked');
    const anchors: { name: string; spec: AnchorSpec }[] = [
      { name: 'player start', spec: WORLD_CONFIG.playerStart },
      { name: 'home car', spec: WORLD_CONFIG.starterVehicle.at },
      { name: 'hospital', spec: WORLD_CONFIG.hospital },
      { name: 'police', spec: WORLD_CONFIG.policeStation },
    ];
    for (const p of WORLD_CONFIG.pickups) anchors.push({ name: 'pickup ' + p.pickup, spec: p.at });
    for (const q of QUESTS) {
      anchors.push({ name: q.id + ' payphone', spec: q.payphone });
      q.steps.forEach((s, i) => {
        if (s.at) anchors.push({ name: `${q.id} step ${i}`, spec: s.at });
        for (const a of [...(s.onStart ?? []), ...(s.onDone ?? [])]) if ('at' in a) anchors.push({ name: `${q.id} step ${i} ${a.do}`, spec: a.at });
      });
    }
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
    for (const name of ['Shell', 'Gabco', 'Liguria', 'McDonald', 'Печатница на БНБ', 'Касов център на БНБ', 'Бизнес Център Евротур', 'Зора', 'кв. Полигона', 'СБАЛОБ|Очна Болница']) {
      expect(world.findLandmark(name), name).not.toBeNull();
    }
    for (const street of ['Иван Абаджиев', 'Петър Протич', 'Проф. Петър Мутафчиев', 'Посланик Джеймс Пардю', 'Цариградско шосе']) {
      expect(world.roads.some((r) => r.drivable && r.name.includes(street)), street).toBe(true);
    }
    // the four payphones are spread across the district
    const phones = QUESTS.map((q) => world.resolveAnchor(q.payphone));
    for (let i = 0; i < phones.length; i++) {
      for (let j = i + 1; j < phones.length; j++) {
        expect(Math.hypot(phones[i]!.x - phones[j]!.x, phones[i]!.y - phones[j]!.y) / M).toBeGreaterThan(60);
      }
    }
  });
});

import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math';
import { ACHIEVEMENTS } from '../src/data/achievements';
import type { Action } from '../src/data/actions';
import ART_FILES from '../src/data/artFiles.json';
import { AIRPORTS } from '../src/data/airports';
import { CAR_PARTS } from '../src/data/carParts';
import type { CarPartDef } from '../src/data/carParts';
import { CHARACTERS } from '../src/data/characters';
import { PEOPLE_MODELS, bodyOf } from '../src/data/people';
import { DAILY_ISSUES } from '../src/data/daily';
import { DIALOGS, DIALOG_BY_ID } from '../src/data/dialogs';
import type { DialogTree } from '../src/data/dialogs';
import { GEAR, THROWERS } from '../src/data/frost';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHAINS } from '../src/data/chains';
import { INTERIORS, PLACE_MARKS } from '../src/data/interiors';
import { ITEMS } from '../src/data/items';
import { JOB_TEMPLATES } from '../src/data/jobs';
import type { JobTemplate } from '../src/data/jobs';
import { NPC_TYPES } from '../src/data/npcs';
import { QUESTS } from '../src/data/quests';
import type { QuestDef, QuestStepDef, QuestStepType } from '../src/data/quests';
import { SHOPS } from '../src/data/shops';
import { PHASES } from '../src/data/timeOfDay';
import { VEHICLES } from '../src/data/vehicles';
import type { VehicleDef } from '../src/data/vehicles';
import { VIEWS } from '../src/data/views';
import { PICKUPS } from '../src/data/world';
import { WRITTEN } from '../src/data/written';
import { VEHICLE_FEATURES_3D } from '../src/render/three/vehicleModel';
import { makeJob } from '../src/systems/JobGenerator';
import { STEP_TARGETS, questProblems } from '../src/systems/quest/check';
import type { PlaceSource } from '../src/systems/JobGenerator';
import type { Place } from '../src/world/Places';

/**
 * Mistakes in the registries that the game itself hides: a lookup by id keeps the last of two
 * entries, an unknown vehicle becomes another one, an unknown feature is not drawn, and a step
 * with no target counts as done. Each check returns its problems, so the broken fixtures below
 * prove that it finds them. Held elsewhere: crews, the actions of missions and dialog branches
 * (quest.test.ts), horns and engines (sounds.test.ts), planes at their stands (planes.test.ts),
 * shops (interiors.test.ts), the actions and places of jobs (jobs.test.ts).
 */

// ---- ids

function idProblems(registry: string, list: readonly { id: string }[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  list.forEach(({ id }, i) => {
    if (!id.trim()) out.push(`${registry}: entry ${i} has no id`);
    else if (seen.has(id)) out.push(`${registry}: id '${id}' is used twice`);
    seen.add(id);
  });
  return out;
}

const REGISTRIES: [name: string, list: readonly { id: string }[]][] = [
  ['vehicles', VEHICLES],
  ['car parts', CAR_PARTS.parts],
  ['quests', QUESTS],
  ['jobs', JOB_TEMPLATES],
  ['dialogs', DIALOGS],
  ['characters', CHARACTERS],
  ['npc types', NPC_TYPES],
  ['pickups', PICKUPS],
  ['airports', AIRPORTS],
  ['shops', SHOPS],
  ['interiors', INTERIORS],
  ['throwers', THROWERS],
  ['gear', GEAR],
  ['items', ITEMS],
  ['achievements', ACHIEVEMENTS],
  ['parts of the day', PHASES],
  ['views', VIEWS],
];

describe('Registry ids', () => {
  it.each(REGISTRIES)('%s: each entry has an id of its own', (name, list) => {
    expect(list.length).toBeGreaterThan(0);
    expect(idProblems(name, list)).toEqual([]);
  });

  it('finds an id used twice and an empty one', () => {
    expect(idProblems('vehicles', [...VEHICLES, VEHICLES[0]!])).toEqual([`vehicles: id '${VEHICLES[0]!.id}' is used twice`]);
    expect(idProblems('quests', [{ id: 'a' }, { id: '' }, { id: ' ' }])).toEqual(['quests: entry 1 has no id', 'quests: entry 2 has no id']);
  });
});

// ---- the order of jobs: the seed picks by position

describe('Job groups', () => {
  const isTemplates = (x: unknown): x is JobTemplate[] => Array.isArray(x) && x.some((t: unknown) => typeof t === 'object' && t !== null && 'variants' in t);
  /** Every list of templates in src/data/jobs/ (`places.ts` has only kinds of places), read from the folder so that a new file counts too. */
  const groups = Object.entries(import.meta.glob<Record<string, unknown>>('../src/data/jobs/*.ts', { eager: true })).flatMap(([file, module]) =>
    Object.values(module)
      .filter(isTemplates)
      .map((list) => ({ file, ids: list.map((t) => t.id) })),
  );
  const ids = JOB_TEMPLATES.map((t) => t.id);
  const byHand = ids.length - WRITTEN.templates.length;

  it('are each joined whole and in their own order, and nothing is joined from elsewhere', () => {
    expect(groups.length).toBeGreaterThan(0);
    for (const g of groups) {
      const from = ids.indexOf(g.ids[0]!);
      expect(from, `${g.file} is joined in JOB_TEMPLATES`).toBeGreaterThanOrEqual(0);
      expect(ids.slice(from, from + g.ids.length), g.file).toEqual(g.ids);
    }
    expect(groups.reduce((n, g) => n + g.ids.length, 0)).toBe(byHand);
  });

  it('come before the jobs of the writers’ room, which are last and in the order they were kept', () => {
    expect(ids.slice(byHand)).toEqual(WRITTEN.templates.map((t) => t.id));
  });
});

// ---- vehicles

const FEATURES: ReadonlySet<string> = new Set(Object.keys(VEHICLE_FEATURES_3D));

function vehicleProblems(list: readonly VehicleDef[]): string[] {
  const out: string[] = [];
  const byId = new Map(list.map((d) => [d.id, d]));
  for (const d of list) {
    const say = (what: string): number => out.push(`vehicles: '${d.id}' ${what}`);
    for (const f of d.features) if (!FEATURES.has(f)) say(`has an unknown feature '${f}'`);
    // buildVehicle hands these to a model of their own, which reads no features
    if ((d.bike || d.plane) && d.features.length) say('has features its own model never draws');
    if (d.bike && d.plane) say('is a bike and a plane at once');
    // the end of a vehicle's row is its flight or its hose, never both (src/net/vehicleRow.ts):
    // a flying fire engine needs the protocol extended first
    if (d.plane && d.hose) say('has flight and a hose, and its network row holds only one');
    if (d.tows) {
      const trailer = byId.get(d.tows.trailer);
      if (!trailer) say(`tows a missing vehicle '${d.tows.trailer}'`);
      else if (!trailer.towed) say(`tows '${trailer.id}', which is no trailer`);
    }
  }
  return out;
}

/** A part that needs a feature nobody draws would never be on any car. */
const partProblems = (parts: readonly CarPartDef[]): string[] =>
  parts.flatMap((p) => (p.needs ?? []).filter((f) => !FEATURES.has(f)).map((f) => `car parts: '${p.id}' needs an unknown feature '${f}'`));

describe('Vehicle references', () => {
  const car = VEHICLES.find((d) => !d.bike && !d.plane && !d.tows && !d.towed)!;
  const tractor = VEHICLES.find((d) => d.tows)!;
  const trailer = VEHICLES.find((d) => d.towed)!;
  const bike = VEHICLES.find((d) => d.bike)!;
  const plane = VEHICLES.find((d) => d.plane)!;
  const hose = VEHICLES.find((d) => d.hose)!.hose;

  it('every feature is drawn, every trailer is there, and the network can tell each one', () => {
    expect(vehicleProblems(VEHICLES)).toEqual([]);
    expect(partProblems(CAR_PARTS.parts)).toEqual([]);
  });

  const BROKEN: [what: string, list: VehicleDef[], problem: string][] = [
    ['an unknown feature on a car', [{ ...car, id: 'x', features: ['mirrors', 'miror'] }], "vehicles: 'x' has an unknown feature 'miror'"],
    ['an unknown feature on a trailer', [{ ...trailer, id: 'x', features: ['toString'] }], "vehicles: 'x' has an unknown feature 'toString'"],
    ['a feature on a plane', [{ ...plane, id: 'x', features: ['mirrors'] }], "vehicles: 'x' has features its own model never draws"],
    ['a feature on a bike', [{ ...bike, id: 'x', features: ['mirrors'] }], "vehicles: 'x' has features its own model never draws"],
    ['a bike that is a plane', [{ ...plane, id: 'x', bike: bike.bike }], "vehicles: 'x' is a bike and a plane at once"],
    ['a plane with a hose', [{ ...plane, id: 'x', hose }], "vehicles: 'x' has flight and a hose, and its network row holds only one"],
    ['a missing trailer', [{ ...tractor, id: 'x', tows: { trailer: 'gone', at: 1 } }], "vehicles: 'x' tows a missing vehicle 'gone'"],
    ['a car in place of a trailer', [car, { ...tractor, id: 'x', tows: { trailer: car.id, at: 1 } }], `vehicles: 'x' tows '${car.id}', which is no trailer`],
  ];
  it.each(BROKEN)('finds %s', (_, list, problem) => {
    expect(vehicleProblems(list)).toEqual([problem]);
  });

  it('finds a car part that needs an unknown feature', () => {
    expect(partProblems([{ ...CAR_PARTS.parts[0]!, id: 'x', needs: ['mirrors', 'gone'] }])).toEqual(["car parts: 'x' needs an unknown feature 'gone'"]);
  });
});

// ---- missions and jobs

/** Whether a yes in the offer starts the quest `id`, a no starts nothing, and no line names another quest. */
function offerProblems(id: string, tree: DialogTree | undefined): string[] {
  if (!tree) return [`quests: '${id}' has no offer`];
  const out: string[] = [];
  const say = (what: string): number => out.push(`dialogs: '${tree.id}' ${what}`);
  for (const n of Object.values(tree.nodes)) {
    for (const a of [...(n.effects ?? []), ...(n.choices ?? []).flatMap((c) => c.effects ?? [])]) {
      if ((a.do === 'startQuest' || a.do === 'bonus') && a.quest !== id) say(`has a ${a.do} for '${a.quest}', not '${id}'`);
    }
  }
  /** Whether the quest is started from a node on, up to the player's next choice. */
  const starts = (from: string | undefined): boolean => {
    const seen = new Set<string>();
    for (let at = from; at && !seen.has(at); ) {
      seen.add(at);
      const n = tree.nodes[at];
      if (n?.effects?.some((a) => a.do === 'startQuest' && a.quest === id)) return true;
      at = n?.choices?.length ? undefined : n?.next;
    }
    return false;
  };
  // only what the player can come to counts
  const reached = new Set([tree.start]);
  let yes = 0;
  for (const at of reached) {
    const n = tree.nodes[at];
    if (!n) continue;
    if (n.next && !n.choices?.length) reached.add(n.next);
    for (const c of n.choices ?? []) {
      for (const to of [c.next, c.tooPoor]) if (to) reached.add(to);
      const started = !!c.effects?.some((a) => a.do === 'startQuest' && a.quest === id) || starts(c.next);
      if (c.tone === 'accept') {
        yes++;
        if (!started) say(`starts nothing on "${c.label}"`);
      } else if (c.tone === 'decline' && started) say(`starts the quest on "${c.label}"`);
    }
  }
  if (!yes) say('has no yes the player can come to');
  return out;
}

const HERE: Place = { spec: { kind: 'rel', u: 0.5, v: 0.5 }, label: 'Тук', x: 0, y: 0, kind: 'block', name: 'Тук' };
/** A map where every place is found at once: what is checked is the template, not the district. */
const ANYWHERE: PlaceSource = { near: () => HERE, around: () => HERE };

describe('Missions and jobs', () => {
  it.each(QUESTS.map((q) => [q.id, q] as const))('mission %s: every step has its target, and the offer starts it', (_, q) => {
    expect(questProblems(q, DIALOG_BY_ID)).toEqual([]);
    expect(offerProblems(q.id, DIALOG_BY_ID[q.offer])).toEqual([]);
  });

  it('every mission of the daily paper: every step has its target, and what is said is its own', () => {
    for (const { missions } of DAILY_ISSUES) {
      for (const { quest, dialogs = [] } of missions) expect(questProblems(quest, Object.fromEntries(dialogs.map((d) => [d.id, d])))).toEqual([]);
    }
  });

  it('every variant of every job: each step has its target, and the offer starts it', () => {
    for (const t of JOB_TEMPLATES) {
      t.variants.forEach((_, vi) => {
        const job = makeJob(t, HERE, ANYWHERE, new Rng(1), `${t.id}/${vi}`, vi);
        expect(job, `${t.id}/${vi} is made`).not.toBeNull();
        const { quest, offer, dialogs, giver } = job!;
        expect(questProblems(quest, Object.fromEntries(dialogs.map((d) => [d.id, d])), [[giver.tag, 'person']])).toEqual([]);
        expect(offerProblems(quest.id, offer)).toEqual([]);
      });
    }
  });

  const at = HERE.spec;
  const quest = (...steps: QuestStepDef[]): QuestDef => ({ id: 'q', title: '', tagline: '', giver: '', reward: 0, steps, completeText: '', failText: '' });

  /** A step as JSON brings it, unchecked: these the compiler would refuse (quest-types.test.ts). */
  const unchecked = (step: { type: QuestStepType; text: string; above?: number; hidden?: boolean }): QuestStepDef => step as QuestStepDef;

  it.each(Object.entries(STEP_TARGETS) as [QuestStepType, (typeof STEP_TARGETS)[QuestStepType]][])('finds a %s without its target', (type, { needs }) => {
    expect(questProblems(quest(unchecked({ type, text: '' })), {})).toEqual(needs.map((group) => `quests: 'q' step 0 ${type}: no ${group.join(' or ')}`));
  });

  it('takes a step that is only about height, as a take-off is', () => {
    expect(questProblems(quest({ type: 'GO_TO_LOCATION', text: '', above: 60 }), {})).toEqual([]);
    expect(questProblems(quest({ type: 'GO_TO_LOCATION', text: '', above: 0 }), {})).toHaveLength(1);
  });

  const BROKEN: [what: string, steps: QuestStepDef[], problem: string][] = [
    ...((): [string, QuestStepDef[], string][] => {
      const lend = (vehicle: string, count = 1): Action[] => [
        { do: 'spawnVehicle', tag: 'own', vehicle, at, keys: true },
        { do: 'spawnVehicle', tag: 'car', vehicle: 'golf', at },
        { do: 'spawnNpc', tag: 'crowd', npc: 'civilian', at, count },
      ];
      return [
        ['a car lifted with no crane', [{ type: 'LIFT_VEHICLE', text: '', tag: 'car', inVehicle: 'own', onStart: lend('conecto') }], "step 0 LIFT_VEHICLE: inVehicle: 'conecto' has no crane to carry 'car'"],
        ['water from no cannon', [{ type: 'SPRAY', text: '', at, seconds: 3, inVehicle: 'own', onStart: lend('towtruck') }], "step 0 SPRAY: inVehicle: 'towtruck' has no water cannon"],
        ['a crowd in a small car', [{ type: 'PICK_UP', text: '', tag: 'crowd', inVehicle: 'own', onStart: lend('learner', 8) }], "step 0 PICK_UP: 8 people do not fit in a 'learner' (3 beside the driver)"],
      ];
    })(),
    ['a round of no stops', [{ type: 'VISIT_ALL', text: '', stops: [] }], 'step 0 VISIT_ALL: no stops'],
    ['a wait of no time', [{ type: 'SURVIVE_TIMER', text: '', seconds: 0 }], 'step 0 SURVIVE_TIMER: no seconds'],
    ['a riddle with no place', [unchecked({ type: 'GO_TO_LOCATION', text: '', above: 60, hidden: true })], 'step 0 GO_TO_LOCATION: no at for its ring or its clues'],
    ['a rival nobody put there', [{ type: 'RACE', text: '', at, tag: 'rival' }], "step 0 RACE: tag 'rival' is nothing put in the world before it"],
    [
      'a car put there too late',
      [{ type: 'WRECK_VEHICLE', text: '', tag: 'jet', onDone: [{ do: 'spawnVehicle', tag: 'jet', vehicle: 'taxi', at }] }],
      "step 0 WRECK_VEHICLE: tag 'jet' is nothing put in the world before it",
    ],
    [
      'a person in place of a car',
      [{ type: 'FOLLOW', text: '', at, tag: 'man', onStart: [{ do: 'spawnNpc', tag: 'man', npc: 'civilian', at }] }],
      "step 0 FOLLOW: tag 'man' is a person, not a vehicle",
    ],
    ['a passenger nobody put there', [{ type: 'DELIVER_VEHICLE', text: '', at, withNpc: 'gran' }], "step 0 DELIVER_VEHICLE: withNpc 'gran' is nothing put in the world before it"],
    ['a protected car nobody put there', [{ type: 'LOSE_WANTED_LEVEL', text: '', protect: ['van'] }], "step 0 LOSE_WANTED_LEVEL: protect 'van' is nothing put in the world before it"],
    ['an action on nobody', [{ type: 'WAIT_AT', text: '', at, onDone: [{ do: 'dismiss', tag: 'gran' }] }], "step 0 WAIT_AT: dismiss 'gran' is nothing put in the world before it"],
    ['an unknown type of car', [{ type: 'STEAL_VEHICLE', text: '', tag: 'cab', vehicleType: 'gone' }], "step 0 STEAL_VEHICLE: no vehicle 'gone'"],
    [
      'an unknown dialog',
      [{ type: 'TALK_TO_NPC', text: '', tag: 'man', dialog: 'gone', onStart: [{ do: 'spawnNpc', tag: 'man', npc: 'civilian', at }] }],
      "step 0 TALK_TO_NPC: no dialog 'gone'",
    ],
    [
      'an unknown character',
      [{ type: 'WAIT_AT', text: '', at, onStart: [{ do: 'spawnNpc', tag: 'man', npc: 'civilian', at, character: 'gone' }] }],
      "step 0 WAIT_AT: no character 'gone'",
    ],
  ];
  it.each(BROKEN)('finds %s', (_, steps, problem) => {
    expect(questProblems(quest(...steps), {})).toEqual([`quests: 'q' ${problem}`]);
  });

  it('finds a quest of no steps', () => {
    expect(questProblems(quest(), {})).toEqual(["quests: 'q' has no steps"]);
  });

  /** An offer of one question, whose yes goes to `go` and whose no goes to `no`. */
  const offer = (go: Action[], no: Action[] = []): DialogTree => ({
    id: 'o',
    start: 'a',
    nodes: {
      a: { speaker: '', text: '', next: 'b' },
      b: { speaker: '', text: '', choices: [{ label: 'yes', tone: 'accept', next: 'go' }, { label: 'no', tone: 'decline', next: 'no' }] },
      go: { speaker: '', text: '', next: 'end' },
      end: { speaker: '', text: '', effects: go },
      no: { speaker: '', text: '', effects: no },
    },
  });

  it('finds an offer that starts nothing, another quest, or the quest on a no', () => {
    const start: Action = { do: 'startQuest', quest: 'q' };
    expect(offerProblems('q', offer([start]))).toEqual([]);
    expect(offerProblems('q', undefined)).toEqual(["quests: 'q' has no offer"]);
    expect(offerProblems('q', offer([]))).toEqual(['dialogs: \'o\' starts nothing on "yes"']);
    expect(offerProblems('q', offer([{ do: 'startQuest', quest: 'other' }]))).toEqual(["dialogs: 'o' has a startQuest for 'other', not 'q'", 'dialogs: \'o\' starts nothing on "yes"']);
    expect(offerProblems('q', offer([start, { do: 'bonus', quest: 'other', mult: 2 }]))).toEqual(["dialogs: 'o' has a bonus for 'other', not 'q'"]);
    expect(offerProblems('q', offer([start], [start]))).toEqual(['dialogs: \'o\' starts the quest on "no"']);
    // the yes is there, but nothing leads to it
    expect(offerProblems('q', { ...offer([start]), start: 'no' })).toEqual(["dialogs: 'o' has no yes the player can come to"]);
  });

  it("every chain has its emblem among the files we serve, one that scales, and the maps a sign for every kind of place", () => {
    for (const ch of CHAINS) {
      expect(ch.logo.src, ch.id).toMatch(/^\/logos\/[a-z]+\.svg$/);
      const file = fileURLToPath(new URL(`../public${ch.logo.src}`, import.meta.url));
      expect(existsSync(file), ch.logo.src).toBe(true);
      const svg = readFileSync(file, 'utf8');
      const box = /viewBox="([-\d. ]+)"/.exec(svg)?.[1]?.trim().split(/\s+/).map(Number);
      expect(box, ch.id).toHaveLength(4);
      // as wide for its height as the data says, or it is drawn squeezed
      expect(box![2]! / box![3]!, ch.id).toBeCloseTo(ch.logo.wide, 1);
      expect(svg, ch.id).not.toMatch(/<script|<image/);
    }
    for (const def of INTERIORS) if (def.mark) expect(Object.keys(PLACE_MARKS), def.id).toContain(def.mark);
  });

  it('a character that names the body it wears names one that is built, of its own sex', () => {
    for (const c of CHARACTERS) {
      if (!c.wears) continue;
      const body = (PEOPLE_MODELS.bodies as Record<string, { set: string }>)[c.wears];
      expect(body, `${c.id}: ${c.wears}`).toBeTruthy();
      expect(body!.set, c.id).toBe(c.body);
      expect(bodyOf('pensioner', 7, c.id), c.id).toBe(c.wears);
    }
  });

  it("the story's painted pictures are all there, each is shown somewhere, and none is too heavy for a phone", () => {
    const shown = [...CHARACTERS.map((c) => c.art), ...QUESTS.flatMap((q) => [q.cover, q.finale])].filter((n) => n !== undefined);
    expect(Object.keys(ART_FILES).sort()).toEqual([...new Set<string>(shown)].sort());
    const dir = fileURLToPath(new URL('../public/art/', import.meta.url));
    expect(readdirSync(dir).sort()).toEqual(Object.values(ART_FILES).sort());
    for (const file of Object.values(ART_FILES)) expect(statSync(dir + file).size, file).toBeLessThan(400_000);
  });

});

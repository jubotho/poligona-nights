import { describe, expect, it } from 'vitest';
import type { JobStep } from '../src/data/jobs';
import type { QuestStepDef } from '../src/data/quests';
import type { AnchorSpec } from '../src/world/WorldMap';

/**
 * What the compiler holds quest and job steps to. `npm run typecheck` is the test: an
 * `@ts-expect-error` with no error under it fails there. Vitest strips the types, so the one
 * check it runs only keeps the lists in use. What the types cannot say is in registries.test.ts.
 */

const at: AnchorSpec = { kind: 'rel', u: 0.5, v: 0.5 };
const text = '';

const STEPS: QuestStepDef[] = [
  // somewhere, or only a height, with any of the conditions
  { type: 'GO_TO_LOCATION', text, at, radius: 5, inVehicle: 'cab', maxWanted: 0, hidden: true, clues: [''] },
  { type: 'GO_TO_LOCATION', text, above: 60, by: ['plane'], protect: ['jet'] },
  { type: 'GO_TO_LOCATION', text, below: 200 },
  { type: 'WAIT_AT', text, at, within: 60, onFoot: true, maxKmh: 40, onDone: [{ do: 'dismiss', tag: 'gran' }] },
  { type: 'STEAL_VEHICLE', text, tag: 'cab' },
  { type: 'STEAL_VEHICLE', text, vehicleType: 'taxi' },
  { type: 'DELIVER_VEHICLE', text, at, tag: 'cab' },
  { type: 'DELIVER_VEHICLE', text, at, withNpc: 'gran' },
  { type: 'CATCH', text, tag: 'kolyo', at, onFoot: true },
  { type: 'SHADOW', text, tag: 'gosho', at, radius: 40, seconds: 8, pace: 1, orElse: [{ do: 'note', fact: 'seen' }] },
  { type: 'TALK_TO_NPC', text, tag: 'niki', dialog: 'found', at, hidden: true, clues: [''] },
  { type: 'COLLECT', text, tag: 'letters', at, radius: 30, search: true, onStart: [{ do: 'spawnPickup', tag: 'letters', pickup: 'letter', at, count: 5, spread: 30 }] },
  { type: 'ASK_ALL', text, at, people: [{ tag: 'pena', dialog: 'pena' }, { tag: 'bobi', dialog: 'bobi', note: 'heard' }] },
  { type: 'CHOOSE_ONE', text, people: [{ tag: 'bobi', dialog: 'did', note: 'right' }, { tag: 'sasho', dialog: 'did_not', note: 'wrong' }] },

  // a field the kind cannot do without
  // @ts-expect-error neither a place nor a height
  { type: 'GO_TO_LOCATION', text },
  // @ts-expect-error no dialog
  { type: 'TALK_TO_NPC', text, tag: 'man' },
  // @ts-expect-error neither a car nor a type of car
  { type: 'STEAL_VEHICLE', text, at },
  // @ts-expect-error neither a car nor a passenger
  { type: 'DELIVER_VEHICLE', text, at },
  // @ts-expect-error no place to bring it to
  { type: 'DELIVER_VEHICLE', text, tag: 'cab' },
  // @ts-expect-error no seconds
  { type: 'SURVIVE_TIMER', text },
  // @ts-expect-error nothing to find
  { type: 'FIND_ITEM', text, at },
  // @ts-expect-error no place
  { type: 'WAIT_AT', text, seconds: 3 },
  // @ts-expect-error no place
  { type: 'LOOK_AT', text, seconds: 3 },
  // @ts-expect-error no place
  { type: 'PHOTO_OF', text, radius: 50 },
  // @ts-expect-error no stops
  { type: 'VISIT_ALL', text, radius: 8 },
  // @ts-expect-error no car to follow
  { type: 'FOLLOW', text, at },
  // @ts-expect-error no finish
  { type: 'RACE', text, tag: 'rival' },
  // @ts-expect-error no vehicle
  { type: 'WRECK_VEHICLE', text },
  // @ts-expect-error nobody to catch
  { type: 'CATCH', text, at },
  // @ts-expect-error nowhere they walk to
  { type: 'SHADOW', text, tag: 'gosho' },
  // @ts-expect-error nothing to gather
  { type: 'COLLECT', text, at },
  // @ts-expect-error nobody to ask
  { type: 'ASK_ALL', text, at },
  // @ts-expect-error a talk for each of them
  { type: 'CHOOSE_ONE', text, people: [{ tag: 'bobi' }] },

  // a field of another kind
  // @ts-expect-error stops are for VISIT_ALL
  { type: 'PHOTO_OF', text, at, stops: [at] },
  // @ts-expect-error a place is not a stop
  { type: 'VISIT_ALL', text, stops: [at], at },
  // @ts-expect-error nobody drives here
  { type: 'WAIT_AT', text, at, pace: 1 },
  // @ts-expect-error a race carries nobody
  { type: 'RACE', text, at, tag: 'rival', withNpc: 'gran' },
  // @ts-expect-error a riddle needs its place
  { type: 'GO_TO_LOCATION', text, above: 60, hidden: true },
  // @ts-expect-error no such kind
  { type: 'FLY_TO', text, at },
];

const JOB_STEPS: JobStep[] = [
  { type: 'GO_TO_LOCATION', text, at: '$to', leg: { base: 45, perKm: 80 } },
  { type: 'VISIT_ALL', text, stops: ['$a', '$b'] },
  { type: 'FIND_ITEM', text, at: '$area', tag: '@cat', onStart: [{ do: 'spawnPickup', tag: '@cat', pickup: 'lost_item', at: '$cat' }] },
  { type: 'TALK_TO_NPC', text, tag: '@man', say: [''], speaker: 'andy' },
  { type: 'TALK_TO_NPC', text, tag: '@man', dialog: 'offer' },

  // @ts-expect-error a place is written $name
  { type: 'GO_TO_LOCATION', text, at: 'to' },
  // @ts-expect-error stops are for VISIT_ALL, in a job too
  { type: 'PHOTO_OF', text, at: '$to', stops: ['$a'] },
  // @ts-expect-error neither a dialog nor what they say
  { type: 'TALK_TO_NPC', text, tag: '@man' },
  // @ts-expect-error nobody says it
  { type: 'TALK_TO_NPC', text, tag: '@man', say: [''] },
  // @ts-expect-error a generated conversation needs at least one line
  { type: 'TALK_TO_NPC', text, tag: '@man', say: [], speaker: 'andy' },
  // @ts-expect-error only someone you talk to says something
  { type: 'WAIT_AT', text, at: '$to', say: [''], speaker: 'andy' },
];

/** Code may read any field of a step of any kind, and `type` narrows it. */
function read(step: QuestStepDef): AnchorSpec[] {
  if (step.type === 'PHOTO_OF') return [step.at];
  if (step.type === 'VISIT_ALL') return step.stops;
  return step.at ? [step.at] : (step.stops ?? []);
}

describe('Step types', () => {
  it('are held by the typecheck, and leave every field readable', () => {
    expect(STEPS.slice(0, 2).map(read)).toEqual([[at], []]);
    expect(JOB_STEPS.length).toBeGreaterThan(0);
  });
});

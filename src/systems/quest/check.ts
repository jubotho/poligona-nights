import { CHARACTER_BY_ID } from '../../data/characters';
import type { DialogTree } from '../../data/dialogs';
import { LOSABLE } from '../../data/quests';
import type { QuestDef, QuestStepDef, QuestStepType, StepAction } from '../../data/quests';
import { TOWING } from '../../data/towing';
import { VEHICLE_BY_ID } from '../../data/vehicles';
import { WORLD_CONFIG } from '../../data/world';
import { factsRead, questWays } from './ways';
import type { QuestWay } from './ways';

type Thing = 'vehicle' | 'person' | 'pickup';

/**
 * What a step of each kind cannot do without: one field of every group. `tag` is what kind of
 * thing its tag names. Without its target a step is done at once, or never.
 */
export const STEP_TARGETS: Record<QuestStepType, { needs: (keyof QuestStepDef)[][]; tag?: Thing }> = {
  // somewhere, or only so high or low (a take-off)
  GO_TO_LOCATION: { needs: [['at', 'above', 'below']], tag: 'pickup' },
  TALK_TO_NPC: { needs: [['tag'], ['dialog']], tag: 'person' },
  STEAL_VEHICLE: { needs: [['tag', 'vehicleType']], tag: 'vehicle' },
  LOSE_WANTED_LEVEL: { needs: [] },
  // a car brought, or someone carried
  DELIVER_VEHICLE: { needs: [['at'], ['tag', 'withNpc']], tag: 'vehicle' },
  SURVIVE_TIMER: { needs: [['seconds']] },
  FIND_ITEM: { needs: [['at'], ['tag']], tag: 'pickup' },
  WAIT_AT: { needs: [['at']] },
  LOOK_AT: { needs: [['at']] },
  PHOTO_OF: { needs: [['at']] },
  VISIT_ALL: { needs: [['stops']] },
  FOLLOW: { needs: [['at'], ['tag']], tag: 'vehicle' },
  RACE: { needs: [['at'], ['tag']], tag: 'vehicle' },
  WRECK_VEHICLE: { needs: [['tag']], tag: 'vehicle' },
  LEAVE_VEHICLE: { needs: [['tag']], tag: 'vehicle' },
  ASK_ALL: { needs: [['people']] },
  CHOOSE_ONE: { needs: [['people']] },
  COLLECT: { needs: [['tag']], tag: 'pickup' },
  CATCH: { needs: [['tag']], tag: 'person' },
  SHADOW: { needs: [['at'], ['tag']], tag: 'person' },
  PICK_UP: { needs: [['tag']], tag: 'person' },
  LIFT_VEHICLE: { needs: [['tag'], ['inVehicle']], tag: 'vehicle' },
  SPRAY: { needs: [['at', 'tag'], ['seconds'], ['inVehicle']], tag: 'vehicle' },
};
/** Kinds done standing before someone: never from behind a wheel. */
const ON_FOOT: QuestStepType[] = ['TALK_TO_NPC', 'ASK_ALL', 'CHOOSE_ONE', 'CATCH', 'SHADOW', 'LEAVE_VEHICLE', 'WRECK_VEHICLE'];

/** Said at all: not left out, not an empty text or list, not zero. */
const given = (x: unknown): boolean => (Array.isArray(x) ? x.length > 0 : typeof x === 'number' ? x > 0 : !!x);

/**
 * What is wrong with a quest's steps, on every way through it (`ways.ts`): a step of one branch
 * may not lean on what only another branch put in the world. `onStreet`: what stands in the
 * world before it starts (a job's giver).
 */
export function questProblems(q: QuestDef, dialogs: Record<string, DialogTree>, onStreet: [tag: string, is: Thing][] = []): string[] {
  const out = new Set<string>();
  if (!q.steps.length) out.add(`quests: '${q.id}' has no steps`);
  const { ways, more } = questWays(q, dialogs);
  if (more) out.add(`quests: '${q.id}' branches too much: ${ways.length} ways through it at most`);
  for (const way of ways) wayProblems(q, dialogs, onStreet, way, out);
  if (!more) {
    const noted = new Set(ways.flatMap((w) => w.facts));
    for (const f of factsRead(q)) if (!noted.has(f)) out.add(`quests: '${q.id}' reads '${f}', which nothing notes`);
    for (const f of Object.keys(q.recalls ?? {})) if (!factsRead(q).includes(f)) out.add(`quests: '${q.id}' recalls '${f}', which nothing reads`);
    for (const e of q.endings ?? []) if (!ways.some((w) => w.ending === e.if)) out.add(`quests: '${q.id}' never comes to its ending '${e.if}' (an ending before it takes its place)`);
    q.steps.forEach((s, i) => {
      if (!ways.some((w) => w.steps.some((p) => p.index === i))) out.add(`quests: '${q.id}' step ${i} ${s.type}: is never played`);
    });
  }
  return [...out];
}

function wayProblems(q: QuestDef, dialogs: Record<string, DialogTree>, onStreet: [tag: string, is: Thing][], way: QuestWay, out: Set<string>): void {
  const things = new Map(onStreet);
  /** The models of the vehicles, and how many people share a tag. */
  const models = new Map<string, string>();
  const crowd = new Map<string, number>();
  const holds = (c: { if?: string; unless?: string }, facts: string[]): boolean => (c.if === undefined || facts.includes(c.if)) && (c.unless === undefined || !facts.includes(c.unless));
  for (const played of way.steps) {
    const i = played.index,
      s = q.steps[i]!;
    const say = (what: string): void => void out.add(`quests: '${q.id}' step ${i} ${s.type}: ${what}`);
    const known = (field: string, tag: string | undefined, is?: Thing): void => {
      if (!tag) return;
      const thing = things.get(tag);
      if (!thing) say(`${field} '${tag}' is nothing put in the world before it`);
      else if (is && thing !== is) say(`${field} '${tag}' is a ${thing}, not a ${is}`);
    };
    const act = (list: StepAction[] = [], facts: string[]): void => {
      for (const a of list) {
        if (!holds(a, facts)) continue;
        switch (a.do) {
          case 'spawnVehicle':
          case 'chase':
            things.set(a.tag, 'vehicle');
            models.set(a.tag, a.vehicle);
            break;
          case 'spawnNpc':
            things.set(a.tag, 'person');
            crowd.set(a.tag, (crowd.get(a.tag) ?? 0) + (a.count ?? 1));
            if (a.character && !CHARACTER_BY_ID[a.character]) say(`no character '${a.character}'`);
            break;
          case 'spawnPickup':
            things.set(a.tag, 'pickup');
            break;
          case 'follow':
          case 'runAway':
          case 'walk':
          case 'stay':
          case 'dismiss':
            known(a.do, a.tag, 'person');
            break;
          case 'drive':
          case 'ignite':
          case 'lift':
          case 'setDown':
            known(a.do, a.tag, 'vehicle');
            break;
          case 'despawn':
            known(a.do, a.tag);
            break;
        }
      }
    };
    act(s.onStart, played.start);
    if (way.slips.includes(i)) act(s.orElse, played.start);
    const target = STEP_TARGETS[s.type];
    for (const group of target.needs) if (!group.some((f) => given(s[f]))) say(`no ${group.join(' or ')}`);
    if ((s.hidden || s.search) && !given(s.at)) say('no at for its ring or its clues');
    if (s.vehicleType) {
      if (!VEHICLE_BY_ID[s.vehicleType]) say(`no vehicle '${s.vehicleType}'`);
      // any car of that type becomes the one of the tag
      if (s.tag) {
        things.set(s.tag, 'vehicle');
        models.set(s.tag, s.vehicleType);
      }
    }
    known('tag', s.tag, target.tag);
    known('inVehicle', s.inVehicle, 'vehicle');
    known('withNpc', s.withNpc, 'person');
    for (const tag of s.protect ?? []) known('protect', tag, 'vehicle');
    // what the vehicle it is for must have
    const own = s.inVehicle === undefined ? undefined : VEHICLE_BY_ID[models.get(s.inVehicle) ?? ''];
    if (s.inVehicle !== undefined && (s.onFoot || ON_FOOT.includes(s.type))) say(`inVehicle '${s.inVehicle}' on a step done on foot`);
    if (s.siren && own && !own.siren) say(`siren: '${own.id}' has none`);
    if (own && s.type === 'SPRAY' && !own.hose) say(`inVehicle: '${own.id}' has no water cannon`);
    const load = s.type === 'LIFT_VEHICLE' || (s.type === 'DELIVER_VEHICLE' && s.inVehicle !== undefined && s.tag !== s.inVehicle) ? s.tag : undefined;
    if (load !== undefined && own) {
      const car = VEHICLE_BY_ID[models.get(load) ?? ''];
      if (!own.carries) say(`inVehicle: '${own.id}' has no crane to carry '${load}'`);
      if (car && (car.length > TOWING.fits.length || car.mass > TOWING.fits.mass || car.tows || car.towed)) say(`tag '${load}': a '${car.id}' does not fit on a tow truck`);
    }
    const seats = (own?.seats ?? WORLD_CONFIG.ride.seats) - 1;
    if (own && s.type === 'PICK_UP' && (crowd.get(s.tag) ?? 0) > seats) say(`${crowd.get(s.tag)} people do not fit in a '${own.id}' (${seats} beside the driver)`);
    if (s.dialog && !dialogs[s.dialog]) say(`no dialog '${s.dialog}'`);
    for (const p of s.people ?? []) {
      known('people', p.tag, 'person');
      if (!dialogs[p.dialog]) say(`no dialog '${p.dialog}'`);
    }
    // each is told apart by their tag and by their talk
    if (s.people && (new Set(s.people.map((p) => p.tag)).size < s.people.length || new Set(s.people.map((p) => p.dialog)).size < s.people.length)) say('two of its people share a tag or a dialog');
    if (s.type === 'CHOOSE_ONE' && s.people?.length === 1) say('nobody to choose between: two people or more');
    if (s.orElse && s.within === undefined && s.maxKmh === undefined && !LOSABLE.includes(s.type)) say('orElse with no rule to break: it needs within or maxKmh, or a kind of step that can be lost');
    act(s.onDone, played.done);
  }
}

import type { Action } from '../../data/actions';
import { CHARACTER_BY_ID } from '../../data/characters';
import type { DialogTree } from '../../data/dialogs';
import type { QuestDef, QuestStepDef, QuestStepType } from '../../data/quests';
import { VEHICLE_BY_ID } from '../../data/vehicles';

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
};

/** Said at all: not left out, not an empty text or list, not zero. */
const given = (x: unknown): boolean => (Array.isArray(x) ? x.length > 0 : typeof x === 'number' ? x > 0 : !!x);

/** What is wrong with a quest's steps. `onStreet`: what stands in the world before it starts (a job's giver). */
export function questProblems(q: QuestDef, dialogs: Record<string, DialogTree>, onStreet: [tag: string, is: Thing][] = []): string[] {
  const out: string[] = [];
  const things = new Map(onStreet);
  if (!q.steps.length) out.push(`quests: '${q.id}' has no steps`);
  q.steps.forEach((s, i) => {
    const say = (what: string): number => out.push(`quests: '${q.id}' step ${i} ${s.type}: ${what}`);
    const known = (field: string, tag: string | undefined, is?: Thing): void => {
      if (!tag) return;
      const thing = things.get(tag);
      if (!thing) say(`${field} '${tag}' is nothing put in the world before it`);
      else if (is && thing !== is) say(`${field} '${tag}' is a ${thing}, not a ${is}`);
    };
    const act = (list: Action[] = []): void => {
      for (const a of list) {
        switch (a.do) {
          case 'spawnVehicle':
          case 'chase':
            things.set(a.tag, 'vehicle');
            break;
          case 'spawnNpc':
            things.set(a.tag, 'person');
            if (a.character && !CHARACTER_BY_ID[a.character]) say(`no character '${a.character}'`);
            break;
          case 'spawnPickup':
            things.set(a.tag, 'pickup');
            break;
          case 'follow':
          case 'dismiss':
            known(a.do, a.tag, 'person');
            break;
          case 'drive':
          case 'ignite':
            known(a.do, a.tag, 'vehicle');
            break;
          case 'despawn':
            known(a.do, a.tag);
            break;
        }
      }
    };
    act(s.onStart);
    const target = STEP_TARGETS[s.type];
    for (const group of target.needs) if (!group.some((f) => given(s[f]))) say(`no ${group.join(' or ')}`);
    if ((s.hidden || s.search) && !given(s.at)) say('no at for its ring or its clues');
    if (s.vehicleType) {
      if (!VEHICLE_BY_ID[s.vehicleType]) say(`no vehicle '${s.vehicleType}'`);
      // any car of that type becomes the one of the tag
      if (s.tag) things.set(s.tag, 'vehicle');
    }
    known('tag', s.tag, target.tag);
    known('inVehicle', s.inVehicle, 'vehicle');
    known('withNpc', s.withNpc, 'person');
    for (const tag of s.protect ?? []) known('protect', tag, 'vehicle');
    if (s.dialog && !dialogs[s.dialog]) say(`no dialog '${s.dialog}'`);
    act(s.onDone);
  });
  return out;
}

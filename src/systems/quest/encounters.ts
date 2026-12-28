import { TEXT } from '../../data/text';
import { QUEST_TUNING } from '../../data/quests';
import { PX_PER_M, between, placeMarker, unmet, searchMarker } from './context';
import type { QuestMarker, StepCtx, StepHandlers } from './context';
import type { StepOf, StepPerson } from '../../data/quests';

/** The ring drawn on a thing to gather (m). */
const THING_MARK = 2;
/** The ring to search reaches at least so far past the thing (m). */
const RING_SPARE = 3;
type People = StepCtx<StepOf<'ASK_ALL' | 'CHOOSE_ONE'>>;
/** The marker on the nearest of `people` who still stands somewhere. */
function nearestOf(ctx: People, people: StepPerson[]): QuestMarker | null {
  const p = ctx.host.questPlayer();
  let best: QuestMarker | null = null,
    d = Infinity;
  for (const one of people) {
    const s = ctx.host.tagged(one.tag);
    const e = Math.hypot(s.x - p.x, s.y - p.y);
    if (!s.exists || e >= d) continue;
    d = e;
    best = { x: s.x, y: s.y, radius: 0, kind: 'person' };
  }
  return best;
}
/** The one of the step's people whose talk this is, and their place among them. */
const spoken = (ctx: People, dialog: string): [StepPerson, number] | null => {
  const i = (ctx.step.people ?? []).findIndex((p) => p.dialog === dialog);
  return i < 0 ? null : [ctx.step.people[i]!, i];
};
const talkOf = (ctx: People, tag: string): string | null => (ctx.step.people ?? []).find((p) => p.tag === tag)?.dialog ?? null;

/** Someone or something met on the way: a contact, the police, a lost thing, a sight to photograph. */
export const encounters: Pick<StepHandlers, 'TALK_TO_NPC' | 'LOSE_WANTED_LEVEL' | 'FIND_ITEM' | 'PHOTO_OF' | 'ASK_ALL' | 'CHOOSE_ONE' | 'COLLECT'> = {
  TALK_TO_NPC: {
    check(ctx) {
      // nothing to talk about once the contact is gone
      const s = ctx.host.tagged(ctx.step.tag ?? '');
      return !s.exists || !s.alive;
    },
    marker(ctx) {
      const s = ctx.host.tagged(ctx.step.tag ?? '');
      return s.exists ? { x: s.x, y: s.y, radius: 0, kind: 'person' } : null;
    },
    talk: (ctx, tag) => (ctx.step.tag === tag && ctx.step.dialog ? ctx.step.dialog : null),
    events: {
      DIALOG_ENDED(ctx, e) {
        if (e.dialog === ctx.step.dialog) ctx.q.done = true;
      },
    },
  },
  ASK_ALL: {
    check(ctx) {
      const { step, q, host } = ctx;
      const all = step.people?.length ?? 0;
      // who is gone has nothing more to say
      (step.people ?? []).forEach((p, i) => {
        if (!q.visited.includes(i) && !host.tagged(p.tag).exists) q.visited.push(i);
      });
      if (!q.hint && q.visited.length < all) q.hint = TEXT.mission.hints.visited(q.visited.length, all);
      return q.visited.length >= all;
    },
    marker: (ctx) => nearestOf(ctx, (ctx.step.people ?? []).filter((_, i) => !ctx.q.visited.includes(i))),
    talk: talkOf,
    events: {
      DIALOG_ENDED(ctx, e) {
        const who = spoken(ctx, e.dialog);
        if (!who || ctx.q.visited.includes(who[1])) return;
        ctx.q.visited.push(who[1]);
        if (who[0].note) ctx.host.runAction({ do: 'note', fact: who[0].note });
      },
    },
  },
  CHOOSE_ONE: {
    // nobody left to choose between: it is over
    check: (ctx) => !(ctx.step.people ?? []).some((p) => ctx.host.tagged(p.tag).exists),
    marker: (ctx) => nearestOf(ctx, ctx.step.people ?? []),
    talk: talkOf,
    events: {
      DIALOG_ENDED(ctx, e) {
        const who = spoken(ctx, e.dialog);
        if (!who || ctx.q.done) return;
        if (who[0].note) ctx.host.runAction({ do: 'note', fact: who[0].note });
        ctx.q.done = true;
      },
    },
  },
  LOSE_WANTED_LEVEL: {
    check(ctx) {
      return ctx.host.wantedLevel() === 0;
    },
    marker: () => null,
    events: {
      WANTED_CHANGED(ctx, e) {
        if (e.level === 0) ctx.q.done = true;
      },
    },
  },
  FIND_ITEM: {
    // somewhere round `at`: the ring shows where to look, not where it lies
    check: () => false,
    // the thing may have been moved to where there is room: the ring always holds it
    marker(ctx) {
      const m = searchMarker(ctx);
      const it = ctx.host.tagged(ctx.step.tag ?? '');
      return m && it.exists ? { ...m, radius: Math.max(m.radius, (between(it, m) + RING_SPARE) * PX_PER_M) } : m;
    },
    events: {
      PICKUP_COLLECTED(ctx, e) {
        if (ctx.step.tag && e.tag === ctx.step.tag) ctx.q.done = true;
      },
    },
  },
  COLLECT: {
    check(ctx) {
      const { step, q, host } = ctx;
      const left = host.everyTagged(step.tag ?? '').length;
      if (left && !q.hint) q.hint = TEXT.mission.hints.visited(q.visited.length, q.visited.length + left);
      return left === 0;
    },
    marker(ctx) {
      if (ctx.step.search && ctx.step.at) return searchMarker(ctx);
      // the nearest of those still lying about
      const p = ctx.host.questPlayer();
      let best: QuestMarker | null = null,
        d = Infinity;
      for (const t of ctx.host.everyTagged(ctx.step.tag ?? '')) {
        const e = Math.hypot(t.x - p.x, t.y - p.y);
        if (e >= d) continue;
        d = e;
        best = { x: t.x, y: t.y, radius: THING_MARK * PX_PER_M, kind: 'place' };
      }
      return best;
    },
    events: {
      PICKUP_COLLECTED(ctx, e) {
        if (ctx.step.tag && e.tag === ctx.step.tag) ctx.q.visited.push(ctx.q.visited.length);
      },
    },
  },
  PHOTO_OF: {
    // done by the picture itself
    check: (ctx) => !ctx.step.at,
    marker: (ctx) => {
      const m = placeMarker(ctx);
      return m && { ...m, radius: QUEST_TUNING.photo.mark * PX_PER_M };
    },
    events: {
      PHOTO_TAKEN(ctx, e) {
        const { step, host, q } = ctx;
        if (!step.at) return;
        const a = host.resolveAnchor(step.at);
        if (host.inPicture(e.camera, a.x, a.y, step.radius ?? QUEST_TUNING.photo.reach)) {
          const why = unmet(ctx);
          if (!why) q.done = true;
          else {
            q.warn = 2.5;
            q.warnText = why;
          }
        } else {
          q.warn = 2.5;
          q.warnText = TEXT.mission.hints.notInPicture;
        }
      },
    },
  },
};

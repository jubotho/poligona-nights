import { TEXT } from '../../data/text';
import { QUEST_TUNING } from '../../data/quests';
import { PX_PER_M, placeMarker, unmet, searchMarker } from './context';
import type { StepHandlers } from './context';

/** Someone or something met on the way: a contact, the police, a lost thing, a sight to photograph. */
export const encounters: Pick<StepHandlers, 'TALK_TO_NPC' | 'LOSE_WANTED_LEVEL' | 'FIND_ITEM' | 'PHOTO_OF'> = {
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
    events: {
      DIALOG_ENDED(ctx, e) {
        if (e.dialog === ctx.step.dialog) ctx.q.done = true;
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
    marker: searchMarker,
    events: {
      PICKUP_COLLECTED(ctx, e) {
        if (ctx.step.tag && e.tag === ctx.step.tag) ctx.q.done = true;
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

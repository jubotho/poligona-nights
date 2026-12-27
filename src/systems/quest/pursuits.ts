import { TEXT } from '../../data/text';
import { QUEST_TUNING } from '../../data/quests';
import { between, holdFor } from './context';
import type { QuestMarker, StepHandlers, TaggedState } from './context';

const personMarker = (s: TaggedState): QuestMarker | null => (s.exists ? { x: s.x, y: s.y, radius: 0, kind: 'person' } : null);

/** Someone on foot who is not simply waiting: one who runs from the player as a game, one followed unnoticed. */
export const pursuits: Pick<StepHandlers, 'CATCH' | 'SHADOW'> = {
  CATCH: {
    check(ctx) {
      const { step, host, q } = ctx;
      const T = QUEST_TUNING.catch;
      const who = host.tagged(step.tag ?? '');
      // nobody to catch: it is over
      if (!who.exists) return true;
      if (!q.started) {
        host.runAction({ do: 'runAway', tag: step.tag });
        q.started = true;
      }
      const p = host.questPlayer();
      const d = between(p, who);
      // a car is never driven at someone: it counts only on foot
      if (p.inVehicle) {
        if (d < T.hint) q.hint = TEXT.mission.hints.onFoot;
        return false;
      }
      if (d > T.reach) return false;
      host.runAction({ do: 'stay', tag: step.tag });
      return true;
    },
    marker: (ctx) => personMarker(ctx.host.tagged(ctx.step.tag ?? '')),
  },
  SHADOW: {
    check(ctx, dt) {
      const { step, host, q } = ctx;
      const T = QUEST_TUNING.shadow;
      const who = host.tagged(step.tag ?? '');
      if (!step.at || !who.exists) {
        ctx.lose(TEXT.mission.lostPerson);
        return false;
      }
      const p = host.questPlayer();
      const d = between(p, who);
      if (!q.started) {
        // they wait for the player to come near, then set off
        q.hint = TEXT.mission.hints.comeNear;
        if (d > T.start) return false;
        host.runAction({ do: 'walk', tag: step.tag, to: step.at, pace: step.pace ?? T.pace });
        q.started = true;
        q.timer = holdFor(step);
        q.over = 0;
        return false;
      }
      const over = (reason: string): boolean => {
        host.runAction({ do: 'stay', tag: step.tag });
        ctx.lose(reason);
        return false;
      };
      if (d < T.near) {
        q.hint = TEXT.mission.hints.tooClose;
        q.over += dt;
        if (q.over >= T.seen) return over(TEXT.mission.noticed);
      } else q.over = Math.max(0, q.over - dt);
      if (d > (step.radius ?? T.radius)) {
        q.hint = TEXT.mission.hints.keepUp;
        q.timer -= dt;
        if (q.timer <= 0) return over(TEXT.mission.lostPerson);
        return false;
      }
      q.timer = holdFor(step);
      // there, and the player still behind them
      if (between(who, host.resolveAnchor(step.at)) > T.arrived) return false;
      host.runAction({ do: 'stay', tag: step.tag });
      return true;
    },
    marker: (ctx) => personMarker(ctx.host.tagged(ctx.step.tag ?? '')),
  },
};

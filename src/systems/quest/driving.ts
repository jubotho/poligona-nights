import { TEXT } from '../../data/text';
import { QUEST_TUNING } from '../../data/quests';
import type { StepOf } from '../../data/quests';
import { PX_PER_M, near, holdFor, placeMarker, unmet, between } from './context';
import type { QuestMarker, StepCtx, StepHandlers, TaggedState } from './context';

const vehicleMarker = (s: TaggedState): QuestMarker | null => (s.exists && s.alive ? { x: s.x, y: s.y, radius: 0, kind: 'vehicle' } : null);
/**
 * FOLLOW / RACE: the car has a driver of its own, who waits at the wheel till the step sends it
 * off (a race's rival lines up meanwhile: it turns to face its way, as at a start). False while
 * it is only getting in, or when a player took it (that fails the job: it was someone else's).
 */
const manned = (ctx: StepCtx<StepOf<'FOLLOW' | 'RACE'>>, car: TaggedState): boolean => {
  const { step, host } = ctx;
  if (car.byPlayer) {
    ctx.fail(TEXT.mission.tookCar);
    return false;
  }
  if (car.errand) return true;
  host.runAction({ do: 'drive', tag: step.tag, to: step.at, pace: step.pace, wait: true, lineUp: step.type === 'RACE' });
  return false;
};

/** A car with a driver of its own: keeping up with it, or beating it. */
export const driving: Pick<StepHandlers, 'FOLLOW' | 'RACE'> = {
  FOLLOW: {
    check(ctx, dt) {
      const { step, host, q } = ctx;
      const T = QUEST_TUNING.follow;
      const car = host.tagged(step.tag ?? '');
      if (!step.at || !car.exists || !car.alive) {
        ctx.fail(TEXT.mission.lostCar);
        return false;
      }
      if (!manned(ctx, car)) return false;
      const p = host.questPlayer();
      const d = between(p, car);
      if (!q.started) {
        // it waits for the player to come near in a car (or on foot, when the step is), then sets off
        q.hint = TEXT.mission.hints.reachCar;
        if (d > T.start || !(p.vehicleClass || step.onFoot)) return false;
        host.runAction({ do: 'drive', tag: step.tag, to: step.at, pace: step.pace });
        q.started = true;
        q.timer = holdFor(step);
        return false;
      }
      const radius = step.radius ?? T.radius;
      if (d > radius) {
        q.hint = TEXT.mission.hints.keepUp;
        q.timer -= dt;
        if (q.timer <= 0) ctx.fail(TEXT.mission.lostCar);
        return false;
      }
      q.timer = holdFor(step);
      // there, and the player with it
      return between(car, host.resolveAnchor(step.at)) <= QUEST_TUNING.race.arrived;
    },
    marker: (ctx) => vehicleMarker(ctx.host.tagged(ctx.step.tag ?? '')),
  },
  RACE: {
    check(ctx, dt) {
      const { step, host, q } = ctx;
      const T = QUEST_TUNING.race;
      if (!step.at) return true;
      const rival = host.tagged(step.tag ?? '');
      const p = host.questPlayer();
      const goal = host.resolveAnchor(step.at);
      if (rival.exists && rival.alive && !manned(ctx, rival)) return false;
      if (!q.started) {
        if (!rival.exists || !rival.alive) return near(ctx, goal.x, goal.y, step.radius ?? 12);
        // beside the rival, standing, in what the race is for: the count, then it drives off
        if (between(p, rival) > T.start || p.speed > 4 * PX_PER_M || unmet(ctx)) {
          q.hint = unmet(ctx) || TEXT.mission.hints.toStart;
          q.timer = holdFor(step);
          return false;
        }
        q.timer -= dt;
        q.hint = TEXT.mission.hints.count(Math.ceil(q.timer));
        if (q.timer > 0) return false;
        host.runAction({ do: 'drive', tag: step.tag, to: step.at, pace: step.pace });
        q.started = true;
        q.warn = 1.5;
        q.warnText = TEXT.mission.hints.go;
        return false;
      }
      if (near(ctx, goal.x, goal.y, step.radius ?? 12) && !unmet(ctx)) return true;
      if (rival.exists && rival.alive && between(rival, goal) <= T.arrived) ctx.fail(TEXT.mission.lostRace);
      return false;
    },
    marker(ctx) {
      // the rival until the start, then the finish
      return ctx.q.started ? placeMarker(ctx) : (vehicleMarker(ctx.host.tagged(ctx.step.tag ?? '')) ?? placeMarker(ctx));
    },
  },
};

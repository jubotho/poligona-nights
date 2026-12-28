import { TEXT } from '../../data/text';
import { PX_PER_M, near, holdFor, tooHot, placeMarker, unmet } from './context';
import type { QuestMarker, StepCtx, StepHandlers } from './context';

/** How far off the way to a place the player may look and still be looking at it (radians). */
const LOOK_CONE = 0.45;
/** VISIT_ALL: the stops still to come to, with where they are. */
const stopsLeft = (ctx: StepCtx): { i: number; x: number; y: number }[] =>
  (ctx.step.stops ?? []).flatMap((spec, i) => (ctx.q.visited.includes(i) ? [] : [{ i, ...ctx.host.resolveAnchor(spec) }]));

/** Being somewhere: coming, waiting, looking, holding out. */
export const locations: Pick<StepHandlers, 'GO_TO_LOCATION' | 'WAIT_AT' | 'LOOK_AT' | 'SURVIVE_TIMER' | 'VISIT_ALL'> = {
  GO_TO_LOCATION: {
    check(ctx) {
      const { step, host } = ctx;
      if (!step.at) return true;
      const a = host.resolveAnchor(step.at);
      if (!near(ctx, a.x, a.y, step.radius ?? 6)) return false;
      if (tooHot(ctx)) {
        ctx.q.hint = TEXT.mission.hints.loseCops;
        return false;
      }
      return true;
    },
    marker: placeMarker,
    events: {
      PICKUP_COLLECTED(ctx, e) {
        if (ctx.step.tag && e.tag === ctx.step.tag) ctx.q.done = true;
      },
    },
  },
  WAIT_AT: {
    check(ctx, dt) {
      const { step, host, q } = ctx;
      if (!step.at) return true;
      const a = host.resolveAnchor(step.at);
      if (!near(ctx, a.x, a.y, step.radius ?? 8)) {
        q.timer = holdFor(step);
        return false;
      }
      if (host.questPlayer().speed > 4 * PX_PER_M) {
        q.hint = TEXT.mission.hints.stop;
        q.timer = holdFor(step);
        return false;
      }
      q.hint = TEXT.mission.hints.stay;
      q.timer -= dt;
      return q.timer <= 0;
    },
    marker: placeMarker,
  },
  LOOK_AT: {
    check(ctx, dt) {
      const { step, host, q } = ctx;
      if (!step.at) return true;
      const a = host.resolveAnchor(step.at);
      const p = host.questPlayer();
      if (!near(ctx, a.x, a.y, step.radius ?? 30)) {
        q.timer = holdFor(step);
        return false;
      }
      const off = Math.atan2(a.y - p.y, a.x - p.x) - (p.look ?? Math.atan2(a.y - p.y, a.x - p.x));
      if (Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) > LOOK_CONE) {
        q.hint = TEXT.mission.hints.look;
        q.timer = holdFor(step);
        return false;
      }
      q.timer -= dt;
      return q.timer <= 0;
    },
    marker: placeMarker,
  },
  SURVIVE_TIMER: {
    check(ctx, dt) {
      ctx.q.timer -= dt;
      if (ctx.q.timer <= 0) return true;
      return !!ctx.step.orWantedCleared && ctx.q.stepTime > 3 && ctx.host.wantedLevel() === 0;
    },
    marker: () => null,
  },
  VISIT_ALL: {
    check(ctx, dt) {
      const { step, q, host } = ctx;
      const all = step.stops?.length ?? 0;
      let standing = false;
      for (const s of stopsLeft(ctx)) {
        if (!near(ctx, s.x, s.y, step.radius ?? 8)) continue;
        const why = unmet(ctx);
        if (why) q.hint = why;
        else if (!step.seconds) q.visited.push(s.i);
        else if (host.questPlayer().speed > 1 * PX_PER_M) q.hint = TEXT.mission.hints.stop;
        else if (!standing) {
          // so long at each: the clock starts anew at the next
          standing = true;
          q.hint = TEXT.mission.hints.stay;
          q.timer -= dt;
          if (q.timer > 0) continue;
          q.visited.push(s.i);
          q.timer = holdFor(step);
        }
      }
      if (step.seconds && !standing) q.timer = holdFor(step);
      if (!q.hint) q.hint = TEXT.mission.hints.visited(q.visited.length, all);
      return q.visited.length >= all;
    },
    marker(ctx) {
      // the nearest of those still to come to
      const p = ctx.host.questPlayer();
      let best: QuestMarker | null = null,
        d = Infinity;
      for (const s of stopsLeft(ctx)) {
        const e = Math.hypot(s.x - p.x, s.y - p.y);
        if (e < d) {
          d = e;
          best = { x: s.x, y: s.y, radius: (ctx.step.radius ?? 8) * PX_PER_M, kind: 'place' };
        }
      }
      return best;
    },
  },
};

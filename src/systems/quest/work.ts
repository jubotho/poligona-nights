import { TEXT } from '../../data/text';
import { QUEST_TUNING } from '../../data/quests';
import { PX_PER_M, atWheel, between, placeMarker, unmet } from './context';
import type { QuestMarker, StepCtx, StepHandlers } from './context';

/**
 * The crane of the truck the player drives takes the car `tag` once they stand beside it; true
 * when it stands on the bed. Used by LIFT_VEHICLE, and by DELIVER_VEHICLE for a car set down on the way.
 */
export function hoist(ctx: StepCtx, tag: string): boolean {
  const { host, q } = ctx;
  const T = QUEST_TUNING.lift;
  const car = host.tagged(tag);
  if (car.carried === 'aboard') return true;
  if (car.carried) {
    q.hint = TEXT.mission.hints.lifting;
    return false;
  }
  const p = host.questPlayer();
  const d = between(p, car);
  if (!atWheel(ctx) || d > T.hint) return false;
  if (d > T.reach) {
    q.hint = TEXT.mission.hints.beside;
    return false;
  }
  q.hint = TEXT.mission.hints.stop;
  if (p.speed <= T.stopped * PX_PER_M) host.runAction({ do: 'lift', tag });
  return false;
}

/** What is done with a working vehicle: people taken aboard, a car lifted, water poured. */
export const work: Pick<StepHandlers, 'PICK_UP' | 'LIFT_VEHICLE' | 'SPRAY'> = {
  PICK_UP: {
    check(ctx) {
      const { step, host, q } = ctx;
      const T = QUEST_TUNING.pickUp;
      const all = host.everyTagged(step.tag);
      const left = all.filter((o) => !o.aboard);
      // everyone is in, or nobody is there any more
      if (!left.length) return true;
      const p = host.questPlayer();
      q.hint = unmet(ctx) || TEXT.mission.hints.visited(all.length - left.length, all.length);
      const d = Math.min(...left.map((o) => between(p, o)));
      const radius = step.radius ?? T.radius;
      if (q.started) {
        // it drove off without them: they wait where they are, they do not run after it across the city
        if (d > radius * T.leave || !p.inVehicle) {
          host.runAction({ do: 'stay', tag: step.tag });
          q.started = false;
        }
        return false;
      }
      if (!p.inVehicle || unmet(ctx) || d > radius) return false;
      if (p.speed > T.stopped * PX_PER_M) {
        q.hint = TEXT.mission.hints.stopForThem;
        return false;
      }
      host.runAction({ do: 'follow', tag: step.tag });
      q.started = true;
      return false;
    },
    marker(ctx) {
      // the nearest of those still to get in
      const p = ctx.host.questPlayer();
      let best: QuestMarker | null = null,
        d = Infinity;
      for (const o of ctx.host.everyTagged(ctx.step.tag)) {
        const e = between(p, o);
        if (o.aboard || e >= d) continue;
        d = e;
        best = { x: o.x, y: o.y, radius: 0, kind: 'person' };
      }
      return best;
    },
  },
  LIFT_VEHICLE: {
    check(ctx) {
      const car = ctx.host.tagged(ctx.step.tag);
      if (!car.exists || !car.alive) {
        ctx.fail(TEXT.mission.carLost);
        return false;
      }
      return hoist(ctx, ctx.step.tag);
    },
    marker(ctx) {
      const car = ctx.host.tagged(ctx.step.tag);
      return car.exists ? { x: car.x, y: car.y, radius: 0, kind: 'vehicle' } : null;
    },
  },
  SPRAY: {
    check(ctx, dt) {
      const { step, host, q } = ctx;
      const T = QUEST_TUNING.spray;
      const to = step.at ? host.resolveAnchor(step.at) : host.tagged(step.tag ?? '');
      if ('exists' in to && !to.exists) return true;
      if (atWheel(ctx) && host.sprays(to.x, to.y, T.wide * PX_PER_M)) {
        q.timer -= dt;
        q.hint = TEXT.mission.hints.wet;
      } else if (between(host.questPlayer(), to) < T.hint) q.hint = TEXT.mission.hints.spray;
      return q.timer <= 0;
    },
    marker(ctx) {
      if (ctx.step.at) return placeMarker(ctx);
      const o = ctx.host.tagged(ctx.step.tag ?? '');
      return o.exists ? { x: o.x, y: o.y, radius: 0, kind: 'vehicle' } : null;
    },
  },
};

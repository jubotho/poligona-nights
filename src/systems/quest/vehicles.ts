import { TEXT } from '../../data/text';
import { PX_PER_M, tooHot, placeMarker, searchMarker, unmet } from './context';
import type { TaggedState, StepHandlers } from './context';
import { hoist } from './work';

/** The mission's own vehicle: taking it, bringing it, leaving it, burning it out. */
export const vehicles: Pick<StepHandlers, 'STEAL_VEHICLE' | 'DELIVER_VEHICLE' | 'WRECK_VEHICLE' | 'LEAVE_VEHICLE'> = {
  STEAL_VEHICLE: {
    check(ctx) {
      const { step, host } = ctx;
      const p = host.questPlayer();
      if (step.tag && p.vehicleTag === step.tag) return true;
      if (step.vehicleType && p.vehicleType === step.vehicleType) {
        // already behind the wheel of the right kind of car
        if (step.tag) host.claimPlayerVehicle(step.tag);
        return true;
      }
      return false;
    },
    marker(ctx) {
      if (ctx.step.search) return searchMarker(ctx);
      const s = ctx.host.tagged(ctx.step.tag ?? '');
      if (s.exists && s.alive) return { x: s.x, y: s.y, radius: 0, kind: 'vehicle' };
      return placeMarker(ctx);
    },
    events: {
      VEHICLE_ENTERED(ctx, e) {
        const { step } = ctx;
        const v = e.vehicle;
        if (step.tag && v.tag === step.tag) ctx.q.done = true;
        else if (step.vehicleType && v.def.id === step.vehicleType) {
          // any vehicle of the right kind will do: it becomes "the" mission vehicle (this player's)
          v.persistent = true;
          if (step.tag) {
            v.tag = step.tag;
            ctx.host.claimPlayerVehicle(step.tag);
          }
          ctx.q.done = true;
        }
      },
    },
  },
  DELIVER_VEHICLE: {
    check(ctx) {
      const { step, host } = ctx;
      if (!step.at) return true;
      // brought on a truck and set down on the way: the crane takes it again
      if (step.tag && step.inVehicle && step.tag !== step.inVehicle) {
        const load = host.tagged(step.tag);
        if (!load.exists || !load.alive) {
          ctx.fail(TEXT.mission.carLost);
          return false;
        }
        if (!hoist(ctx, step.tag)) return false;
      }
      const p = host.questPlayer();
      const a = host.resolveAnchor(step.at);
      const inSpot = (o: TaggedState): boolean => o.exists && o.alive && Math.hypot(o.x - a.x, o.y - a.y) <= (step.radius ?? 7) * PX_PER_M;
      // Out of the car, it still counts once the car stands in the spot: getting out there is
      // what "drop him off" means to a player (the passenger climbs out with you).
      const out = !!step.tag && p.vehicleTag !== step.tag;
      // a car burning in the spot is there: nobody waits for it to stop (it would go up first)
      const car = step.tag ? host.tagged(step.tag) : null;
      if (car?.burning && inSpot(car)) return true;
      if (!inSpot(out ? car! : { exists: true, alive: true, x: p.x, y: p.y })) {
        if (out) ctx.q.hint = TEXT.mission.hints.bringCar;
        return false;
      }
      // on board, or walked there: standing in the spot too (a riding passenger is where the car is)
      if (step.withNpc && !(host.passengerTags().includes(step.withNpc) || inSpot(host.tagged(step.withNpc)))) {
        ctx.q.hint = TEXT.mission.hints.passenger;
        return false;
      }
      if (tooHot(ctx)) {
        ctx.q.hint = TEXT.mission.hints.loseCops;
        return false;
      }
      if ((!out || car!.carried) && p.speed > (car?.carried ? 1 : 4) * PX_PER_M) {
        ctx.q.hint = TEXT.mission.hints.stop;
        return false;
      }
      if (car?.carried && !unmet(ctx)) host.runAction({ do: 'setDown', tag: step.tag! });
      return true;
    },
    marker(ctx) {
      // out of the car? point back at it
      const { step, host } = ctx;
      if (step.tag && host.questPlayer().vehicleTag !== step.tag) {
        const s = host.tagged(step.tag);
        if (s.exists && s.alive && s.carried !== 'aboard') return { x: s.x, y: s.y, radius: 0, kind: 'vehicle' };
      }
      return placeMarker(ctx);
    },
  },
  WRECK_VEHICLE: {
    check(ctx) {
      const { step, host, q } = ctx;
      const v = host.tagged(step.tag ?? '');
      // gone, burnt out, or put out with nothing left to burn
      if (!v.exists || !v.alive || (v.spent && !v.burning)) return true;
      // still in it: out, before it goes up
      if (step.tag && host.questPlayer().vehicleTag === step.tag) q.hint = TEXT.mission.hints.getOut;
      return false;
    },
    marker(ctx) {
      const v = ctx.host.tagged(ctx.step.tag ?? '');
      return v.exists ? { x: v.x, y: v.y, radius: 0, kind: 'vehicle' } : null;
    },
  },
  LEAVE_VEHICLE: {
    // out of it, however: stepped out, jumped out of it in the air
    check: (ctx) => ctx.host.questPlayer().vehicleTag !== ctx.step.tag,
    marker: () => null,
  },
};

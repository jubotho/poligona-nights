import type { Game } from '../Game';
import { M, dist } from '../core/math';
import { TEXT } from '../data/text';
import type { Vehicle } from '../entities/Vehicle';

/**
 * A learner at the wheel (`learner` in the car's data) in traffic: the fastest they may go
 * (px/s) where another driver would do `want`. They keep to their own top speed, stall as they
 * pull away from a corner or a queue, more than once if it comes to it, and stall when a player blows the
 * horn at them. What everyone else does about it (waits, honks, goes round) is `driveTraffic`'s.
 */
export function learn(v: Vehicle, g: Game, dt: number, want: number): number {
  const def = v.def.learner!;
  const l = (v.brain!.learner ??= { stall: 0, off: true, calm: 0 });
  l.calm -= dt;
  if (l.stall > 0) {
    l.stall -= dt;
    return 0;
  }
  if (l.calm <= 0 && honkedAt(v, g, def.horn * M)) {
    l.calm = def.calm;
    return stall(v, g);
  }
  const speed = Math.abs(v.speed);
  if (speed > def.slow * 1.4 * M) l.off = false;
  // it is time to pull away: the clutch comes up, one way or the other
  else if (!l.off && speed < def.slow * M && want > speed + 1 * M) {
    if (g.rng.next() < def.stalls) return stall(v, g);
    l.off = true;
  }
  return Math.min(want, def.speed * M);
}

/** The engine dies with a hop. */
function stall(v: Vehicle, g: Game): number {
  const def = v.def.learner!;
  v.brain!.learner!.stall = g.rng.range(def.dead[0], def.dead[1]);
  v.vx += Math.cos(v.angle) * def.hop * M;
  v.vy += Math.sin(v.angle) * def.hop * M;
  return 0;
}

/** A player's horn, blown this near (px): they are told what it did. */
function honkedAt(v: Vehicle, g: Game, reach: number): boolean {
  for (const s of g.slots) {
    const car = s.driving;
    if (!car || car.hornTimer <= 0 || car.level !== v.level || dist(car.x, car.y, v.x, v.y) > reach) continue;
    s.messages.notify(TEXT.learner.honked, '#ffc233');
    return true;
  }
  return false;
}

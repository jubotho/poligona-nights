import type { Game } from '../Game';
import { M } from '../core/math';
import { MOTORBIKES } from '../data/bikes';
import { throwBody } from '../entities/Fling';
import type { Vehicle } from '../entities/Vehicle';

const T = MOTORBIKES.throw;

/**
 * A motorbike knocked as hard as an impact of `knock` m/s (where a car's crash is worked
 * out, `CarDamage.dent`, so only where the game decides): hard enough (harder with a player
 * on it), it goes down on its
 * side and its rider, a player or a rider of the traffic, is thrown off over where it was
 * going, as fast as it went, and higher the harder the knock (`MOTORBIKES.throw`). They
 * land, slide, lie a moment and get up: nobody is hurt.
 */
export function knockBike(g: Game, v: Vehicle, knock: number): void {
  const b = v.def.bike;
  if (!b || !v.alive || v.wreck || knock < T.at) return;
  // a player holds on harder than a rider of the traffic
  if (v.driver === 'player' && knock < T.atPlayer) return;
  v.fallen = true;
  if (v.driver === 'none') return;
  // on with the speed it had before the knock, along where it was going
  const speed = Math.max(0, v.speed) * T.keep;
  const vx = Math.cos(v.angle) * speed,
    vy = Math.sin(v.angle) * speed;
  const up = Math.min(T.upMost, knock * T.up) * M;
  const seat = b.seat * M;
  if (v.driver === 'player') {
    const s = g.slot(v.driverSlot);
    if (!s || !s.vehicleUse.leave(true)) return;
    s.player.place(v.x, v.y, v.angle);
    s.player.level = v.level;
    throwBody(s.player, vx, vy, up, seat);
    s.camera.addTrauma(0.7);
  } else {
    const n = g.traffic.ejectDriver(v);
    if (!n) return;
    n.place(v.x, v.y, v.angle);
    n.level = v.level;
    throwBody(n, vx, vy, up, seat);
  }
}

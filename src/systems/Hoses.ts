import type { Game } from '../Game';
import { M } from '../core/math';
import { FIRE } from '../data/fire';
import { throwBody } from '../entities/Fling';
import { jetAngle, nozzle } from '../entities/hose';
import type { Npc } from '../entities/Npc';
import type { Vehicle } from '../entities/Vehicle';
import { airborne } from '../entities/flight';
import { knockBike } from './BikeCrash';

const W = FIRE.water;
const tmpV: Vehicle[] = [];
const tmpN: Npc[] = [];
const jet: Jet = { x: 0, y: 0, dx: 0, dy: 0, reach: 0 };

/** Where a cannon's water goes this step: from the nozzle along (dx, dy), landing `reach` px off (short of a wall). */
export interface Jet {
  x: number;
  y: number;
  dx: number;
  dy: number;
  reach: number;
}

/** The jet of a cannon that sprays, cut short by the first wall in its way (into `out`: a step leaves nothing behind). */
export function jetOf(g: Game, v: Vehicle, out: Jet = { x: 0, y: 0, dx: 0, dy: 0, reach: 0 }): Jet {
  const n = nozzle(v),
    a = jetAngle(v);
  const dx = Math.cos(a),
    dy = Math.sin(a);
  let reach = v.hose!.reach;
  const wall = g.world.raycast(n.x, n.y, n.x + dx * reach, n.y + dy * reach);
  if (wall) reach *= wall.t;
  out.x = n.x;
  out.y = n.y;
  out.dx = dx;
  out.dy = dy;
  out.reach = reach;
  return out;
}

/**
 * How hard the water hits a body of radius `r` at (x, y), 0..1: the stream comes down in
 * the second part of its arc (over the heads of those right under the nozzle) and splashes
 * round where it lands, hardest there.
 */
export function wetness(j: Jet, x: number, y: number, r: number): number {
  const ox = x - j.x,
    oy = y - j.y;
  const along = ox * j.dx + oy * j.dy;
  const splash = W.splash * M;
  if (along < j.reach * 0.35 || along > j.reach + splash + r) return 0;
  const across = Math.abs(-ox * j.dy + oy * j.dx);
  const t = Math.min(1, along / j.reach);
  const width = W.width * M + (splash - W.width * M) * t * t;
  if (across > width + r) return 0;
  if (along > j.reach && Math.hypot(along - j.reach, across) > splash + r) return 0;
  return 0.6 + 0.4 * t;
}

/**
 * The water of every cannon that sprays (`hose` on a vehicle: a fire engine's roof
 * cannon, the brigade's or a player's): it puts out the burning cars it lands on, knocks
 * people over (thrown along it, they land, lie a moment and get up, unhurt) and shoves
 * cars and motorbikes. Runs before the physics, which keeps what it moved out of walls.
 * A browser of the shared world only sees the steam (`live` off): the server decides.
 */
export class Hoses {
  constructor(private readonly g: Game) {}

  update(dt: number, live = true): void {
    for (const v of this.g.vehicles) {
      const h = v.hose;
      if (!h || !v.alive) continue;
      if (live && (v.wreck || v.onFire)) h.on = false;
      if (h.on) this.spray(v, jetOf(this.g, v, jet), dt, live);
    }
  }

  private spray(v: Vehicle, j: Jet, dt: number, live: boolean): void {
    const g = this.g;
    const mx = j.x + j.dx * j.reach * 0.7,
      my = j.y + j.dy * j.reach * 0.7;
    const r = j.reach * 0.4 + W.splash * M + 6 * M;
    tmpV.length = 0;
    g.vehicleGrid.queryRadius(mx, my, r, tmpV);
    let steam = false;
    for (const o of tmpV) {
      if (o === v || !o.alive || o.id === v.trailerId || o.level !== v.level || airborne(o)) continue;
      const k = wetness(j, o.x, o.y, o.halfW);
      if (k <= 0) continue;
      if (o.wreck ? o.fire > 0 : o.onFire) steam = true;
      if (live) this.wet(o, j, k, dt);
    }
    // steam where it lands on a fire: every browser draws it
    if (steam && g.fx.rng.next() < 0.5) g.fx.on(v.level).smoke(j.x + j.dx * j.reach, j.y + j.dy * j.reach, 1.4, 0.04, true);
    if (!live) return;
    const push = W.push * M,
      up = W.up * M;
    tmpN.length = 0;
    g.npcGrid.queryRadius(mx, my, r, tmpN);
    for (const n of tmpN) {
      if (!n.active || n.vehicle || n.fling || n.indoor !== '' || n.level !== v.level) continue;
      const k = wetness(j, n.x, n.y, n.radius);
      if (k <= 0) continue;
      n.startFlee(j.x, j.y, g.rng.range(5, 8));
      throwBody(n, j.dx * push * k, j.dy * push * k, up, 0);
    }
    for (const s of g.slots) {
      const p = s.player;
      if (p.vehicle || p.dead || p.fling || p.indoor !== '' || p.level !== v.level || s.halted) continue;
      const k = wetness(j, p.x, p.y, p.radius);
      if (k <= 0) continue;
      throwBody(p, j.dx * push * k, j.dy * push * k, up, 0);
      s.camera.addTrauma(0.35);
    }
  }

  /** A car the water lands on: its fire goes out, or it slides along the jet (a motorbike goes down). */
  private wet(o: Vehicle, j: Jet, k: number, dt: number): void {
    const g = this.g;
    if (o.wreck) {
      if (o.fire <= 0) return;
      o.fire = Math.max(0, o.fire - (dt * k) / W.douse);
      if (o.fire === 0) this.out(o);
      return;
    }
    if (o.onFire) {
      // saved before it went up: its engine is done for, but it no longer burns
      o.doused += dt * k;
      if (o.doused >= W.save) {
        o.onFire = false;
        o.doused = 0;
        this.out(o);
      }
      return;
    }
    if (o.def.bike) {
      if (!o.fallen) knockBike(g, o, W.bikeKnock);
      return;
    }
    // a car a player drives is theirs to move (the browser runs it on ahead and would only be put right)
    if (o.driverSlot) return;
    const s = W.carPush * M * Math.min(1.5, W.carMass / o.mass) * k * dt;
    o.x += j.dx * s;
    o.y += j.dy * s;
  }

  /** A fire put out: a puff of steam. */
  private out(o: Vehicle): void {
    const fx = this.g.fx.on(o.level);
    for (let i = 0; i < 6; i++) fx.smoke(o.x + fx.rng.range(-10, 10), o.y + fx.rng.range(-10, 10), 1.8, 0.03, true);
  }
}

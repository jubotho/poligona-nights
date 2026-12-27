import type { Game } from '../Game';
import { M, TAU, angleDiff, dist } from '../core/math';
import { FIRE } from '../data/fire';
import { aimAt } from '../entities/hose';
import { makeBrain } from '../entities/Vehicle';
import type { Vehicle } from '../entities/Vehicle';
import { followRoute, holdSpeed, steerTo, unstick, weave } from './VehicleAI';

const B = FIRE.brigade;

/** A fire the brigade was called to: the burning cars near each other, and the engines sent. */
export interface FireCall {
  id: number;
  /** Where it burns: the middle of its cars (px). */
  x: number;
  y: number;
  /** Every car that burnt there (ids), and those still burning, kept every half second. */
  cars: number[];
  burning: Vehicle[];
  /** When the next engine may set off (sim seconds). */
  next: number;
}

/**
 * The fire brigade: when cars burn near each other (`FIRE.brigade.call` within `radius`),
 * it sends fire engines, one for every `perEngine` cars, out of everyone's sight, siren
 * on. Each drives to the fire by the roads (`followRoute`), stops short of the nearest
 * burning car, turns its roof cannon on it (`entities/hose.ts`) and sprays (`Hoses`) until
 * it is out, then the next; once all are out it stands a moment and drives off with the
 * traffic. An engine anyone takes is theirs: it is no longer the brigade's.
 */
export class FireBrigade {
  readonly calls: FireCall[] = [];
  private timer = 0;
  private nextId = 1;

  constructor(private readonly g: Game) {}

  /** After the cars' damage: who is burning where, and the engines to send. */
  update(dt: number): void {
    const g = this.g;
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 0.5;
    // fires far from every player burn out by themselves
    const burning = g.vehicles.filter((v) => v.alive && v.wreck && v.fire > 0 && this.near(v));
    const byId = new Map(burning.map((v) => [v.id, v]));
    const taken = new Set<number>();
    for (const c of this.calls) for (const id of c.cars) taken.add(id);
    // a car catching near a fire the brigade is at is part of it
    const loose = burning.filter((v) => !taken.has(v.id));
    for (const v of loose) {
      const c = this.calls.find((o) => dist(o.x, o.y, v.x, v.y) < B.radius * M);
      if (!c) continue;
      c.cars.push(v.id);
      taken.add(v.id);
    }
    // enough burning near each other: a new call
    for (const v of loose) {
      if (taken.has(v.id)) continue;
      const near = loose.filter((o) => !taken.has(o.id) && dist(o.x, o.y, v.x, v.y) < B.radius * M);
      if (near.length < B.call) continue;
      let x = 0,
        y = 0;
      for (const o of near) {
        x += o.x / near.length;
        y += o.y / near.length;
        taken.add(o.id);
      }
      this.calls.push({ id: this.nextId++, x, y, cars: near.map((o) => o.id), burning: [], next: g.time });
    }
    for (let i = this.calls.length - 1; i >= 0; i--) {
      const c = this.calls[i]!;
      c.burning = c.cars.map((id) => byId.get(id)).filter((v): v is Vehicle => !!v);
      // all out: the engines see it and go (`drive`)
      if (c.burning.length === 0) {
        this.calls.splice(i, 1);
        continue;
      }
      const want = Math.min(B.most, Math.ceil(c.cars.length / B.perEngine));
      if (this.engines(c).length < want && g.time >= c.next && this.out() < B.atOnce) c.next = g.time + (this.send(c) ? B.every : 1);
    }
  }

  /** Whether a player is near enough to a fire for it to matter. */
  private near(v: Vehicle): boolean {
    const p = this.g.nearestPlayer(v.x, v.y);
    return !!p && dist(p.x, p.y, v.x, v.y) < FIRE.near * M;
  }

  /** How many engines are out answering calls, in the whole world. */
  private out(): number {
    let n = 0;
    for (const v of this.g.vehicles) if (v.alive && v.brain?.kind === 'brigade') n++;
    return n;
  }

  /** The engines answering a call (one a player took is no longer one). */
  engines(c: FireCall): Vehicle[] {
    return this.g.vehicles.filter((v) => v.alive && v.brain?.kind === 'brigade' && v.brain.call === c.id);
  }

  /** An engine sets off towards the fire from out of everyone's sight, siren on. */
  private send(c: FireCall): boolean {
    const g = this.g;
    const def = g.rng.weighted(B.vehicles, (v) => v.weight);
    if (!def) return false;
    const nav = g.world.nav;
    for (let tries = 0; tries < 30; tries++) {
      const a = g.rng.range(0, TAU),
        r = g.rng.range(B.from[0], B.from[1]) * M;
      const hit = nav.nearestEdge(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r, 30 * M, (e) => e.road.cls !== 'service' && e.road.cls !== 'track' && e.from.core && e.to.core);
      if (!hit || g.anyoneSees(hit.x, hit.y, 9 * M) || dist(hit.x, hit.y, c.x, c.y) < B.from[0] * 0.6 * M) continue;
      let clear = true;
      for (const o of g.vehicleGrid.queryRadius(hit.x, hit.y, 10 * M)) if (o.alive && dist(o.x, o.y, hit.x, hit.y) < 8 * M) clear = false;
      if (!clear) continue;
      const e = hit.edge;
      // away from the fire on a one-way road (a boulevard's far side) it may be a kilometre to the next turn back: only if nothing else is found
      const away = (c.x - hit.x) * e.dirX + (c.y - hit.y) * e.dirY < 0;
      if (away && e.road.oneway && tries < 20) continue;
      const toward = away && !e.road.oneway ? Math.PI : 0;
      const v = g.spawnVehicle(def.id, hit.x, hit.y, Math.atan2(e.dirY, e.dirX) + toward, { level: e.road.level });
      v.driver = 'ai';
      v.driverType = v.def.driver;
      v.sirenOn = true;
      v.brain = makeBrain('brigade');
      v.brain.call = c.id;
      v.vx = Math.cos(v.angle) * 7 * M;
      v.vy = Math.sin(v.angle) * 7 * M;
      return true;
    }
    return false;
  }

  /** One step of an engine's driver (from `TrafficSystem`, with the rest of the AI). */
  drive(v: Vehicle, dt: number): void {
    const g = this.g;
    const b = v.brain!;
    const h = v.hose;
    let target: Vehicle | null = null,
      best = Infinity;
    for (const c of this.calls) {
      if (c.id !== b.call) continue;
      for (const o of c.burning) {
        if (!o.alive || o.fire <= 0) continue;
        const d = dist(v.x, v.y, o.x, o.y);
        if (d < best) {
          best = d;
          target = o;
        }
      }
    }
    if (!target || !h || !v.def.hose) return this.leave(v, dt);
    b.target = target.id;
    b.deployTimer += dt;
    const reach = v.def.hose.reach * M;
    // a fire on a bridge overhead, or under the bridge it is on, is not reached from here: round by the roads
    const sees = target.level === v.level && g.world.lineOfSight(v.x, v.y, target.x, target.y);
    if (b.state === 'deployed') {
      // standing, the cannon on the fire; too far or round a corner, on again
      holdSpeed(v, 0);
      v.input.steer = 0;
      v.sirenOn = false;
      aimAt(v, target.x, target.y);
      h.on = Math.abs(angleDiff(h.yaw, h.wantYaw)) < 0.3;
      if (best > reach * 0.95 || !sees) {
        b.state = 'drive';
        b.path.length = 0;
        h.on = false;
      }
      return;
    }
    // on the way, siren on
    v.sirenOn = true;
    h.on = false;
    const stop = reach * B.stopAt;
    if (best < stop && sees) {
      holdSpeed(v, 0);
      if (Math.abs(v.speed) < 1 * M) {
        b.state = 'deployed';
        b.deployTimer = 0;
      }
      return;
    }
    // never there and nobody sees it: taken off the streets (another is sent)
    if (b.deployTimer > B.giveUp && !g.anyoneSees(v.x, v.y, v.radius)) {
      v.alive = false;
      return;
    }
    // in sight and near: straight there (a fire engine may cross a kerb or a one-way street); else by the roads
    let want: number;
    if (sees && best < B.direct * M) {
      const err = steerTo(v, target.x, target.y);
      want = v.def.maxSpeed * M * 0.45 * Math.max(0.3, 1 - Math.abs(err) * 0.6);
      b.path.length = 0;
    } else want = followRoute(v, g, dt, target.x, target.y, target.x, target.y, target.level);
    // slow down to stop short of it
    want = Math.min(want, Math.sqrt(2 * 5 * M * Math.max(0, best - stop)) + 2 * M);
    want = weave(v, g, want);
    // held up short of it (often by another burning car on the way) but within the cannon's reach: sprays from here
    if (sees && best < reach * 0.9 && want < 1 * M && Math.abs(v.speed) < 1 * M) {
      b.state = 'deployed';
      b.deployTimer = 0;
      holdSpeed(v, 0);
      return;
    }
    holdSpeed(v, want);
    unstick(v, g, dt, want > 1 * M);
  }

  /** The fire is out (or gone): it stands a moment, then drives off with the traffic. */
  private leave(v: Vehicle, dt: number): void {
    const b = v.brain!;
    if (v.hose) v.hose.on = false;
    v.sirenOn = false;
    if (b.state !== 'leaving') {
      b.state = 'leaving';
      b.deployTimer = 0;
    }
    b.deployTimer += dt;
    holdSpeed(v, 0);
    if (b.deployTimer < B.linger) return;
    b.kind = 'traffic';
    b.state = 'drive';
    b.edge = null;
    b.next = null;
    b.path.length = 0;
  }
}

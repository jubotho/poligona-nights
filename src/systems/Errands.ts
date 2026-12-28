import type { Game } from '../Game';
import { M, angleDiff, dist } from '../core/math';
import { makeBrain } from '../entities/Vehicle';
import type { Vehicle, VehicleBrain } from '../entities/Vehicle';
import type { NavNode, PathSearch } from '../world/NavGraph';
import { NODE_REACH, alongPath, holdSpeed, steerTo, unstick, weave } from './VehicleAI';

/** Within this of where it was sent (px) a car has arrived, and stops. */
const ARRIVED = 8 * M;
/** In the last stretch, in sight of the goal, it steers straight at it. */
const DIRECT = 25 * M;
/** Further than this off its way (px), it asks for the way again. */
const OFF_ROUTE = 30 * M;
/** With no way by the streets, it heads straight on this long (s) before it asks again. */
const NONE_FOR = 3;
/**
 * Turning round: when its way is this far behind (radians) and it goes slower than `slow` m/s;
 * back with the wheel one way, on with it the other, each for `leg` s (back no longer once it
 * stops against something), till it faces its way within `done`; `most` seconds at most.
 */
const TURN = { start: 1.9, slow: 3, done: 0.9, leg: 1.6, most: 9 };

/** The way each errand's car is waiting for (`g.routes`: found a little each step, shared by everyone). */
const asked = new WeakMap<Vehicle, PathSearch>();

/**
 * A car a quest sends somewhere (the `drive` verb): a taxi the player follows, a rival in a
 * race. Its driver gets in (`wait`: and waits at the wheel), then it drives itself along the
 * roads to its goal, round what is in its way (a player's car too), at its `pace`, and stops
 * there (`state` 'deployed'). Its way is asked of `g.routes` once, and again only when it is
 * off it. The quest's step watches where it is (`tagged`).
 */
export function sendCar(v: Vehicle, x: number, y: number, pace: number, wait = false, lineUp = false): void {
  const had = v.brain?.kind === 'errand' && v.driver === 'ai' && v.brain.goalX === x && v.brain.goalY === y ? v.brain : null;
  v.driver = 'ai';
  v.driverType = v.def.driver;
  v.persistent = true;
  v.parked = false;
  // waiting at the wheel it already found its way there: it keeps it
  const b = (v.brain = had ?? makeBrain('errand'));
  if (!had) asked.delete(v);
  b.goalX = x;
  b.goalY = y;
  b.pace = pace;
  b.lineUp = wait && lineUp;
  b.state = wait ? 'deployed' : 'drive';
  v.input.handbrake = wait;
}

/** Each step, for a car on an errand (`TrafficSystem.update`). */
export function driveErrand(v: Vehicle, g: Game, dt: number): void {
  const b = v.brain!;
  const left = dist(v.x, v.y, b.goalX, b.goalY);
  b.repath -= dt;
  if (b.state === 'deployed' || left < ARRIVED) {
    // waiting to go, it looks for its way meanwhile (so it is off at once)
    if (left >= ARRIVED && !b.path.length) route(v, g, b);
    // waiting at a start with its way behind it: it turns round meanwhile, to be off along it at once
    if (b.lineUp && left >= ARRIVED && lineUp(v, b, dt)) return;
    // there, or waiting to go: handbrake on
    holdSpeed(v, 0);
    v.input.steer = 0;
    if (Math.abs(v.speed) < 1 * M) {
      b.state = 'deployed';
      v.input.handbrake = true;
    }
    return;
  }
  let want: number;
  if (left < DIRECT && g.world.lineOfSight(v.x, v.y, b.goalX, b.goalY)) {
    const err = steerTo(v, b.goalX, b.goalY);
    want = v.def.maxSpeed * M * 0.4 * Math.max(0.3, 1 - Math.abs(err) * 0.6) * b.pace;
  } else {
    const go = onItsWay(v, g);
    if (go === null) {
      // the way is being looked for: a moment at the kerb
      holdSpeed(v, 0);
      return;
    }
    want = go;
  }
  if (turnRound(v, b, dt)) return;
  // slow down to stop at it
  want = Math.min(want, Math.sqrt(2 * 5 * M * Math.max(0, left - ARRIVED * 0.5)) + 2 * M);
  want = weave(v, g, want, true);
  holdSpeed(v, want);
  unstick(v, g, dt, want > 1 * M);
}

/**
 * Along the streets to `brain.goalX/goalY`, its way asked of `g.routes` once and again only when
 * it is off it: steers it, and gives the speed it may go (px/s); null while the way is being looked for.
 */
export function onItsWay(v: Vehicle, g: Game): number | null {
  const b = v.brain!;
  if (!onWay(v, b) && !route(v, g, b)) return null;
  if (b.path.length) return alongPath(v, b.goalX, b.goalY) * b.pace;
  // no way by the roads: straight on towards it
  steerTo(v, b.goalX, b.goalY);
  return v.def.maxSpeed * M * 0.3;
}

/** On its way: near the stretch it drives (on to the first junction: on it; past the last: on to the goal; with none found: for a while). */
function onWay(v: Vehicle, b: VehicleBrain): boolean {
  if (!b.path.length) return b.repath > 0;
  const node = b.path[b.pathI] ?? { x: b.goalX, y: b.goalY };
  const prev = b.path[b.pathI - 1];
  return !prev || segmentDist(v.x, v.y, prev, node) < OFF_ROUTE;
}

/** Asks for its way from the junction ahead of it; true once it has one (an empty one: none, it heads straight on). */
function route(v: Vehicle, g: Game, b: VehicleBrain): boolean {
  let job = asked.get(v);
  if (!job) {
    const nav = g.world.nav;
    const from = junctionAhead(v, g) ?? nav.nearestOn(v.level, v.x, v.y, 90 * M) ?? nav.nearestCore(v.x, v.y, 90 * M);
    const to = nav.nearestCore(b.goalX, b.goalY, 120 * M);
    if (!from || !to) {
      b.path.length = 0;
      b.repath = NONE_FOR;
      return true;
    }
    job = g.routes.ask(nav, from, to);
    asked.set(v, job);
  }
  if (!job.done) return false;
  asked.delete(v);
  b.path = job.path ?? [];
  b.pathI = 0;
  b.repath = b.path.length ? 0 : NONE_FOR;
  return true;
}

/** The end of the street a car is on that lies ahead of it, as a driver in no hurry goes (null off the streets). */
function junctionAhead(v: Vehicle, g: Game): NavNode | null {
  const hit = g.world.nav.nearestEdge(v.x, v.y, 30 * M, (e) => e.road.level === v.level && e.from.core && e.to.core);
  if (!hit) return null;
  return hit.edge.dirX * Math.cos(v.angle) + hit.edge.dirY * Math.sin(v.angle) >= 0 ? hit.edge.to : hit.edge.from;
}

function segmentDist(x: number, y: number, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l)) : 0;
  return Math.hypot(x - a.x - dx * t, y - a.y - dy * t);
}

/** How far its way lies off its nose (radians): its next node (or the `i`th), or the goal. */
function wayOff(v: Vehicle, b: VehicleBrain, i = b.pathI): number {
  const node = b.path[i];
  return angleDiff(v.angle, Math.atan2((node?.y ?? b.goalY) - v.y, (node?.x ?? b.goalX) - v.x));
}

/** Its way lies behind it: back and forth with the wheel turned until it faces it (a three-point turn). */
export function turnRound(v: Vehicle, b: VehicleBrain, dt: number): boolean {
  const err = wayOff(v, b);
  if (b.state !== 'turning') {
    if (Math.abs(err) < TURN.start || Math.abs(v.speed) > TURN.slow * M) return false;
    b.state = 'turning';
    b.deployTimer = 0;
  }
  b.deployTimer += dt;
  if (Math.abs(err) < TURN.done || b.deployTimer > TURN.most) {
    b.state = 'drive';
    return false;
  }
  manoeuvre(v, b, err);
  return true;
}

/**
 * Waiting at a start (`lineUp`), its way known and behind it: the same three-point turn, still
 * waiting (`deployed`), once (`deployTimer` counts it; past `most` it is over). Its way starts
 * from the node it turns to.
 */
function lineUp(v: Vehicle, b: VehicleBrain, dt: number): boolean {
  if (!b.path.length || b.deployTimer > TURN.most) return false;
  // the first node it will drive to: past those it stands by (`alongPath` passes them at once), and
  // past a stretch that only comes back by it (its way asked from the junction ahead may turn there)
  const p = b.path;
  while (b.pathI < p.length - 1 && (dist(v.x, v.y, p[b.pathI]!.x, p[b.pathI]!.y) < NODE_REACH || segmentDist(v.x, v.y, p[b.pathI]!, p[b.pathI + 1]!) < NODE_REACH)) b.pathI++;
  const err = wayOff(v, b);
  if (b.deployTimer > 0 ? Math.abs(err) < TURN.done : Math.abs(err) < TURN.start) {
    if (b.deployTimer > 0) b.deployTimer = TURN.most + 1;
    return false;
  }
  b.deployTimer += dt;
  manoeuvre(v, b, err);
  return true;
}

/** One moment of a three-point turn, `deployTimer` seconds into it, its way `err` off its nose. */
function manoeuvre(v: Vehicle, b: VehicleBrain, err: number): void {
  const into = b.deployTimer % (2 * TURN.leg);
  // back against something: on to the forward leg at once
  if (into < TURN.leg && into > 0.5 && Math.abs(v.speed) < 0.3 * M) b.deployTimer += TURN.leg - into;
  const back = b.deployTimer % (2 * TURN.leg) < TURN.leg;
  v.input.throttle = back ? -0.7 : 0.6;
  v.input.brake = 0;
  v.input.handbrake = false;
  // backing, the wheel away from the way; going on, towards it
  v.input.steer = (err > 0 ? 1 : -1) * (back ? -1 : 1);
}

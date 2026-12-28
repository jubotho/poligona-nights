import type { Game } from '../Game';
import { M, angleLerp, damp, dist } from '../core/math';
import type { Rng } from '../core/math';
import { RUNAWAY, WALKER } from '../data/npcs';
import type { NpcTypeDef } from '../data/npcs';
import { POLICE_FROST, getThrower } from '../data/frost';
import { TEXT } from '../data/text';
import type { PlayerTarget } from '../game/types';
import type { NavEdge, NavNode } from '../world/NavGraph';
import { Entity } from './Entity';
import { stepFling } from './Fling';
import { newFrost, pace, stepFrost } from './frost';
import type { Frost } from './frost';
import type { Fling } from './Fling';
import type { Vehicle } from './Vehicle';

export type NpcState = 'idle' | 'walk' | 'flee' | 'chase';

/**
 * Pedestrians, police, couriers and contacts. Behaviour = `BRAINS[type.brain]`.
 * Nobody here can be hurt: the game is peaceful (owner, 2026-12-15).
 */
export class Npc extends Entity {
  readonly kind = 'npc' as const;
  override radius = 0.42 * M;
  readonly type: NpcTypeDef;
  brain: NpcTypeDef['brain'];
  state: NpcState = 'walk';
  readonly look: { shirt: string; pants: string; skin: string; hair: string };
  readonly pace: number;

  // pavement wandering
  edge: NavEdge | null = null;
  side: number;
  lateral: number;
  idleTimer = 0;
  stuckTimer = 0;
  // running away from a scare
  fleeX = 0;
  fleeY = 0;
  fleeTimer = 0;
  fleeTurn = 0;
  /** A runaway: where they began (their leash is measured from there). A walker: where they are going, and how hard (1: their walk). */
  homeX = 0;
  homeY = 0;
  goalX = 0;
  goalY = 0;
  goalPace = 1;
  /** Delay before a nearby panic reaches this pedestrian. */
  alertDelay = -1;
  // police: where they last saw the player
  sees = false;
  senseTimer: number;
  lastSeenX = 0;
  lastSeenY = 0;
  path: NavNode[] = [];
  pathI = 0;
  pathTimer = 0;
  // vehicles
  /** Riding in this vehicle (not drawn, not simulated on foot). */
  vehicle: Vehicle | null = null;
  /** The unit this officer climbed out of. */
  homeVehicle: Vehicle | null = null;
  // presentation + misc
  walkPhase: number;
  /** Dialog contact shown as a portrait (character id). */
  character = '';
  /** Leaves the world as soon as nobody is looking. */
  fading = false;
  /** A conversation of their own, started with F (a seller's shop, a job they offer); '' = none. */
  talk = '';
  /** Has a job for this player (`Slot.id`; 0: for nobody): a mark over their head (game/Encounters.ts). */
  hails = 0;
  /** Thrown off a motorbike (entities/Fling.ts): the feet's height above the road (px) and its speed. */
  fling: Fling | null = null;
  z = 0;
  vz = 0;
  /** How cold they are (entities/frost.ts): frost slows them, a freeze holds them still. */
  frost: Frost = newFrost();
  /** An officer: seconds till their next shot of frost at the player they chase. */
  fireIn = 0;
  /** An officer: seconds more they hold their frost out (over 0: it is in their hand; a browser is told only whether). */
  armed = 0;
  /** Where the last frost that hit them came from (they run from there once thawed). */
  chilledFromX = 0;
  chilledFromY = 0;

  constructor(id: number, type: NpcTypeDef, rng: Rng) {
    super(id);
    this.type = type;
    this.brain = type.brain;
    this.pace = rng.range(0.85, 1.15);
    this.side = rng.chance(0.5) ? 1 : -1;
    this.lateral = rng.range(0.2, 0.9);
    this.senseTimer = rng.range(0, 0.2);
    this.walkPhase = rng.range(0, 6);
    const l = type.look;
    this.look = { shirt: rng.pick(l.shirts), pants: rng.pick(l.pants), skin: rng.pick(l.skins), hair: rng.pick(l.hairs) };
    this.radius = 0.42 * M * (0.92 + l.build * 0.08);
  }

  /** Standing in the world (not riding in a vehicle). */
  get active(): boolean {
    return this.alive && this.vehicle === null;
  }

  startFlee(fromX: number, fromY: number, time: number): void {
    if (this.brain !== 'civilian') return;
    this.state = 'flee';
    this.fleeX = fromX;
    this.fleeY = fromY;
    this.fleeTimer = Math.max(this.fleeTimer, time);
  }

  update(dt: number, g: Game): void {
    if (this.fling) {
      // thrown off a motorbike: nobody steers a body in the air or on the road
      stepFling(this, dt);
      return;
    }
    if (this.vehicle) {
      const v = this.vehicle;
      if (v.wreck) {
        // the car is done for: climb out beside it, unhurt
        this.vehicle = null;
        v.passengers = v.passengers.filter((o) => o !== this);
        const q = g.world.pushOutOfBuildings(v.x - Math.sin(v.angle) * (v.halfW + 0.8 * M), v.y + Math.cos(v.angle) * (v.halfW + 0.8 * M), this.radius + 2);
        this.place(q.x, q.y, v.angle);
        this.level = g.world.decks.beside(v.level, q.x, q.y);
        this.startFlee(v.x, v.y, g.rng.range(6, 10));
        return;
      }
      // riding: glued to the seat
      this.x = v.x;
      this.y = v.y;
      this.level = v.level;
      this.vx = this.vy = 0;
      return;
    }
    if (stepFrost(this.frost, dt)) {
      // thawed: a shiver, a word, and off they go from whoever threw it
      g.fx.popup(g.rng.pick(TEXT.frost.thawed), this.x, this.y - 22, '#bfe8ff', 13);
      this.startFlee(this.chilledFromX, this.chilledFromY, g.rng.range(4, 7));
    }
    if (this.frost.frozen > 0) {
      // an ice statue: their pose holds (the view), their brain waits
      this.vx = this.vy = 0;
      return;
    }
    BRAINS[this.brain](this, g, dt);
  }
}

// ------------------------------------------------------------------ helpers
function halt(n: Npc, dt: number): void {
  n.vx = damp(n.vx, 0, 12, dt);
  n.vy = damp(n.vy, 0, 12, dt);
}
function face(n: Npc, x: number, y: number, dt: number, rate = 10): void {
  n.angle = angleLerp(n.angle, Math.atan2(y - n.y, x - n.x), 1 - Math.exp(-rate * dt));
}
/** Walk toward a point; true once within `arrive`. */
function steer(n: Npc, tx: number, ty: number, speed: number, dt: number, arrive = 0.5 * M, faceMove = true): boolean {
  // cold slows them
  speed *= pace(n.frost);
  const dx = tx - n.x,
    dy = ty - n.y;
  const d = Math.hypot(dx, dy);
  if (d < arrive) {
    halt(n, dt);
    return true;
  }
  n.vx = damp(n.vx, (dx / d) * speed, 9, dt);
  n.vy = damp(n.vy, (dy / d) * speed, 9, dt);
  if (faceMove) n.angle = angleLerp(n.angle, Math.atan2(n.vy, n.vx), 1 - Math.exp(-9 * dt));
  n.walkPhase += dt * (speed / M) * 1.9;
  return false;
}

function edgeTarget(n: Npc, e: NavEdge): { x: number; y: number } {
  const off = n.side * (e.road.cls === 'foot' ? n.lateral * M : e.road.width / 2 + (0.6 + n.lateral) * M);
  return { x: e.to.x - e.dirY * off, y: e.to.y + e.dirX * off };
}

/** Roads the pavements' graph leaves out (`WorldMap.graphs`): nobody strolls along them. */
const NO_PAVEMENT = new Set(['trunk', 'primary', 'link']);

function wander(n: Npc, g: Game, dt: number): void {
  if (n.idleTimer > 0) {
    n.idleTimer -= dt;
    halt(n, dt);
    return;
  }
  // down off a big bridge's road: back to the pavements
  if (n.edge && n.level === 0 && NO_PAVEMENT.has(n.edge.road.cls)) n.edge = null;
  if (!n.edge) {
    const mine = (e: NavEdge): boolean => e.road.level === n.level;
    // on a bridge the map gives no pavement (a boulevard's viaduct): along its road to its end
    const hit = g.world.pedNav.nearestEdge(n.x, n.y, 60 * M, mine) ?? (n.level > 0 ? g.world.nav.nearestEdge(n.x, n.y, 60 * M, mine) : null);
    if (!hit) {
      halt(n, dt);
      return;
    }
    n.edge = hit.edge;
  }
  const t = edgeTarget(n, n.edge);
  const before = dist(n.x, n.y, t.x, t.y);
  if (steer(n, t.x, t.y, n.type.walk * n.pace * M, dt, 1.4 * M)) {
    n.edge = g.world.pedNav.nextEdge(n.edge, g.rng.next());
    if (g.rng.chance(0.07)) n.idleTimer = g.rng.range(1.5, 5);
    if (g.rng.chance(0.1)) n.side = -n.side;
    return;
  }
  // walls in the way? give up on this edge after a while
  n.stuckTimer = Math.hypot(n.vx, n.vy) < 0.25 * M && before > 2 * M ? n.stuckTimer + dt : 0;
  if (n.stuckTimer > 1.6) {
    n.stuckTimer = 0;
    n.side = -n.side;
    n.edge = g.world.pedNav.nextEdge(n.edge, g.rng.next());
  }
}

function flee(n: Npc, g: Game, dt: number): void {
  n.fleeTimer -= dt;
  let dx = n.x - n.fleeX,
    dy = n.y - n.fleeY;
  const d = Math.hypot(dx, dy) || 1;
  dx /= d;
  dy /= d;
  // blocked by a wall: slide sideways for a moment
  if (Math.hypot(n.vx, n.vy) < n.type.run * M * 0.3) n.stuckTimer += dt;
  else n.stuckTimer = Math.max(0, n.stuckTimer - dt);
  if (n.stuckTimer > 0.35) {
    n.stuckTimer = 0;
    n.fleeTurn = (g.rng.chance(0.5) ? 1 : -1) * g.rng.range(0.9, 1.6);
  }
  n.fleeTurn = damp(n.fleeTurn, 0, 0.6, dt);
  const c = Math.cos(n.fleeTurn),
    s = Math.sin(n.fleeTurn);
  steer(n, n.x + (dx * c - dy * s) * 100, n.y + (dx * s + dy * c) * 100, n.type.run * n.pace * M, dt);
  if (n.fleeTimer <= 0) {
    n.state = 'walk';
    n.edge = null;
  }
}

/** Refresh line of sight to the player being chased a few times per second. */
function sense(n: Npc, g: Game, t: PlayerTarget, dt: number): number {
  const d = dist(n.x, n.y, t.x, t.y);
  n.senseTimer -= dt;
  if (n.senseTimer <= 0) {
    n.senseTimer = 0.2;
    // one on a bridge overhead, or on the street under it, is out of reach: not seen, and the way there is round
    n.sees = d < n.type.sightRange * M && (t.level === n.level || g.world.decks.joined(t, n)) && g.world.lineOfSight(n.x, n.y, t.x, t.y);
    if (n.sees) {
      n.lastSeenX = t.x;
      n.lastSeenY = t.y;
    }
  }
  return d;
}

/** Follow the pavement graph toward a point that is out of sight. */
function pathTo(n: Npc, g: Game, tx: number, ty: number, speed: number, dt: number): void {
  n.pathTimer -= dt;
  if (n.pathTimer <= 0) {
    n.pathTimer = 1.1 + g.rng.range(0, 0.4);
    const nav = g.world.pedNav;
    const a = nav.nearestNode(n.x, n.y, 80 * M),
      b = nav.nearestNode(tx, ty, 80 * M);
    n.path = a && b ? (nav.findPath(a, b, 2500) ?? []) : [];
    n.pathI = n.path.length > 1 ? 1 : 0;
  }
  const node = n.path[n.pathI];
  if (!node || dist(n.x, n.y, tx, ty) < 9 * M) {
    steer(n, tx, ty, speed, dt);
    return;
  }
  if (steer(n, node.x, node.y, speed, dt, 1.8 * M)) n.pathI++;
}

/** Walk back to the unit this NPC came from and climb in. True while doing so. */
function returnToVehicle(n: Npc, g: Game, dt: number): boolean {
  const v = n.homeVehicle;
  if (!v || !v.alive || v.wreck || v.onFire || v.driver === 'player' || !v.brain) return false;
  if (steer(n, v.x, v.y, n.type.run * M, dt, v.halfW + 1.3 * M) && n.level === v.level) {
    v.brain.crewLeft++;
    v.brain.crewOut = v.brain.crewOut.filter((c) => c !== n);
    n.alive = false;
    g.audio.door(v.x, v.y);
  }
  return true;
}

// ------------------------------------------------------------------- brains
type Brain = (n: Npc, g: Game, dt: number) => void;

/**
 * AI behaviours, selected by `NpcTypeDef.brain`. Adding a new *behaviour* means
 * adding a function here; adding a new *kind of person* is data only.
 */
export const BRAINS: Record<NpcTypeDef['brain'], Brain> = {
  civilian(n, g, dt) {
    if (n.alertDelay >= 0) {
      n.alertDelay -= dt;
      if (n.alertDelay < 0) n.startFlee(n.fleeX, n.fleeY, g.rng.range(6, 10));
    }
    if (n.state === 'flee') flee(n, g, dt);
    else {
      n.state = 'walk';
      wander(n, g, dt);
    }
  },

  police(n, g, dt) {
    n.armed = Math.max(0, n.armed - dt);
    // an officer is after the player whose heat brought them (their `owner`)
    const chased = g.slot(n.owner);
    const w = chased?.wanted;
    if (!chased || !w || w.level === 0) {
      // stand down: back to the car, or drift away once off screen
      n.sees = false;
      n.state = 'walk';
      if (!returnToVehicle(n, g, dt)) {
        n.fading = true;
        wander(n, g, dt);
      }
      return;
    }
    n.fading = false;
    const t = chased.playerTarget();
    const d = sense(n, g, t, dt);
    // suspect is driving off: get back in and give chase
    if (t.inVehicle && d > 26 * M && Math.hypot(t.vx, t.vy) > 5 * M && returnToVehicle(n, g, dt)) return;
    // run the suspect down to put the cuffs on (WantedSystem does the arresting)
    if (n.sees || (d < 5 * M && t.level === n.level)) {
      n.state = 'chase';
      steer(n, t.x, t.y, n.type.run * M, dt, 1.0 * M);
      face(n, t.x, t.y, dt);
      // from two stars, frost at a suspect on foot they see: frozen, they are easier to cuff
      n.fireIn -= dt;
      const out = n.sees && !t.inVehicle && w.level >= POLICE_FROST.stars;
      if (out) n.armed = POLICE_FROST.keepOut;
      if (n.fireIn <= 0 && out && d < POLICE_FROST.range * M && d > POLICE_FROST.near * M) {
        n.fireIn = g.rng.range(POLICE_FROST.every[0], POLICE_FROST.every[1]);
        const def = getThrower(POLICE_FROST.thrower);
        const lead = d / (def.speed * M);
        g.shots.fire(def, n.x, n.y, t.x + t.vx * lead, t.y + t.vy * lead, 0, n.id, n.level);
      }
    } else {
      n.state = 'walk';
      pathTo(n, g, w.lastKnownX, w.lastKnownY, n.type.run * 0.9 * M, dt);
    }
  },

  follower(n, g, dt) {
    // they go with the player whose quest they are in
    const p = g.slot(n.owner)?.player;
    if (!p) {
      halt(n, dt);
      n.state = 'idle';
      return;
    }
    const v = p.vehicle;
    if (v) {
      // climb into the player's car when close enough
      // (to the nearest of its side or its nose: a bus is ten metres long)
      const axis = Math.max(0, v.halfL - v.halfW);
      const along = Math.max(-axis, Math.min(axis, (n.x - v.x) * Math.cos(v.angle) + (n.y - v.y) * Math.sin(v.angle)));
      if (steer(n, v.x + Math.cos(v.angle) * along, v.y + Math.sin(v.angle) * along, n.type.run * M, dt, v.halfW + 1.4 * M) && Math.hypot(v.vx, v.vy) < 3 * M && n.level === v.level) {
        n.vehicle = v;
        if (!v.passengers.includes(n)) v.passengers.push(n);
        g.audio.door(v.x, v.y);
      }
      n.state = 'walk';
      return;
    }
    const d = dist(n.x, n.y, p.x, p.y);
    if (d > 2.6 * M) steer(n, p.x, p.y, (d > 7 * M ? n.type.run : n.type.walk * 1.6) * M, dt, 2.2 * M);
    else {
      halt(n, dt);
      face(n, p.x, p.y, dt, 5);
    }
    n.state = d > 2.6 * M ? 'walk' : 'idle';
  },

  contact(n, g, dt) {
    halt(n, dt);
    n.state = 'idle';
    const p = g.nearestPlayer(n.x, n.y);
    if (p && dist(n.x, n.y, p.x, p.y) < 12 * M) face(n, p.x, p.y, dt, 5);
  },

  runaway(n, g, dt) {
    // from the player whose story they are in, wherever that player is (on foot or in a car)
    const t = g.slot(n.owner)?.playerTarget();
    const d = t ? dist(n.x, n.y, t.x, t.y) : Infinity;
    const spent = dist(n.x, n.y, n.homeX, n.homeY) > RUNAWAY.leash * M;
    if (t && !spent && d < (n.state === 'flee' ? RUNAWAY.calm : RUNAWAY.scare) * M) {
      n.fleeX = t.x;
      n.fleeY = t.y;
      // `flee` ends by its timer: this one ends by how far the player is
      n.fleeTimer = 1;
      flee(n, g, dt);
      n.state = 'flee';
      return;
    }
    halt(n, dt);
    n.state = 'idle';
    if (t && d < 30 * M) face(n, t.x, t.y, dt, 5);
  },

  walker(n, g, dt) {
    if (dist(n.x, n.y, n.goalX, n.goalY) < 2 * M) {
      halt(n, dt);
      n.state = 'idle';
      return;
    }
    pathTo(n, g, n.goalX, n.goalY, Math.max(n.type.walk, WALKER.least) * n.goalPace * M, dt);
    n.state = 'walk';
  },
};

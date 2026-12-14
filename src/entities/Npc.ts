import type { Game } from '../Game';
import { M, angleLerp, chance, damp, dist, pick, rnd } from '../core/math';
import type { NpcTypeDef } from '../data/npcs';
import { WORLD_CONFIG, weaponPickup } from '../data/world';
import { MELEE_WEAPON, getWeapon } from '../data/weapons';
import type { WeaponDef } from '../data/weapons';
import type { NavEdge, NavNode } from '../world/NavGraph';
import { Entity } from './Entity';
import type { Vehicle } from './Vehicle';

export type NpcState = 'idle' | 'walk' | 'flee' | 'combat' | 'down' | 'dead';

export interface HitInfo {
  byPlayer: boolean;
  headshot?: boolean;
  /** Knock-back velocity (px/s). */
  kx?: number;
  ky?: number;
  cause: string;
}

/** Pedestrians, police, gang members, couriers and contacts. Behaviour = `BRAINS[type.brain]`. */
export class Npc extends Entity {
  readonly kind = 'npc' as const;
  override radius = 0.42 * M;
  readonly type: NpcTypeDef;
  brain: NpcTypeDef['brain'];
  health: number;
  state: NpcState = 'walk';
  readonly look: { shirt: string; pants: string; skin: string; hair: string };
  readonly pace = rnd(0.85, 1.15);

  // pavement wandering
  edge: NavEdge | null = null;
  side = chance(0.5) ? 1 : -1;
  lateral = rnd(0.2, 0.9);
  idleTimer = 0;
  stuckTimer = 0;
  // threats
  fleeX = 0;
  fleeY = 0;
  fleeTimer = 0;
  fleeTurn = 0;
  /** Delay before a nearby panic reaches this pedestrian. */
  alertDelay = -1;
  // combat
  weapon: WeaponDef | null;
  fireCooldown = rnd(0.2, 0.8);
  burstLeft = 0;
  sees = false;
  senseTimer = rnd(0, 0.2);
  lastSeenX = 0;
  lastSeenY = 0;
  strafe = chance(0.5) ? 1 : -1;
  strafeTimer = 0;
  hostile = false;
  homeX = 0;
  homeY = 0;
  path: NavNode[] = [];
  pathI = 0;
  pathTimer = 0;
  // vehicles
  /** Riding in this vehicle (not drawn, not simulated on foot). */
  vehicle: Vehicle | null = null;
  /** The unit this officer / gunman climbed out of. */
  homeVehicle: Vehicle | null = null;
  // presentation + misc
  walkPhase = rnd(0, 6);
  deadTime = 0;
  downTimer = 0;
  hitFlash = 0;
  recoilAnim = 0;
  punchAnim = 0;
  /** Dialog contact shown as a portrait (character id). */
  character = '';
  knockX = 0;
  knockY = 0;
  /** Seconds before a vehicle may hurt this NPC again. */
  hitCooldown = 0;
  /** Leaves the world as soon as nobody is looking. */
  fading = false;

  constructor(type: NpcTypeDef) {
    super();
    this.type = type;
    this.brain = type.brain;
    this.health = type.health;
    this.weapon = type.weapon ? getWeapon(type.weapon) : null;
    const l = type.look;
    this.look = { shirt: pick(l.shirts), pants: pick(l.pants), skin: pick(l.skins), hair: pick(l.hairs) };
    this.radius = 0.42 * M * (0.92 + l.build * 0.08);
  }

  get dead(): boolean {
    return this.state === 'dead';
  }
  /** Standing in the world (alive, not riding in a vehicle). */
  get active(): boolean {
    return this.alive && this.state !== 'dead' && this.vehicle === null;
  }

  startFlee(fromX: number, fromY: number, time: number): void {
    if (this.dead || this.state === 'down' || this.brain !== 'civilian') return;
    this.state = 'flee';
    this.fleeX = fromX;
    this.fleeY = fromY;
    this.fleeTimer = Math.max(this.fleeTimer, time);
  }

  knockDown(vx: number, vy: number, time: number): void {
    if (this.dead) return;
    this.state = 'down';
    this.downTimer = time;
    this.knockX = vx;
    this.knockY = vy;
    this.angle = Math.atan2(vy, vx);
  }

  damage(g: Game, amount: number, hit: HitInfo): void {
    if (this.dead || !this.alive) return;
    this.health -= amount;
    this.hitFlash = 1;
    if (hit.kx !== undefined && hit.ky !== undefined) {
      this.knockX += hit.kx;
      this.knockY += hit.ky;
    }
    g.fx.blood(this.x, this.y, Math.atan2(hit.ky ?? 0, hit.kx ?? 1), amount > 30 ? 9 : 5);
    const cop = this.type.faction === 'police';
    if (this.health <= 0) {
      this.health = 0;
      this.state = 'dead';
      this.deadTime = 0;
      this.vehicle = null;
      this.angle = Math.atan2(hit.ky ?? Math.sin(this.angle), hit.kx ?? Math.cos(this.angle));
      g.fx.decal('blood', this.x, this.y, rnd(0.7, 1.2) * M);
      const [lo, hi] = this.type.cash;
      if (hi > 0) g.spawnPickup(WORLD_CONFIG.lootPickup, this.x + rnd(-8, 8), this.y + rnd(-8, 8), { amount: Math.round(rnd(lo, hi)), expires: 45 });
      const drop = this.weapon && chance(this.type.dropWeaponChance) ? weaponPickup(this.weapon.id) : undefined;
      if (drop) g.spawnPickup(drop.id, this.x + rnd(-10, 10), this.y + rnd(-10, 10), { expires: 60 });
      if (hit.byPlayer) {
        g.reportCrime(cop ? 'cop_murder' : 'murder', this.x, this.y);
        if (hit.headshot) g.fx.popup('HEADSHOT', this.x, this.y - 14, '#ff2e88', 15);
      }
      g.bus.emit('NPC_KILLED', { npc: this, byPlayer: hit.byPlayer, headshot: !!hit.headshot, cause: hit.cause });
      return;
    }
    if (hit.byPlayer) {
      g.reportCrime(cop ? 'cop_assault' : 'assault', this.x, this.y);
      if (this.brain === 'hostile' && !this.hostile) g.makeHostile(this.tag, this);
      if (this.brain === 'civilian') {
        // most people run; the brave (or foolish) ones swing back
        if (chance(this.type.courage)) {
          this.brain = 'hostile';
          this.hostile = true;
          this.weapon = MELEE_WEAPON;
        } else this.startFlee(g.player.x, g.player.y, rnd(7, 11));
      }
    }
  }

  update(dt: number, g: Game): void {
    this.hitFlash = Math.max(0, this.hitFlash - dt * 4);
    this.recoilAnim = Math.max(0, this.recoilAnim - dt * 9);
    this.punchAnim = Math.max(0, this.punchAnim - dt * 5);
    this.hitCooldown = Math.max(0, this.hitCooldown - dt);
    if (this.state === 'dead') {
      this.deadTime += dt;
      this.vx = damp(this.vx, 0, 7, dt) + this.knockX;
      this.vy = damp(this.vy, 0, 7, dt) + this.knockY;
      this.knockX = damp(this.knockX, 0, 9, dt);
      this.knockY = damp(this.knockY, 0, 9, dt);
      return;
    }
    if (this.vehicle) {
      // riding: glued to the seat
      this.x = this.vehicle.x;
      this.y = this.vehicle.y;
      this.vx = this.vy = 0;
      if (this.vehicle.wreck) {
        const v = this.vehicle;
        this.vehicle = null;
        this.damage(g, 999, { byPlayer: v.lastHitByPlayer, cause: 'explosion' });
      }
      return;
    }
    if (this.state === 'down') {
      this.downTimer -= dt;
      this.vx = this.knockX;
      this.vy = this.knockY;
      this.knockX = damp(this.knockX, 0, 5, dt);
      this.knockY = damp(this.knockY, 0, 5, dt);
      if (this.downTimer <= 0) {
        this.state = 'walk';
        if (this.brain === 'civilian') this.startFlee(this.x - this.knockX, this.y - this.knockY, rnd(6, 10));
      }
      return;
    }
    BRAINS[this.brain](this, g, dt);
    this.vx += this.knockX;
    this.vy += this.knockY;
    this.knockX = damp(this.knockX, 0, 10, dt);
    this.knockY = damp(this.knockY, 0, 10, dt);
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

function wander(n: Npc, g: Game, dt: number): void {
  if (n.idleTimer > 0) {
    n.idleTimer -= dt;
    halt(n, dt);
    return;
  }
  if (!n.edge) {
    const hit = g.world.pedNav.nearestEdge(n.x, n.y, 60 * M);
    if (!hit) {
      halt(n, dt);
      return;
    }
    n.edge = hit.edge;
  }
  const t = edgeTarget(n, n.edge);
  const before = dist(n.x, n.y, t.x, t.y);
  if (steer(n, t.x, t.y, n.type.walk * n.pace * M, dt, 1.4 * M)) {
    n.edge = g.world.pedNav.nextEdge(n.edge, Math.random());
    if (chance(0.07)) n.idleTimer = rnd(1.5, 5);
    if (chance(0.1)) n.side = -n.side;
    return;
  }
  // walls in the way? give up on this edge after a while
  n.stuckTimer = Math.hypot(n.vx, n.vy) < 0.25 * M && before > 2 * M ? n.stuckTimer + dt : 0;
  if (n.stuckTimer > 1.6) {
    n.stuckTimer = 0;
    n.side = -n.side;
    n.edge = g.world.pedNav.nextEdge(n.edge, Math.random());
  }
}

function flee(n: Npc, dt: number): void {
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
    n.fleeTurn = (chance(0.5) ? 1 : -1) * rnd(0.9, 1.6);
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

/** Refresh line of sight to the player a few times per second. */
function sense(n: Npc, g: Game, dt: number): number {
  const t = g.playerTarget();
  const d = dist(n.x, n.y, t.x, t.y);
  n.senseTimer -= dt;
  if (n.senseTimer <= 0) {
    n.senseTimer = 0.2;
    const was = n.sees;
    n.sees = d < n.type.sightRange * M && g.world.lineOfSight(n.x, n.y, t.x, t.y);
    if (n.sees) {
      n.lastSeenX = t.x;
      n.lastSeenY = t.y;
      if (!was) n.fireCooldown = Math.max(n.fireCooldown, n.type.reaction * rnd(0.5, 1));
    }
  }
  return d;
}

/** Follow the pavement graph toward a point that is out of sight. */
function pathTo(n: Npc, g: Game, tx: number, ty: number, speed: number, dt: number): void {
  n.pathTimer -= dt;
  if (n.pathTimer <= 0) {
    n.pathTimer = 1.1 + rnd(0, 0.4);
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

function shootAt(n: Npc, g: Game, dt: number, d: number): void {
  const w = n.weapon;
  if (!w) return;
  const t = g.playerTarget();
  n.fireCooldown -= dt;
  if (w.kind === 'melee') {
    if (d < (w.range + 0.3) * M && n.fireCooldown <= 0) {
      n.fireCooldown = w.fireInterval * 1.6 + rnd(0, 0.3);
      n.punchAnim = 1;
      g.weapons.npcMelee(n, w);
    }
    return;
  }
  if (n.fireCooldown > 0) return;
  // lead a moving target a little, then add the shooter's own error
  const lead = d / (w.bulletSpeed * M);
  const ax = t.x + t.vx * lead * 0.6,
    ay = t.y + t.vy * lead * 0.6;
  const speedErr = 1 + Math.hypot(t.vx, t.vy) / (14 * M);
  const err = w.spread * n.type.aimError * speedErr + 0.02;
  g.weapons.fire(n, w, Math.atan2(ay - n.y, ax - n.x) + rnd(-err, err));
  n.recoilAnim = 1;
  if (w.auto) {
    if (n.burstLeft <= 0) n.burstLeft = Math.round(rnd(2, 4));
    n.burstLeft--;
    n.fireCooldown = n.burstLeft > 0 ? w.fireInterval : n.type.reaction * rnd(0.8, 1.5);
  } else n.fireCooldown = Math.max(w.fireInterval, n.type.reaction * rnd(0.7, 1.4));
}

/** Shared gunfight movement: close to a comfortable range, then strafe. */
function fight(n: Npc, g: Game, dt: number, d: number): void {
  const t = g.playerTarget();
  const w = n.weapon;
  const range = (w && w.kind !== 'melee' ? n.type.fireRange : 1.2) * M;
  n.state = 'combat';
  face(n, t.x, t.y, dt, 12);
  if (w && w.kind === 'melee') {
    steer(n, t.x, t.y, n.type.run * M, dt, 1.0 * M, false);
  } else if (d > range * 0.75) {
    steer(n, t.x, t.y, n.type.run * 0.8 * M, dt, 1 * M, false);
  } else {
    n.strafeTimer -= dt;
    if (n.strafeTimer <= 0) {
      n.strafeTimer = rnd(0.7, 1.8);
      n.strafe = chance(0.3) ? 0 : chance(0.5) ? 1 : -1;
    }
    const dx = (t.x - n.x) / (d || 1),
      dy = (t.y - n.y) / (d || 1);
    const back = d < range * 0.35 ? -0.7 : 0;
    const sp = n.type.walk * 1.5 * M;
    n.vx = damp(n.vx, (-dy * n.strafe + dx * back) * sp, 8, dt);
    n.vy = damp(n.vy, (dx * n.strafe + dy * back) * sp, 8, dt);
    if (n.strafe !== 0 || back !== 0) n.walkPhase += dt * 4;
  }
  if (d < range) shootAt(n, g, dt, d);
}

/** Walk back to the unit this NPC came from and climb in. True while doing so. */
function returnToVehicle(n: Npc, g: Game, dt: number): boolean {
  const v = n.homeVehicle;
  if (!v || !v.alive || v.wreck || v.onFire || v.driver === 'player' || !v.brain) return false;
  if (steer(n, v.x, v.y, n.type.run * M, dt, v.halfW + 1.3 * M)) {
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
      if (n.alertDelay < 0) n.startFlee(n.fleeX, n.fleeY, rnd(6, 10));
    }
    if (n.state === 'flee') flee(n, dt);
    else {
      n.state = 'walk';
      wander(n, g, dt);
    }
  },

  police(n, g, dt) {
    const w = g.wanted;
    if (w.level === 0) {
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
    const d = sense(n, g, dt);
    const t = g.playerTarget();
    // suspect is driving off: get back in and give chase
    if (t.inVehicle && d > 26 * M && Math.hypot(t.vx, t.vy) > 5 * M && returnToVehicle(n, g, dt)) return;
    if (n.sees && w.lethal) {
      fight(n, g, dt, d);
    } else if (n.sees || d < 5 * M) {
      n.state = 'combat';
      steer(n, t.x, t.y, n.type.run * M, dt, 1.0 * M);
      face(n, t.x, t.y, dt);
    } else {
      n.state = 'walk';
      pathTo(n, g, w.lastKnownX, w.lastKnownY, n.type.run * 0.9 * M, dt);
    }
  },

  hostile(n, g, dt) {
    const t = g.playerTarget();
    if (!n.hostile) {
      halt(n, dt);
      n.state = 'idle';
      if (dist(n.x, n.y, t.x, t.y) < 14 * M) face(n, t.x, t.y, dt, 5);
      return;
    }
    if (g.player.dead) {
      halt(n, dt);
      return;
    }
    const d = sense(n, g, dt);
    if (n.sees) fight(n, g, dt, d);
    else {
      n.state = 'walk';
      pathTo(n, g, n.lastSeenX || t.x, n.lastSeenY || t.y, n.type.run * 0.85 * M, dt);
      if (dist(n.x, n.y, n.lastSeenX, n.lastSeenY) < 3 * M) {
        n.lastSeenX = t.x;
        n.lastSeenY = t.y;
      }
    }
  },

  follower(n, g, dt) {
    const p = g.player;
    const v = p.vehicle;
    if (v) {
      // climb into the player's car when close enough
      if (steer(n, v.x, v.y, n.type.run * M, dt, v.halfW + 1.4 * M) && Math.abs(v.speed) < 3 * M) {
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
    if (dist(n.x, n.y, g.player.x, g.player.y) < 12 * M) face(n, g.player.x, g.player.y, dt, 5);
  },
};

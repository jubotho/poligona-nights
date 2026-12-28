import type { Game } from '../Game';
import { M, clamp } from '../core/math';
import { bumpWeight, partingSpeed, shakeOf, softKnock, spared, spares, throwAstray } from './Bumpers';
import { Hitches } from './Hitches';

/** A car slower than this (px/s) is solid to people; a faster one passes through them. */
const SOLID_BELOW = 2 * M;
import type { Vec2 } from '../core/math';
import type { Npc } from '../entities/Npc';
import type { Player } from '../entities/Player';
import type { Slot } from '../game/Slot';
import { Vehicle } from '../entities/Vehicle';
import { airborne, heightOf, sameLevel } from '../entities/flight';
import { aloft, heightOver } from '../entities/parachute';
import { PLANES } from '../data/planes';
import { DECKS } from '../data/decks';
import type { DeckCell } from '../world/Decks';
import type { Contact } from '../world/WorldMap';

/** What a car is said to have hit when a deck's parapet or abutment stopped it (one knock, as with a building). */
const DECK_WALL = {};

export interface Manifold {
  nx: number;
  ny: number;
  depth: number;
}

/** A car's box on the ground: where, which way, how long and wide. */
export interface Box {
  x: number;
  y: number;
  angle: number;
  halfL: number;
  halfW: number;
}

/**
 * Collision detection + response:
 *  - circle vs building polygons (closest-point, sliding) for people,
 *  - three circles per car vs building polygons with rigid-body impulses
 *    (a trailer only follows its tractor: systems/Hitches.ts),
 *  - who is on a bridge's deck and who under it (`level`, world/Decks.ts): the two never
 *    meet, a deck's parapet holds what is on it, its abutment keeps out what is under,
 *  - OBB vs OBB (separating axis theorem) for car-vs-car impulses,
 *  - people out of standing cars (moving cars pass through them: nobody gets hurt),
 *  for every player (`g.slots`) alike.
 */
const idOrder = (a: Vehicle, b: Vehicle): number => a.id - b.id;

/** The cars in the order of their ids (as they already are, nearly always: no copy then). */
function byId(cars: readonly Vehicle[]): readonly Vehicle[] {
  for (let i = 1; i < cars.length; i++) if (cars[i]!.id < cars[i - 1]!.id) return [...cars].sort(idOrder);
  return cars;
}

export class PhysicsSystem {
  private contact: Contact = { nx: 0, ny: 0, depth: 0, building: null };
  private manifold: Manifold = { nx: 0, ny: 0, depth: 0 };
  private cA: Vec2[] = [];
  private cB: Vec2[] = [];
  private nearV: Vehicle[] = [];
  private nearN: Npc[] = [];

  /**
   * 'world': the game's own step. 'live': a browser of the shared world moving cars ahead
   * of the game server (`net/Prediction.ts`): nothing is damaged, knocks are seen and
   * heard (the server's sound of them is not played there), `feel` feels its own car's.
   * 'replay': the same, again over steps already shown, so nothing is seen or heard.
   */
  private mode: 'world' | 'live' | 'replay' = 'world';
  private feel: Slot | null = null;

  constructor(private readonly g: Game) {}

  step(dt: number): void {
    const g = this.g;

    // ---- vehicles: integrate, then walls; then each other (the same two routines a browser runs ahead with)
    const cars = byId(g.vehicles);
    this.moveCars(cars, dt);
    g.hitches.follow(dt);
    g.rebuildGrids();
    this.meetCars(cars, (a) => {
      this.nearV.length = 0;
      g.vehicleGrid.queryRadius(a.x, a.y, a.radius + 4 * M, this.nearV);
      return this.nearV.sort(idOrder);
    });

    // ---- people
    for (const s of g.slots) {
      const p = s.player;
      if (p.vehicle) {
        // riding: on the level the car is on
        p.level = p.vehicle.level;
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      this.heroVsWorld(p);
    }
    for (const n of g.npcs) {
      if (!n.alive || n.vehicle) continue;
      n.x += n.vx * dt;
      n.y += n.vy * dt;
      this.circleVsWorld(n);
    }
    this.separatePeople();
    this.vehiclesVsPeople();

    // ---- keep the players inside the district
    for (const s of g.slots) this.keepInside(s.player.vehicle ?? s.player);
    // and a plane its pilot left in the air (gone from the game) turns back at the edge too
    for (const v of cars) if (v.driver !== 'player' && airborne(v)) this.keepInside(v);
  }

  /** In a browser of the shared world: told of each knock felt live there, so the server's sound of it is not played again. */
  onKnock: ((x: number, y: number) => void) | null = null;

  /**
   * One step of a few cars (and a hero on foot) the way `step` moves them, for a browser
   * of the shared world that runs ahead of the game server (`net/Prediction.ts`): each
   * car's own motion and the walls, a trailer behind its tractor, the cars against each
   * other, a standing car against the hero. Nothing is damaged and nobody is reported:
   * the server decides that. `feel`: the player whose car's knocks are seen, heard and
   * felt now; null while steps already shown are played again.
   */
  predictGroup(cars: readonly Vehicle[], hero: Player | null, dt: number, feel: Slot | null): void {
    this.mode = feel ? 'live' : 'replay';
    this.feel = feel;
    try {
      const group = byId(cars);
      this.moveCars(group, dt);
      for (const t of group) {
        if (!t.alive || !t.towedById) continue;
        const tractor = group.find((c) => c.id === t.towedById && c.trailerId === t.id);
        if (tractor) this.g.hitches.pull(tractor, t, dt);
      }
      this.meetCars(group, () => group);
      if (hero && !hero.vehicle) {
        hero.x += hero.vx * dt;
        hero.y += hero.vy * dt;
        this.heroVsWorld(hero);
        if (!hero.dead && !hero.indoor && !aloft(hero)) for (const v of cars) if (v.alive && (v.level === hero.level || this.g.world.decks.joined(v, hero)) && Math.hypot(v.vx, v.vy) <= SOLID_BELOW) this.pushOut(v, hero);
        this.keepInside(hero);
      }
      for (const v of cars) if (v.driver === 'player') this.keepInside(v);
    } finally {
      this.mode = 'world';
      this.feel = null;
    }
  }

  /**
   * Each car's own motion for a step, then the walls. The one routine for the game's own
   * step and for a browser of the shared world running ahead of it (`predictGroup`), so
   * the two cannot drift apart; `cars` in the order of their ids.
   */
  private moveCars(cars: readonly Vehicle[], dt: number): void {
    const decks = this.g.world.decks;
    for (const v of cars) {
      if (!v.alive || v.towedById) continue; // trailers follow their tractor
      // a plane up in the air never sleeps, however still: it has to come down
      const moving = v.occupied || airborne(v) || Math.abs(v.vx) + Math.abs(v.vy) + Math.abs(v.spin) > 0.5;
      if (!moving) {
        v.skid = 0;
        v.speed = 0;
        continue;
      }
      // the ground under a player's car, where it is at this step (the same on the server, live and played again)
      if (v.driver === 'player') v.surface = this.surfaceAt(v);
      // ice on the road (told to a browser too, so a car slides the same on both sides)
      v.ice = this.g.ice.list.length && !v.flight?.z ? this.g.ice.at(v.x, v.y) : 0;
      if (v.ice && !v.flight) v.spin += this.g.ice.twist(v.x, v.y, Math.hypot(v.vx, v.vy)) * dt;
      v.update(dt);
      if (v.flight?.landed) this.touchdown(v);
      // a plane keeps to the ground: no deck is its runway
      const near = decks.count && !v.flight ? decks.near(v.x, v.y) : undefined;
      if (near || v.level) decks.keep(v, near, DECKS.kerb * M);
      else {
        v.lx = v.x;
        v.ly = v.y;
      }
      this.vehicleVsWorld(v, near);
    }
  }

  /** A plane came down harder than its wheels take, or with a wing down: a crash. */
  private touchdown(v: Vehicle): void {
    const f = v.flight!;
    const hard = f.landed;
    f.landed = 0;
    this.impactFx(v, (hard + 3) * M, v.x, v.y, v.angle, false);
    if (this.mode === 'world') this.g.carDamage.damage(v, (hard * PLANES.crash * v.def.health) / 100, null, 'crash');
  }

  /**
   * The cars against each other, in one fixed order wherever it runs: the awake ones in
   * the order of their ids, each against its neighbours (`near`, in the order of their ids
   * too). A sleeping car is only hit, never the one that hits; two awake ones meet once,
   * the lower id first. With three or more touching the order decides the outcome, so the
   * game's step and a browser running ahead share this very loop.
   */
  private meetCars(cars: readonly Vehicle[], near: (a: Vehicle) => readonly Vehicle[]): void {
    for (const a of cars) {
      if (!a.alive) continue;
      if (!a.occupied && Math.abs(a.vx) + Math.abs(a.vy) < 0.5) continue; // asleep: only hit by awake ones
      for (const b of near(a)) {
        if (b === a || !b.alive || Hitches.coupled(a, b)) continue;
        const bAwake = b.occupied || Math.abs(b.vx) + Math.abs(b.vy) >= 0.5;
        if (bAwake && b.id < a.id) continue; // awake pairs are handled once
        this.vehicleVsVehicle(a, b);
      }
    }
  }

  /** How well the ground under a car grips: paved 1, grass and the rest 0.7. */
  private surfaceAt(v: Vehicle): number {
    // a bridge's deck is a road, whatever lies under it
    if (v.level > 0) return 1;
    const ground = this.g.world.groundAt(v.x, v.y);
    return ground === 'road' || ground === 'parking' || ground === 'commercial' || ground === 'industrial' || ground === 'plaza' || ground === 'ground' ? 1 : 0.7;
  }

  private keepInside(body: { x: number; y: number; vx: number; vy: number }): void {
    const b = this.g.world.bounds;
    const m = 4 * M;
    // a plane at the edge of the map turns back the way it came, rather than stall against it
    if (body instanceof Vehicle && airborne(body) && (body.x < b.minX + m || body.x > b.maxX - m || body.y < b.minY + m || body.y > b.maxY - m)) {
      const out = body.x < b.minX + m ? body.vx < 0 : body.x > b.maxX - m ? body.vx > 0 : body.y < b.minY + m ? body.vy < 0 : body.vy > 0;
      if (out) {
        body.angle += Math.PI;
        body.pangle += Math.PI;
        body.vx = -body.vx;
        body.vy = -body.vy;
      }
    }
    if (body.x < b.minX + m) {
      body.x = b.minX + m;
      body.vx = Math.max(0, body.vx);
    } else if (body.x > b.maxX - m) {
      body.x = b.maxX - m;
      body.vx = Math.min(0, body.vx);
    }
    if (body.y < b.minY + m) {
      body.y = b.minY + m;
      body.vy = Math.max(0, body.vy);
    } else if (body.y > b.maxY - m) {
      body.y = b.maxY - m;
      body.vy = Math.min(0, body.vy);
    }
  }

  /**
   * A hero on foot, or up in the air over the level they left (`heightOver`). Flying off the side
   * of a bridge they stay as high as they were: over the street now, not over the deck.
   */
  private heroVsWorld(p: Player): void {
    const above = heightOver(p),
      was = p.level;
    this.circleVsWorld(p, above);
    if (above === 0 || p.level >= was || this.g.world.decks.joined({ level: was, x: p.x, y: p.y }, p)) return;
    const more = (was - p.level) * DECKS.clear * M;
    p.z += more;
    p.pz += more;
  }

  /** `above`: how high over the ground the body is (m, under a parachute): what stands lower is passed over. */
  private circleVsWorld(e: { indoor: string; level: number; x: number; y: number; lx: number; ly: number; vx: number; vy: number; radius: number }, above = 0): void {
    // in a room its walls hold you, not the building's
    if (e.indoor) {
      this.g.rooms.collide(e);
      return;
    }
    const world = this.g.world;
    const decks = world.decks;
    // under a parachute nothing of a bridge is met: it comes down where it comes down; who flew up from a deck is over it still
    const near = decks.count && (above === 0 || e.level > 0) ? decks.near(e.x, e.y) : undefined;
    const rails = above === 0 ? near : undefined;
    if (near || e.level) decks.keep(e, near, DECKS.out * M);
    else {
      e.lx = e.x;
      e.ly = e.y;
    }
    above += e.level * DECKS.clear;
    const c = this.contact;
    for (let i = 0; i < 2; i++) {
      if (!(rails && decks.wall(rails, e.level, e.x, e.y, e.radius, DECKS.out * M, c)) && !world.circleVsBuildings(e.x, e.y, e.radius, c, above)) break;
      e.x += c.nx * c.depth;
      e.y += c.ny * c.depth;
      const vn = e.vx * c.nx + e.vy * c.ny;
      if (vn < 0) {
        e.vx -= vn * c.nx;
        e.vy -= vn * c.ny;
      }
    }
  }

  /** Apply an impulse `j` along (nx, ny) at offset (rx, ry) from the vehicle centre. */
  private impulse(v: Vehicle, j: number, nx: number, ny: number, rx: number, ry: number): void {
    v.vx += (j * nx) / v.mass;
    v.vy += (j * ny) / v.mass;
    v.spin += ((rx * ny - ry * nx) * j) / v.inertia;
  }

  private vehicleVsWorld(v: Vehicle, near: DeckCell | undefined): void {
    const g = this.g;
    const decks = g.world.decks;
    // what is mapped under a deck is passed over, as lower buildings are by a plane
    const above = heightOf(v) / M + v.level * DECKS.clear;
    const c = this.contact;
    const r = v.halfW;
    const d = v.halfL - v.halfW;
    for (let iter = 0; iter < 2; iter++) {
      const cos = Math.cos(v.angle),
        sin = Math.sin(v.angle);
      let any = false;
      for (let k = -1; k <= 1; k++) {
        const ox = cos * d * k,
          oy = sin * d * k;
        // a deck's parapet or abutment first, then the buildings
        if (near && decks.wall(near, v.level, v.x + ox, v.y + oy, r, DECKS.kerb * M, c)) c.building = null;
        else if (!g.world.circleVsBuildings(v.x + ox, v.y + oy, r, c, above)) continue;
        any = true;
        v.x += c.nx * c.depth;
        v.y += c.ny * c.depth;
        const rx = ox - c.nx * r,
          ry = oy - c.ny * r;
        const vpx = v.vx - v.omega * ry,
          vpy = v.vy + v.omega * rx;
        const vn = vpx * c.nx + vpy * c.ny;
        if (vn >= 0) continue;
        const rn = rx * c.ny - ry * c.nx;
        const invM = 1 / v.mass,
          invI = 1 / v.inertia;
        const j = (-(1 + 0.22) * vn) / (invM + rn * rn * invI);
        this.impulse(v, j, c.nx, c.ny, rx, ry);
        // scrape friction along the wall
        const tx = -c.ny,
          ty = c.nx;
        const vt = vpx * tx + vpy * ty;
        const rt = rx * ty - ry * tx;
        const jt = clamp(-vt / (invM + rt * rt * invI), -0.22 * j, 0.22 * j);
        this.impulse(v, jt, tx, ty, rx, ry);
        this.reportHit(v, c.building ?? DECK_WALL, -vn);
        this.impactFx(v, -vn, v.x + rx, v.y + ry, Math.atan2(c.ny, c.nx), Math.abs(vt) > 3 * M);
        if (this.mode === 'world') {
          const safe = spared(v, g.time);
          if (-vn > 4 * M && !safe) g.carDamage.damage(v, ((-vn / M - 4) * 1.6 * 1200) / Math.max(900, v.mass) + 1, null, 'crash');
          // the wall pushes the metal in where the car met it
          if (!safe || v.def.bike) g.carDamage.dent(v, v.x + rx, v.y + ry, c.nx, c.ny, -vn / M);
        }
      }
      if (!any) break;
    }
  }

  /** Multiple impulses against the same obstacle can belong to a single knock. */
  private readonly hits = new WeakMap<Vehicle, WeakMap<object, number>>();

  private reportHit(car: Vehicle, obstacle: object | null, speed: number, rammed = false): void {
    if (this.mode !== 'world' || !obstacle || speed < 2.5 * M) return;
    const driver = this.g.driverOf(car);
    if (!driver) return;
    let recent = this.hits.get(car);
    if (!recent) {
      recent = new WeakMap();
      this.hits.set(car, recent);
    }
    if (this.g.time < (recent.get(obstacle) ?? 0)) return;
    recent.set(obstacle, this.g.time + 0.18);
    driver.bus.emit('VEHICLE_HIT', { vehicle: car, speed: speed / M, other: obstacle instanceof Vehicle ? obstacle : null, rammed });
  }

  /** `other`: the car it hit, whose driver (a player too) feels it as well. */
  private impactFx(v: Vehicle, speed: number, x: number, y: number, angle: number, scraping: boolean, other: Vehicle | null = null): void {
    const g = this.g;
    if (this.mode === 'replay') return;
    const ms = speed / M;
    const fx = g.fx.on(v.level);
    if (scraping && ms < 2.5 && fx.rng.chance(0.3)) fx.spark(x, y, angle, 1, 5, 1.2);
    if (ms < 2.5 || v.impactCooldown > 0) return;
    v.impactCooldown = 0.18;
    const k = clamp(ms / 16, 0.15, 1);
    const soft = softKnock(v, other);
    if (!soft) fx.spark(x, y, angle, Math.round(4 + k * 12), 6 + k * 10, 1.1);
    if (ms > 7 && !soft) fx.debris(x, y, Math.round(k * 5), '#3a3a40', 6);
    if (ms > 9 && !soft) fx.glass(x, y, 5);
    g.audio.crash(k, x, y);
    if (this.mode === 'live') {
      this.onKnock?.(x, y);
      const mine = this.feel?.player.vehicle;
      if (mine && (v === mine || other === mine)) this.feel!.camera.addTrauma(k * 0.55 * shakeOf(mine));
      return;
    }
    // felt by everyone in either car, those riding along too
    for (const s of g.inCar(v)) s.camera.addTrauma(k * 0.55 * shakeOf(v));
    if (other) for (const s of g.inCar(other)) s.camera.addTrauma(k * 0.55 * shakeOf(other));
  }

  /**
   * Separating-axis test between two oriented boxes. Normal points from A to B.
   * With a positive margin the view can also measure near misses (negative depth).
   */
  obbOverlap(a: Box, b: Box, out: Manifold, margin = 0): boolean {
    const ca = Math.cos(a.angle),
      sa = Math.sin(a.angle),
      cb = Math.cos(b.angle),
      sb = Math.sin(b.angle);
    const dx = b.x - a.x,
      dy = b.y - a.y;
    out.depth = Infinity;
    const axes = [ca, sa, -sa, ca, cb, sb, -sb, cb];
    for (let i = 0; i < 8; i += 2) {
      const ax = axes[i]!,
        ay = axes[i + 1]!;
      const ra = a.halfL * Math.abs(ca * ax + sa * ay) + a.halfW * Math.abs(-sa * ax + ca * ay);
      const rb = b.halfL * Math.abs(cb * ax + sb * ay) + b.halfW * Math.abs(-sb * ax + cb * ay);
      const d = dx * ax + dy * ay;
      const overlap = ra + rb - Math.abs(d);
      if (overlap <= -margin) return false;
      if (overlap < out.depth) {
        out.depth = overlap;
        const s = d < 0 ? -1 : 1;
        out.nx = ax * s;
        out.ny = ay * s;
      }
    }
    return true;
  }

  private static inside(v: Vehicle, p: Vec2): boolean {
    const dx = p.x - v.x,
      dy = p.y - v.y;
    const c = Math.cos(v.angle),
      s = Math.sin(v.angle);
    return Math.abs(dx * c + dy * s) <= v.halfL + 0.5 && Math.abs(-dx * s + dy * c) <= v.halfW + 0.5;
  }

  private vehicleVsVehicle(a: Vehicle, b: Vehicle): void {
    if (!sameLevel(a, b, this.g.world.decks)) return;
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const rr = a.radius + b.radius;
    if (dx * dx + dy * dy > rr * rr) return;
    const m = this.manifold;
    if (!this.obbOverlap(a, b, m)) return;
    const g = this.g;

    // contact point: average of the corners poking into the other box
    let cx = 0,
      cy = 0,
      n = 0;
    for (const p of a.corners(this.cA)) {
      if (PhysicsSystem.inside(b, p)) {
        cx += p.x;
        cy += p.y;
        n++;
      }
    }
    for (const p of b.corners(this.cB)) {
      if (PhysicsSystem.inside(a, p)) {
        cx += p.x;
        cy += p.y;
        n++;
      }
    }
    if (n > 0) {
      cx /= n;
      cy /= n;
    } else {
      cx = (a.x + b.x) / 2;
      cy = (a.y + b.y) / 2;
    }

    // wrecks and burning shells act as much heavier bodies
    const ma = a.mass * (a.wreck ? 3 : 1),
      mb = b.mass * (b.wreck ? 3 : 1);
    const total = ma + mb;
    const ax = a.x,
      ay = a.y,
      bx = b.x,
      by = b.y,
      avx = a.vx,
      avy = a.vy,
      bvx = b.vx,
      bvy = b.vy;
    // in the knock itself a bumper car counts as far heavier than what it meets (systems/Bumpers.ts)
    const ka = bumpWeight(a, ma, b, mb),
      kb = bumpWeight(b, mb, a, ma);
    const ia = ka === ma ? a.inertia : (a.inertia * ka) / a.mass,
      ib = kb === mb ? b.inertia : (b.inertia * kb) / b.mass;
    a.x -= m.nx * m.depth * (kb / (ka + kb));
    a.y -= m.ny * m.depth * (kb / (ka + kb));
    b.x += m.nx * m.depth * (ka / (ka + kb));
    b.y += m.ny * m.depth * (ka / (ka + kb));

    const rax = cx - a.x,
      ray = cy - a.y,
      rbx = cx - b.x,
      rby = cy - b.y;
    const vax = a.vx - a.omega * ray,
      vay = a.vy + a.omega * rax;
    const vbx = b.vx - b.omega * rby,
      vby = b.vy + b.omega * rbx;
    const rvx = vbx - vax,
      rvy = vby - vay;
    const vn = rvx * m.nx + rvy * m.ny;
    if (vn >= 0) return;
    // which drove into the other: the one moving into the knock the faster (the normal points from a to b)
    const intoA = vax * m.nx + vay * m.ny,
      intoB = -(vbx * m.nx + vby * m.ny);
    const ran = rax * m.ny - ray * m.nx,
      rbn = rbx * m.ny - rby * m.nx;
    const denom = 1 / ka + 1 / kb + (ran * ran) / ia + (rbn * rbn) / ib;
    const j = (partingSpeed(a, b, -vn, 0.25) - vn) / denom;
    this.impulse(a, -j * (a.mass / ka), m.nx, m.ny, rax, ray);
    this.impulse(b, j * (b.mass / kb), m.nx, m.ny, rbx, rby);
    const tx = -m.ny,
      ty = m.nx;
    const vt = rvx * tx + rvy * ty;
    const rat = rax * ty - ray * tx,
      rbt = rbx * ty - rby * tx;
    const jt = clamp(-vt / (1 / ka + 1 / kb + (rat * rat) / ia + (rbt * rbt) / ib), -0.3 * j, 0.3 * j);
    this.impulse(a, -jt * (a.mass / ka), tx, ty, rax, ray);
    this.impulse(b, jt * (b.mass / kb), tx, ty, rbx, rby);

    const impact = -vn;
    throwAstray(a, b, bvx, bvy, bx, by, impact);
    throwAstray(b, a, avx, avy, ax, ay, impact);
    const angle = Math.atan2(m.ny, m.nx);
    this.reportHit(a, b, impact, intoA > intoB);
    this.reportHit(b, a, impact, intoB > intoA);
    this.impactFx(a.driver === 'player' ? a : b, impact, cx, cy, angle, false, a.driver === 'player' ? b : a);
    // who drove each, before a knock throws a rider off a motorbike
    const sa = this.mode === 'world' ? g.driverOf(a) : null,
      sb = this.mode === 'world' ? g.driverOf(b) : null;
    if (this.mode === 'world') {
      const soft = spares(a, b, g.time);
      // each car's metal is pushed in toward its own middle, the lighter car's more (a motorbike goes down)
      if (!soft || a.def.bike) g.carDamage.dent(a, cx, cy, -m.nx, -m.ny, ((impact / M) * 2 * mb) / total);
      if (!soft || b.def.bike) g.carDamage.dent(b, cx, cy, m.nx, m.ny, ((impact / M) * 2 * ma) / total);
    }
    if (impact > 3.5 * M && this.mode === 'world') {
      const base = (impact / M - 3.5) * 1.3 + 1;
      if (!spared(a, g.time)) g.carDamage.damage(a, (base * mb) / total * 2, sb, 'crash');
      if (!spared(b, g.time)) g.carDamage.damage(b, (base * ma) / total * 2, sa, 'crash');
      const driver = sa ?? sb;
      if (driver) {
        const other = sa ? b : a;
        if (other.brain?.faction === 'police') driver.reportCrime('ram_police', cx, cy);
        else if (other.brain && impact > 7 * M) g.traffic.onRammed(other);
      }
    }
  }

  private separatePeople(): void {
    const g = this.g;
    for (const n of g.npcs) {
      if (!n.active) continue;
      this.nearN.length = 0;
      g.npcGrid.queryRadius(n.x, n.y, n.radius * 2.2, this.nearN);
      for (const o of this.nearN) {
        if (o.id <= n.id || !o.active || o.indoor !== n.indoor || o.level !== n.level) continue;
        const dx = o.x - n.x,
          dy = o.y - n.y;
        const d = Math.hypot(dx, dy),
          min = n.radius + o.radius;
        if (d >= min || d < 0.001) continue;
        const push = (min - d) / 2 / d;
        n.x -= dx * push;
        n.y -= dy * push;
        o.x += dx * push;
        o.y += dy * push;
      }
      for (const s of g.slots) {
        const p = s.player;
        if (p.vehicle || p.dead || n.indoor !== p.indoor || n.level !== p.level) continue;
        const dx = n.x - p.x,
          dy = n.y - p.y;
        const d = Math.hypot(dx, dy),
          min = n.radius + p.radius;
        if (d < min && d > 0.001) {
          // a player shoulders people aside
          const push = (min - d) / d;
          n.x += dx * push * 0.8;
          n.y += dy * push * 0.8;
          p.x -= dx * push * 0.2;
          p.y -= dy * push * 0.2;
        }
      }
    }
    // players on foot bump into each other, half each
    const slots = g.slots;
    for (let i = 0; i < slots.length; i++) {
      const p = slots[i]!.player;
      if (p.vehicle || p.dead) continue;
      for (let j = i + 1; j < slots.length; j++) {
        const o = slots[j]!.player;
        if (o.vehicle || o.dead || o.indoor !== p.indoor || o.level !== p.level) continue;
        const dx = o.x - p.x,
          dy = o.y - p.y;
        const d = Math.hypot(dx, dy),
          min = p.radius + o.radius;
        if (d >= min || d < 0.001) continue;
        const push = (min - d) / 2 / d;
        p.x -= dx * push;
        p.y -= dy * push;
        o.x += dx * push;
        o.y += dy * push;
      }
    }
  }

  /**
   * People and cars never hurt each other. The car you drive passes through people like
   * through ghosts, and so does any car on the move; a standing or creeping car is solid,
   * so nobody stands inside a parked one.
   */
  private vehiclesVsPeople(): void {
    const g = this.g;
    for (const v of g.vehicles) {
      if (!v.alive || Math.hypot(v.vx, v.vy) > SOLID_BELOW) continue;
      if (v.driver !== 'player') {
        this.nearN.length = 0;
        g.npcGrid.queryRadius(v.x, v.y, v.radius + M, this.nearN);
        for (const n of this.nearN) if (n.active && !n.indoor && (n.level === v.level || this.g.world.decks.joined(n, v))) this.pushOut(v, n);
      }
      for (const s of g.slots) {
        const p = s.player;
        if (!p.vehicle && !p.dead && !p.indoor && (p.level === v.level || this.g.world.decks.joined(p, v)) && !aloft(p)) this.pushOut(v, p);
      }
    }
  }

  /** Move a person out of a car's body, no harm done. */
  private pushOut(v: Vehicle, e: Npc | Player): void {
    const cos = Math.cos(v.angle),
      sin = Math.sin(v.angle);
    const dx = e.x - v.x,
      dy = e.y - v.y;
    const lx = dx * cos + dy * sin,
      ly = -dx * sin + dy * cos;
    const qx = clamp(lx, -v.halfL, v.halfL),
      qy = clamp(ly, -v.halfW, v.halfW);
    let ex = lx - qx,
      ey = ly - qy;
    const d = Math.hypot(ex, ey);
    let pen: number;
    if (d < 0.001) {
      // centre is inside the body: leave through the nearest side
      const px = v.halfL - Math.abs(lx),
        py = v.halfW - Math.abs(ly);
      if (px < py) {
        ex = lx < 0 ? -1 : 1;
        ey = 0;
        pen = px + e.radius;
      } else {
        ex = 0;
        ey = ly < 0 ? -1 : 1;
        pen = py + e.radius;
      }
    } else {
      if (d >= e.radius) return;
      pen = e.radius - d;
      ex /= d;
      ey /= d;
    }
    e.x += (ex * cos - ey * sin) * pen;
    e.y += (ex * sin + ey * cos) * pen;
  }
}

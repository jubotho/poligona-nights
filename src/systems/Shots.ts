import { ownedBy } from '../entities/ownership';
import type { Game } from '../Game';
import { M, dist } from '../core/math';
import { FROST, getThrower } from '../data/frost';
import type { ThrowerDef } from '../data/frost';
import { TEXT } from '../data/text';
import { chill } from '../entities/frost';
import type { Chill } from '../entities/frost';
import type { Npc } from '../entities/Npc';
import type { Vehicle } from '../entities/Vehicle';
import type { Slot } from '../game/Slot';

/** A ball of snow or a bolt of frost in flight (world px, px/s; `z` above the ground). */
export interface Shot {
  id: number;
  def: ThrowerDef;
  /** The player who fired it (`Slot.id`), or 0. */
  by: number;
  /** The person who fired it (an officer's id), or 0. */
  byNpc: number;
  /** The level it was fired on (a bridge's deck: `Entity.level`): it flies there and meets only what is there. */
  level: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Where it was at the start of the step (the view interpolates). */
  px: number;
  py: number;
  pz: number;
  /** Where it was fired from (who it hits runs from there). */
  ox: number;
  oy: number;
  /** World px it may still fly. */
  left: number;
  /** `g.time` it was fired at. */
  born: number;
}

/** Where a shot burst, and whether it froze someone there (a bigger burst). */
export interface ShotEnd {
  id: number;
  x: number;
  y: number;
  z: number;
  froze: boolean;
  /** `g.time` it burst at (kept a moment, to be told). */
  at: number;
}

/** Where a shot would end (`Shots.trace`), and what it would meet there. */
export interface Landing {
  x: number;
  y: number;
  z: number;
  /** A person or a player it would hit; false: the ground, a wall, a car, or as far as it flies. */
  body: boolean;
}

/** What a stretch of a flight (or of a line of sight) meets first, and where along it (0..1). */
interface Meeting {
  what: Npc | Slot | Vehicle;
  t: number;
}

/** Whose shot it is: a player's (`by`) or an officer's (`byNpc`). */
type Whose = Pick<Shot, 'by' | 'byNpc' | 'level'>;

/** A step of `trace` (s: the world's own, or it would land elsewhere), and the longest flight it follows. */
const TRACE_STEP = 1 / 60;
const TRACE_MOST = 4;
/** Shots in the air at once, at most (more and the oldest bursts). */
const MAX_SHOTS = 240;
/** Seconds a burst is kept to be told (longer than between two snapshots). */
const END_KEPT = 1;
const tmpN: Npc[] = [];
const tmpV: Vehicle[] = [];

/**
 * Every snowball and bolt of frost in the air (`docs/tasks/frost.md`). The world that is
 * stepped (the game server, a game alone) fires them (`fire`, from a player's `Arsenal`
 * or an officer), flies them and decides what they hit: a person or a player is chilled
 * and maybe frozen (`entities/frost.ts`), never hurt; a wall, a car or the ground only
 * stops them. A browser of the shared world is told a shot once, when it is fired, and
 * flies it itself for the view (`live` off), until it is told where it burst.
 */
export class Shots {
  list: Shot[] = [];
  /** Bursts of the last moment (the snapshots tell them). */
  ended: ShotEnd[] = [];
  /** A browser: ids of shots that burst here on their own (a wall, the ground), not to burst twice when told. */
  private burstHere = new Map<number, number>();

  constructor(private readonly g: Game) {}

  /**
   * Fire `def` from (x, y) at the point (tx, ty), `tz` above the ground: a throw is lobbed
   * to come down there (as far as it reaches), a blast flies straight at it. Without `tz`
   * a ball is thrown at a chest, a bomb at the ground, and a blast flies level. `level`:
   * the level the one who fires is on.
   */
  fire(def: ThrowerDef, x: number, y: number, tx: number, ty: number, by: number, byNpc: number, level: number, tz?: number): void {
    const g = this.g;
    for (let i = 0; i < def.pellets; i++) {
      const off = def.pellets > 1 ? (i / (def.pellets - 1) - 0.5) * def.spread + g.rng.range(-0.03, 0.03) : 0;
      if (this.list.length >= MAX_SHOTS) this.burst(this.list[0]!, false);
      this.list.push(launch(g.newId(), def, x, y, tx, ty, by, byNpc, level, tz, off, g.time));
    }
    g.audio.whoosh(x, y, def.kind === 'throw' ? 0 : 1);
  }

  /**
   * Where a shot fired just so would end, as things stand now (into `out`): flown by the
   * very steps a real one flies by, and nothing in the world changes. The crosshair asks it.
   */
  trace(def: ThrowerDef, x: number, y: number, tx: number, ty: number, tz: number, by: number, level: number, out: Landing): Landing {
    const s = launch(0, def, x, y, tx, ty, by, 0, level, tz, 0, 0);
    out.body = false;
    for (let t = 0; t < TRACE_MOST; t += TRACE_STEP) {
      const ax = s.x,
        ay = s.y,
        az = s.z;
      const stop = this.advance(s, TRACE_STEP);
      const m = this.meets(s, ax, ay, az, s.x, s.y, s.z);
      if (m) {
        s.x = ax + (s.x - ax) * m.t;
        s.y = ay + (s.y - ay) * m.t;
        s.z = lerpZ(az, s.z, m.t);
        out.body = !isCar(m.what);
      }
      if (m || stop) break;
    }
    out.x = s.x;
    out.y = s.y;
    out.z = s.z;
    return out;
  }

  /** A shot told by the server (a browser): flown here from where it was fired. `by`: the player, or minus the officer's id. */
  told(def: string, id: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, born: number, by: number, level: number): void {
    if (this.list.some((s) => s.id === id)) return;
    const shot: Shot = { id, def: getThrower(def), by: Math.max(0, by), byNpc: Math.max(0, -by), level, x, y, z, vx, vy, vz, px: x, py: y, pz: z, ox: x, oy: y, left: getThrower(def).range * M * 1.3, born };
    // it flew a while already when this browser heard of it
    const late = Math.min(1, Math.max(0, this.g.time - born));
    for (let t = 0; t < late; t += 1 / 60) if (this.fly(shot, 1 / 60, false)) return;
    shot.px = shot.x;
    shot.py = shot.y;
    shot.pz = shot.z;
    this.list.push(shot);
  }

  /** The server says where a shot burst (a browser): burst it there, if it did not burst here already. */
  toldEnd(id: number, x: number, y: number, z: number, froze: boolean): void {
    const here = this.burstHere.get(id);
    if (here !== undefined) {
      this.burstHere.delete(id);
      if (froze) this.g.fx.on(here).snow(x, y, true);
      return;
    }
    const i = this.list.findIndex((s) => s.id === id);
    // one never seen here burst out of sight: on the ground will do
    const level = this.list[i]?.level ?? 0;
    if (i >= 0) this.list.splice(i, 1);
    this.puff(x, y, z, level, froze, false);
  }

  update(dt: number, live = true): void {
    const g = this.g;
    if (this.ended.length && g.time - this.ended[0]!.at > END_KEPT) this.ended = this.ended.filter((e) => g.time - e.at <= END_KEPT);
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i]!;
      s.px = s.x;
      s.py = s.y;
      s.pz = s.z;
      if (this.fly(s, dt, live)) this.list.splice(i, 1);
    }
    if (this.burstHere.size > 200) this.burstHere.clear();
  }

  /** One step of a shot's flight through the walls and over the ground; true when one of them, or its range, stops it there. */
  private advance(s: Shot, dt: number): boolean {
    const g = this.g;
    const ax = s.x,
      ay = s.y,
      az = s.z;
    let bx = ax + s.vx * dt,
      by = ay + s.vy * dt;
    let bz = az + s.vz * dt;
    if (s.def.kind === 'throw') s.vz -= FROST.gravity * M * dt;
    s.left -= Math.hypot(bx - ax, by - ay);
    // a wall in the way (a shot over a building's roof flies on)
    const wall = g.world.raycast(ax, ay, bx, by);
    let stop = false;
    if (wall && lerpZ(az, bz, wall.t) < (wall.building.height || 12) * M) {
      bx = wall.x - (bx - ax) * 0.02;
      by = wall.y - (by - ay) * 0.02;
      bz = lerpZ(az, bz, wall.t);
      stop = true;
    }
    s.x = bx;
    s.y = by;
    s.z = bz;
    if (!stop && bz > 0 && s.left > 0) return false;
    s.z = Math.max(0, bz);
    return true;
  }

  /** One step of a shot's flight; true when it burst. */
  private fly(s: Shot, dt: number, live: boolean): boolean {
    const ax = s.x,
      ay = s.y,
      az = s.z;
    const stop = this.advance(s, dt);
    if (live) {
      const hit = this.hit(s, ax, ay, az, s.x, s.y, s.z);
      if (hit) {
        s.x = hit.x;
        s.y = hit.y;
        s.z = hit.z;
        this.burst(s, hit.froze);
        return true;
      }
    }
    if (!stop) return false;
    if (live) this.burst(s, false);
    else {
      this.burstHere.set(s.id, s.level);
      this.puff(s.x, s.y, s.z, s.level, false, false);
    }
    return true;
  }

  /** It burst (the world that is stepped): a puff of snow, a sound, and the browsers are told; a bomb chills all round it. */
  private burst(s: Shot, froze: boolean): void {
    const i = this.list.indexOf(s);
    if (i >= 0) this.list.splice(i, 1);
    if (s.def.zone > 0 && this.zone(s)) froze = true;
    // a patch of ice on the ground under where it burst (on a person or a car too), not up on a wall
    if ((s.def.ice ?? 0) > 0 && s.z < 2.5 * M && !this.g.world.isInsideBuilding(s.x, s.y)) this.g.ice.add(s.x, s.y, (s.def.ice ?? 0) * M);
    this.ended.push({ id: s.id, x: s.x, y: s.y, z: s.z, froze, at: this.g.time });
    this.puff(s.x, s.y, s.z, s.level, froze, true);
  }

  /** The snow of a burst; its sound only where the world is stepped (a browser hears it from the server's cues). */
  private puff(x: number, y: number, _z: number, level: number, froze: boolean, heard: boolean): void {
    this.g.fx.on(level).snow(x, y, froze);
    if (heard) this.g.audio.splat(x, y, froze ? 1 : 0);
  }

  /**
   * What the shot meets between a and b, nearest first: a person, a player, a car. A person
   * or a player is chilled (the shooter never hits themself).
   */
  private hit(s: Shot, ax: number, ay: number, az: number, bx: number, by: number, bz: number): { x: number; y: number; z: number; froze: boolean } | null {
    const m = this.meets(s, ax, ay, az, bx, by, bz);
    if (!m) return null;
    const what = m.what;
    const x = ax + (bx - ax) * m.t,
      y = ay + (by - ay) * m.t,
      z = lerpZ(az, bz, m.t);
    let froze = false;
    if (!('kind' in what)) froze = this.onPlayer(s, what) === 'froze';
    else if (what.kind === 'npc') froze = this.onPerson(s, what) === 'froze';
    else froze = this.onCar(s, what);
    return { x, y, z, froze };
  }

  /** The person, player or car that a shot of `s`'s would meet first between a and b (heights above the ground); walls are not asked. */
  meets(s: Whose, ax: number, ay: number, az: number, bx: number, by: number, bz: number): Meeting | null {
    const g = this.g;
    const reach = FROST.reach * M;
    const tall = FROST.tall * M;
    const mx = (ax + bx) / 2,
      my = (ay + by) / 2;
    const len = Math.hypot(bx - ax, by - ay);
    let best = Infinity;
    let what: Npc | Slot | Vehicle | null = null;
    tmpN.length = 0;
    g.npcGrid.queryRadius(mx, my, len / 2 + 2 * M, tmpN);
    for (const n of tmpN) {
      if (!this.mayHit(s, n)) continue;
      const t = along(ax, ay, bx, by, n.x, n.y, n.radius + reach);
      if (t < 0 || t >= best) continue;
      const z = lerpZ(az, bz, t);
      if (z < -0.2 * M || z > tall) continue;
      best = t;
      what = n;
    }
    for (const o of g.slots) {
      const p = o.player;
      if (!this.mayHit(s, o)) continue;
      if (Math.abs(p.x - mx) > len + 3 * M || Math.abs(p.y - my) > len + 3 * M) continue;
      const t = along(ax, ay, bx, by, p.x, p.y, p.radius + reach);
      if (t < 0 || t >= best) continue;
      const z = lerpZ(az, bz, t) - p.z;
      if (z < -0.2 * M || z > tall) continue;
      best = t;
      what = o;
    }
    tmpV.length = 0;
    g.vehicleGrid.queryRadius(mx, my, len / 2 + 2 * M, tmpV);
    for (const v of tmpV) {
      if (!v.alive || v.flight?.z || v.level !== s.level) continue;
      const t = intoBox(ax, ay, bx, by, v);
      if (t < 0 || t >= best) continue;
      if (lerpZ(az, bz, t) > 2.2 * M * (v.def.length > 7 ? 1.6 : 1)) continue;
      best = t;
      what = v;
    }
    return what && { what, t: best };
  }

  /** A bomb's burst: everyone within its zone, not behind a wall, is chilled. True when it froze someone. */
  private zone(s: Shot): boolean {
    const g = this.g;
    const r = s.def.zone * M;
    let froze = false;
    tmpN.length = 0;
    g.npcGrid.queryRadius(s.x, s.y, r, tmpN);
    for (const n of tmpN) {
      if (!n.active || n.indoor !== '' || n.level !== s.level || n.fling || dist(n.x, n.y, s.x, s.y) > r || !g.world.lineOfSight(s.x, s.y, n.x, n.y)) continue;
      if (this.onPerson(s, n) === 'froze') froze = true;
    }
    for (const o of g.slots) {
      const p = o.player;
      if (o.id === s.by || p.vehicle || p.dead || p.indoor !== '' || p.level !== s.level || o.state === 'menu' || o.halted || dist(p.x, p.y, s.x, s.y) > r) continue;
      if (this.onPlayer(s, o) === 'froze') froze = true;
    }
    const fx = g.fx.on(s.level);
    for (let k = 0; k < 3; k++) fx.snow(s.x + fx.rng.range(-r, r) * 0.5, s.y + fx.rng.range(-r, r) * 0.5, true);
    fx.ring(s.x, s.y, r, '220,244,255', 0.5);
    return froze;
  }

  /** A car hit: an Айсберг freezes the engine of one no player drives (a police car's: a star). */
  private onCar(s: Shot, v: Vehicle): boolean {
    const g = this.g;
    const secs = s.def.engine ?? 0;
    if (secs <= 0 || v.driver === 'player' || v.wreck) return false;
    v.engineFrozen = Math.max(v.engineFrozen, secs);
    g.fx.popup(TEXT.frost.engine, v.x, v.y - 30, '#9fdcff', 13);
    g.audio.freeze(v.x, v.y);
    const shooter = g.slot(s.by);
    if (shooter) {
      shooter.tally.add('frost.engines');
      if (v.brain?.faction === 'police') shooter.reportCrime('chill_officer', v.x, v.y);
    }
    return true;
  }

  /** A person on the street, hit. */
  private onPerson(s: Shot, n: Npc): Chill {
    const g = this.g;
    const r = chill(n.frost, s.def.cold, s.def.freeze);
    if (r === 'none') return r;
    n.chilledFromX = s.ox;
    n.chilledFromY = s.oy;
    const police = n.type.faction === 'police';
    if (r === 'froze') {
      g.fx.popup(g.rng.pick(TEXT.frost.froze), n.x, n.y - 22, '#9fdcff', 13);
      g.audio.freeze(n.x, n.y);
    } else {
      if (g.rng.chance(0.55)) g.fx.popup(g.rng.pick(TEXT.frost.hit), n.x, n.y - 22, '#e8f6ff', 12);
      if (!police) n.startFlee(s.ox, s.oy, g.rng.range(2, 4));
    }
    const shooter = g.slot(s.by);
    if (shooter) {
      shooter.tally.add('frost.hit');
      if (r === 'froze') shooter.tally.add(police ? 'frost.cops' : 'frost.froze');
      if (police) shooter.reportCrime('chill_officer', n.x, n.y);
      else if (r === 'froze') shooter.reportCrime('freeze_civilian', n.x, n.y);
    }
    return r;
  }

  /** Whether a shot of `s`'s can hit this person or player at all, else it flies on past them (the help aiming asks the same). */
  mayHit(s: Whose, o: Npc | Slot): boolean {
    // an officer's frost is for the one they chase: it passes everyone else on the street
    if (!('player' in o)) return o.active && o.indoor === '' && o.level === s.level && !s.byNpc && !o.fling;
    const p = o.player;
    return o.id !== s.by && !p.vehicle && !p.dead && p.indoor === '' && p.level === s.level && o.state !== 'menu' && !o.halted && this.mayChill(s, o);
  }

  /** Whether this shot may chill this player (else it flies on past them): an officer's, the one they chase; another player's, when both play with ice and are not teammates in freeze tag. */
  private mayChill(s: Whose, o: Slot): boolean {
    const g = this.g;
    const shooter = g.slot(s.by);
    if (shooter) return shooter.icePlay && o.icePlay && !(shooter.tagTeam && shooter.tagTeam === o.tagTeam);
    const officer = s.byNpc && g.npcs.find((n) => n.id === s.byNpc);
    return !!officer && ownedBy(officer, o);
  }

  /** A player, hit. */
  private onPlayer(s: Shot, o: Slot): Chill {
    const g = this.g;
    if (!this.mayChill(s, o)) return 'none';
    const shooter = g.slot(s.by);
    const p = o.player;
    const r = chill(p.frost, s.def.cold, s.def.freeze, o.coldTaken);
    if (r === 'none') return r;
    // in freeze tag, frozen by the other team: held until a teammate comes
    if (r === 'froze' && shooter?.tagTeam && o.tagTeam && shooter.tagTeam !== o.tagTeam) g.freezeTag.hold(o.id);
    o.camera.addTrauma(r === 'froze' ? 0.45 : 0.18);
    if (r === 'froze') {
      g.audio.freeze(p.x, p.y);
      o.tally.add('frost.frozen');
    }
    if (shooter) {
      shooter.tally.add('frost.hit');
      if (r === 'froze') shooter.tally.add('frost.players');
    }
    return r;
  }
}

/** A shot of `def` as it leaves the hand at (x, y) for (tx, ty, tz), turned `off` radians aside (a pellet's spread). */
function launch(id: number, def: ThrowerDef, x: number, y: number, tx: number, ty: number, by: number, byNpc: number, level: number, tz: number | undefined, off: number, born: number): Shot {
  const speed = def.speed * M,
    hand = FROST.hand * M;
  const d = Math.min(Math.max(dist(x, y, tx, ty), 2 * M), def.range * M);
  const thrown = def.kind === 'throw';
  const dz = (tz ?? (!thrown ? hand : def.zone > 0 ? 0 : FROST.chest * M)) - hand;
  const a = Math.atan2(ty - y, tx - x) + off,
    up = thrown ? lob(d, dz, speed) : Math.atan2(dz, d);
  return {
    id, def, by, byNpc, level, x, y, z: hand, vx: Math.cos(a) * Math.cos(up) * speed, vy: Math.sin(a) * Math.cos(up) * speed, vz: Math.sin(up) * speed,
    px: x, py: y, pz: hand, ox: x, oy: y, left: def.range * M * 1.3, born,
  };
}

/** What a shot met is a car (a player's slot has no `kind`). */
export const isCar = (what: Npc | Slot | Vehicle): what is Vehicle => 'kind' in what && what.kind === 'vehicle';

const lerpZ = (a: number, b: number, t: number): number => a + (b - a) * t;

/** The low angle up (radians) at which a throw at `speed` comes down `dz` higher, `d` away (as high as it goes: 45°). */
function lob(d: number, dz: number, speed: number): number {
  const a = (FROST.gravity * M * d * d) / (2 * speed * speed);
  const disc = d * d - 4 * a * (a + dz);
  if (disc < 0) return Math.PI / 4;
  return Math.atan((d - Math.sqrt(disc)) / (2 * a));
}

/** Where along a→b (0..1) the segment first comes within `r` of the point; -1 if never. */
function along(ax: number, ay: number, bx: number, by: number, px: number, py: number, r: number): number {
  const dx = bx - ax,
    dy = by - ay;
  const fx = ax - px,
    fy = ay - py;
  const a = dx * dx + dy * dy;
  const c = fx * fx + fy * fy - r * r;
  if (c <= 0) return 0;
  if (a === 0) return -1;
  const b = 2 * (fx * dx + fy * dy);
  const disc = b * b - 4 * a * c;
  if (disc < 0) return -1;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t >= 0 && t <= 1 ? t : -1;
}

/** Where along a→b (0..1) the segment enters a car's box; -1 if it does not. */
function intoBox(ax: number, ay: number, bx: number, by: number, v: Vehicle): number {
  const c = Math.cos(-v.angle),
    s = Math.sin(-v.angle);
  const lax = (ax - v.x) * c - (ay - v.y) * s,
    lay = (ax - v.x) * s + (ay - v.y) * c;
  const lbx = (bx - v.x) * c - (by - v.y) * s,
    lby = (bx - v.x) * s + (by - v.y) * c;
  let t0 = 0,
    t1 = 1;
  const dx = lbx - lax,
    dy = lby - lay;
  for (const [p, d, h] of [
    [lax, dx, v.halfL],
    [lay, dy, v.halfW],
  ] as const) {
    if (Math.abs(d) < 1e-9) {
      if (p < -h || p > h) return -1;
      continue;
    }
    let ta = (-h - p) / d,
      tb = (h - p) / d;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta);
    t1 = Math.min(t1, tb);
    if (t0 > t1) return -1;
  }
  return t0;
}

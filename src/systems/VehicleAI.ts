import type { Game } from '../Game';
import { M, angleDiff, clamp, clamp01, dist, hash32, lerp } from '../core/math';
import { hornOf } from '../data/sounds';
import { WORLD_CONFIG } from '../data/world';
import type { Npc } from '../entities/Npc';
import { turnSpeed } from '../entities/Vehicle';
import type { Vehicle } from '../entities/Vehicle';
import { laneOffset } from '../world/NavGraph';
import type { NavEdge, NavNode } from '../world/NavGraph';
import { learn } from './Learners';
import { atStops, kerbOver } from './Rounds';

/** A pursuit's way to where its player was last seen is found at once, so with a short breath. */
const CHASE = WORLD_CONFIG.routes.chase;

const tmpV: Vehicle[] = [];
const tmpN: Npc[] = [];

/** Pure-pursuit steering toward a world point. Returns the heading error (rad). */
export function steerTo(v: Vehicle, tx: number, ty: number): number {
  const err = angleDiff(v.angle, Math.atan2(ty - v.y, tx - v.x));
  v.input.steer = clamp(err * 2.6, -1, 1);
  return err;
}

/** Throttle / brake to hold a forward speed (px/s). */
export function holdSpeed(v: Vehicle, target: number): void {
  const inp = v.input;
  const diff = target - v.speed;
  inp.handbrake = false;
  if (target <= 0.2 * M) {
    inp.throttle = 0;
    inp.brake = v.speed > 0.2 * M ? 1 : 0.4;
  } else if (diff > 0) {
    inp.throttle = clamp(diff / (2.5 * M), 0.15, 1);
    inp.brake = 0;
  } else {
    inp.throttle = 0;
    inp.brake = diff < -1.2 * M ? clamp(-diff / (5 * M), 0.2, 1) : 0;
  }
}

interface Scan {
  /** 0 nothing, 1 vehicle, 2 person. */
  blocker: number;
  /** Sideways offset of the blocker (+ = to our right). */
  side: number;
  isPlayer: boolean;
  id: number;
  /** |cos| of the heading difference: 1 = same axis (a queue), 0 = crossing. */
  aligned: number;
  /** Nobody is driving it: it will never move on its own. */
  inert: boolean;
  /** On a hitch behind another (a trailer, a car on a tow truck): it goes where that one goes. */
  towed: boolean;
  /** One on its rounds, standing at a stop, or a learner: worth going round. */
  goRound: boolean;
  /** Where the blocker is (world px), how far ahead its middle (px), and its half size across and along our way (px). */
  x: number;
  y: number;
  ahead: number;
  halfW: number;
  halfL: number;
}

/**
 * Looks down the lane for cars and people. Returns the fastest speed that still
 * keeps a safe gap; `blocker` is 1 for a vehicle, 2 for a person. `beside`: how near
 * its side a car may be and still be in its way (px).
 */
function scanAhead(v: Vehicle, g: Game, look: number, out: Scan, beside = 0.3 * M): number {
  const fx = Math.cos(v.angle),
    fy = Math.sin(v.angle);
  let allowed = Infinity;
  out.blocker = 0;
  out.side = 0;
  out.isPlayer = false;
  out.id = -1;
  out.aligned = 1;
  out.inert = false;
  out.towed = false;
  out.goRound = false;
  tmpV.length = 0;
  g.vehicleGrid.queryRadius(v.x + fx * look * 0.5, v.y + fy * look * 0.5, look * 0.5 + 5 * M, tmpV);
  const safe = 2.4 * M + Math.max(0, v.speed) * 0.45;
  for (const o of tmpV) {
    // one over or under it on a bridge is not in its way
    if (o === v || !o.alive || (o.level !== v.level && !g.world.decks.joined(o, v))) continue;
    const dx = o.x - v.x,
      dy = o.y - v.y;
    const ahead = dx * fx + dy * fy;
    if (ahead <= 0) continue;
    const side = -dx * fy + dy * fx;
    // how much room it takes across our way and along it, standing at its angle to us
    const cos = Math.abs(Math.cos(o.angle) * fx + Math.sin(o.angle) * fy),
      sin = Math.abs(Math.sin(o.angle) * fx - Math.cos(o.angle) * fy);
    const oHalfW = o.halfL * sin + o.halfW * cos,
      oHalfL = o.halfL * cos + o.halfW * sin;
    if (Math.abs(side) > v.halfW + oHalfW + beside) continue;
    const gap = ahead - v.halfL - oHalfL;
    if (gap > look) continue;
    const along = o.vx * fx + o.vy * fy;
    // oncoming traffic that is merely passing in the other lane is not an obstacle
    if (along < -1.5 * M && Math.abs(side) > v.halfW * 0.9) continue;
    const a = Math.max(0, along) + (gap - safe) * 1.3;
    if (a < allowed) {
      allowed = a;
      out.blocker = 1;
      out.side = side;
      out.isPlayer = o.driver === 'player';
      out.id = o.id;
      out.aligned = Math.cos(o.angle) * fx + Math.sin(o.angle) * fy;
      out.inert = !o.occupied || o.wreck;
      out.towed = !!o.towedById;
      // behind an articulated one it is its rear half that is met
      const it = o.towedById ? g.hitches.tractorOf(o) : o;
      out.goRound = (it?.brain?.round?.wait ?? 0) > 0 || !!it?.brain?.learner;
      out.x = o.x;
      out.y = o.y;
      out.ahead = ahead;
      out.halfW = oHalfW;
      out.halfL = oHalfL;
    }
  }
  const person = (px: number, py: number, r: number): void => {
    const dx = px - v.x,
      dy = py - v.y;
    const ahead = dx * fx + dy * fy;
    if (ahead <= 0 || ahead > look * 0.8 + v.halfL) return;
    if (Math.abs(-dx * fy + dy * fx) > v.halfW + r + 0.45 * M) return;
    const a = (ahead - v.halfL - 2.2 * M) * 1.3;
    if (a < allowed) {
      allowed = a;
      out.blocker = 2;
      out.side = -dx * fy + dy * fx;
      out.isPlayer = false;
      out.id = -1;
      out.inert = out.towed = false;
      out.x = px;
      out.y = py;
      out.ahead = ahead;
      out.halfW = out.halfL = r;
    }
  };
  tmpN.length = 0;
  g.npcGrid.queryRadius(v.x + fx * look * 0.4, v.y + fy * look * 0.4, look * 0.5 + 3 * M, tmpN);
  for (const n of tmpN) if (n.active && (n.level === v.level || g.world.decks.joined(n, v))) person(n.x, n.y, n.radius);
  for (const s of g.slots) {
    const p = s.player;
    if (!p.vehicle && !p.dead && (p.level === v.level || g.world.decks.joined(p, v))) person(p.x, p.y, p.radius);
  }
  return Math.max(0, allowed);
}

/** Shared recovery when the car is pressed against something. True while reversing. */
export function unstick(v: Vehicle, g: Game, dt: number, wantsToMove: boolean): boolean {
  const b = v.brain!;
  if (b.reversing > 0) {
    b.reversing -= dt;
    v.input.throttle = -1;
    v.input.brake = 0;
    v.input.steer = -v.input.steer;
    return true;
  }
  if (wantsToMove && Math.abs(v.speed) < 0.5 * M) b.stuck += dt;
  else b.stuck = Math.max(0, b.stuck - dt * 2);
  if (b.stuck > 1.6) {
    b.stuck = 0;
    b.reversing = g.rng.range(0.9, 1.5);
  }
  return false;
}

const scan: Scan = { blocker: 0, side: 0, isPlayer: false, id: -1, aligned: 1, inert: false, towed: false, goRound: false, x: 0, y: 0, ahead: 0, halfW: 0, halfL: 0 };


const HONK = WORLD_CONFIG.ambient.honk;
const SIREN = WORLD_CONFIG.ambient.siren;

/** One driver in `HONK.share` sounds the horn when stuck, the same ones every time. */
const impatient = (v: Vehicle): boolean => (hash32(v.id) >>> 8) / 0x1000000 < HONK.share;

/** A siren near this car: 0 none, 1 near, 2 coming up behind it (it pulls over). */
function sirenNear(v: Vehicle, g: Game): 0 | 1 | 2 {
  const r = SIREN.cars * M;
  const c = Math.cos(v.angle),
    s = Math.sin(v.angle);
  let way: 0 | 1 | 2 = 0;
  for (const sv of g.traffic.sirens) {
    // one on a bridge overhead, or under it, is not coming this way
    if (sv === v || sv.level !== v.level) continue;
    // one held up by the very cars that wait for it: they go on, and it gets through
    if (sv.sirenHeld > SIREN.stuck) continue;
    const dx = sv.x - v.x,
      dy = sv.y - v.y;
    if (Math.abs(dx) > r || Math.abs(dy) > r || dx * dx + dy * dy > r * r) continue;
    if (dx * c + dy * s < 0 && Math.cos(angleDiff(sv.angle, v.angle)) > 0.5) return 2;
    way = 1;
  }
  return way;
}
/** The edge to drive on after `e`: a lorry keeps to its road classes where it can (`roads` in its data). */
function nextLane(v: Vehicle, g: Game, e: NavEdge): NavEdge | null {
  const r = g.rng.next();
  const roads = v.def.roads as readonly string[] | undefined;
  const nav = g.world.nav;
  return (roads && nav.nextEdge(e, r, (o) => o.traffic && o.to !== e.from && roads.includes(o.road.cls))) || nav.nextEdge(e, r, (o) => o.traffic);
}

/** How far back a lane is watched for a faster car coming up (px), and how soon it must not arrive (s). */
const WATCH_BACK = 45 * M,
  WATCH_TIME = 2.5;

/**
 * Nothing on the line `off` across `e` (a lane's centre, or the line between two) from
 * `behind` px back to `ahead` px on of the car, keeping `gap` px between their sides, and
 * nothing faster coming up behind that would be on it within `WATCH_TIME`: room to move
 * over onto it.
 */
function laneClear(v: Vehicle, g: Game, e: NavEdge, off: number, behind: number, ahead: number, gap = 0.4 * M): boolean {
  const fx = e.dirX,
    fy = e.dirY;
  const back = Math.max(behind, WATCH_BACK);
  const mid = (ahead - back) / 2;
  tmpV.length = 0;
  g.vehicleGrid.queryRadius(v.x + fx * mid, v.y + fy * mid, (ahead + back) / 2 + 5 * M, tmpV);
  // where the car is across the edge now, against the lane's line
  const across = -(v.x - e.from.x) * fy + (v.y - e.from.y) * fx;
  const mine = v.vx * fx + v.vy * fy;
  for (const o of tmpV) {
    if (o === v || !o.alive || (o.level !== v.level && !g.world.decks.joined(o, v))) continue;
    const dx = o.x - v.x,
      dy = o.y - v.y;
    const along = dx * fx + dy * fy;
    if (along < -back || along > ahead) continue;
    const side = -(o.x - e.from.x) * fy + (o.y - e.from.y) * fx;
    if (Math.abs(side - across) < v.halfW + o.halfW && Math.abs(along) < v.halfL + o.halfL) return false;
    if (Math.abs(side - off) >= v.halfW + o.halfW + gap) continue;
    if (along >= -behind) return false;
    // further back: only one coming up faster, that would be on us soon
    const closing = o.vx * fx + o.vy * fy - mine;
    if (closing > 0 && -along - v.halfL - o.halfL < closing * WATCH_TIME) return false;
  }
  return true;
}

/**
 * Getting past a slower car (`pace.overtake`): over into a clear lane beside, or, too
 * narrow to need one (a motorbike), along the line between the lanes.
 */
function overtake(v: Vehicle, g: Game, e: NavEdge, slow: boolean, dt: number): void {
  const b = v.brain!;
  b.pass -= dt;
  const narrow = v.def.width < 1.2;
  if (slow && b.pass <= 0 && e.lanes > 1) {
    b.pass = 2.5;
    const look = 8 * M + Math.max(0, v.speed) * 1.6;
    for (const lane of b.lane % 2 ? [b.lane - 1, b.lane + 1] : [b.lane + 1, b.lane - 1]) {
      if (lane < 0 || lane >= e.lanes) continue;
      if (laneClear(v, g, e, laneOffset(e, lane), 9 * M, look)) {
        b.lane = lane;
        b.split = 0;
        return;
      }
    }
  }
  if (!narrow || e.lanes < 2) {
    b.split = 0;
    return;
  }
  // between the lanes while the cars stay in them, where there is room on the line between
  // (a lorry beside leaves none); back into its own lane only once that is clear beside it
  const line = laneOffset(e, b.lane) + (b.lane < e.lanes - 1 ? -1 : 1) * e.road.laneWidth * 0.5;
  if (slow && laneClear(v, g, e, line, v.halfL + 2 * M, v.halfL + 4 * M + Math.max(0, v.speed) * 0.8, 0.1 * M)) b.split = Math.min(1, b.split + dt * 0.9);
  else if (b.split > 0 && laneClear(v, g, e, laneOffset(e, b.lane), v.halfL + 1.5 * M, v.halfL + 2 * M)) b.split = Math.max(0, b.split - dt * 0.9);
}

/** Ambient traffic: follow lanes of the road graph, keep gaps, yield at junctions, make way for a siren. */
export function driveTraffic(v: Vehicle, g: Game, dt: number): void {
  const b = v.brain!;
  const nav = g.world.nav;
  if (b.panic > 0) b.panic -= dt;
  if (!b.edge) {
    const hit = nav.nearestEdge(v.x, v.y, 60 * M, (e) => e.traffic && e.road.level === v.level);
    if (!hit) {
      holdSpeed(v, 0);
      return;
    }
    b.edge = hit.edge;
    b.lane = Math.min(b.lane, b.edge.lanes - 1);
  }
  let e: NavEdge = b.edge;
  if (!b.next) b.next = nextLane(v, g, e);
  let s = (v.x - e.from.x) * e.dirX + (v.y - e.from.y) * e.dirY;
  let remaining = e.length - s;

  // hand over to the next edge once we are at (or cutting) the corner
  const n = b.next;
  const intoNext = n ? (v.x - n.from.x) * n.dirX + (v.y - n.from.y) * n.dirY : -1;
  if (remaining < 1.2 * M || (n && remaining < 9 * M && intoNext > 0.6 * M)) {
    if (!n || e.to.exit) {
      // leaving the district: carry straight on, the traffic system removes us out of sight
      b.state = 'leaving';
    } else {
      b.edge = e = n;
      // one on its rounds stays by the kerb
      b.lane = v.def.round ? 0 : e.lanes > 1 && g.rng.next() < 0.25 ? Math.floor(g.rng.next() * e.lanes) : Math.min(b.lane, e.lanes - 1);
      b.next = nextLane(v, g, e);
      s = (v.x - e.from.x) * e.dirX + (v.y - e.from.y) * e.dirY;
      remaining = e.length - s;
    }
  }

  // make way for a siren: slow down, and pull over to the kerb for one coming up behind
  const way = b.faction === 'civ' ? sirenNear(v, g) : 0;
  b.aside = clamp(b.aside + (way === 2 ? dt : -dt) * 0.8, 0, 1);
  const aside = (edge: NavEdge, off: number): number => {
    // riding the line to the next lane in (towards the middle), or out from the innermost
    if (b.split > 0 && edge.lanes > 1) off += (b.lane < edge.lanes - 1 ? -1 : 1) * b.split * edge.road.laneWidth * 0.5;
    const over = Math.max(b.aside * SIREN.aside * M, kerbOver(v));
    return over > 0 ? Math.max(off, Math.min(off + over, edge.road.width / 2 - v.halfW - 0.3 * M)) : off;
  };

  // one on its rounds pulls in at its stops
  const halt = v.def.round && way === 0 ? atStops(v, g, e, dt) : Infinity;

  // look-ahead point on the lane centre line (spilling onto the next edge near corners)
  const look = clamp(Math.abs(v.speed) * 0.55, 5.5 * M, 15 * M);
  const off = aside(e, laneOffset(e, b.lane));
  let tx: number, ty: number;
  const nx = b.next;
  if (s + look <= e.length || !nx || b.state === 'leaving') {
    const d = s + look;
    tx = e.from.x + e.dirX * d - e.dirY * off;
    ty = e.from.y + e.dirY * d + e.dirX * off;
  } else {
    const d = s + look - e.length;
    const off2 = aside(nx, laneOffset(nx, Math.min(b.lane, nx.lanes - 1)));
    tx = nx.from.x + nx.dirX * d - nx.dirY * off2;
    ty = nx.from.y + nx.dirY * d + nx.dirX * off2;
  }
  const err = steerTo(v, tx, ty);

  let target = e.road.speed * b.cruise * (b.panic > 0 ? 1.7 : 1);
  // over at the kerb it waits for the siren to pass; moving over it crawls
  if (way === 2) target *= b.aside > 0.85 ? 0 : 0.35;
  else if (way === 1) target *= 0.45;
  if (nx) {
    const turn = Math.acos(clamp(e.dirX * nx.dirX + e.dirY * nx.dirY, -1, 1));
    if (turn > 0.25) {
      const corner = lerp(target, 3.4 * M, clamp01(turn / 1.25));
      target = Math.min(target, Math.sqrt(corner * corner + 2 * 4.2 * M * Math.max(0, remaining - 3 * M)));
    }
  }
  target *= clamp(1 - Math.abs(err) * 0.75, 0.35, 1);

  // gaps to whatever is in the lane ahead
  let allowed = scanAhead(v, g, 7 * M + Math.max(0, v.speed) * 1.15, scan);

  // give way at junctions to whoever gets there first
  if (b.waiting < 4 && e.to.edges.length >= 3 && remaining < 15 * M && remaining > 3.5 * M) {
    tmpV.length = 0;
    g.vehicleGrid.queryRadius(e.to.x, e.to.y, 12 * M, tmpV);
    for (const o of tmpV) {
      if (o === v || !o.occupied || (o.level !== v.level && !g.world.decks.joined(o, v)) || Math.abs(o.speed) < 0.8 * M) continue;
      const od = dist(o.x, o.y, e.to.x, e.to.y);
      const cross = Math.abs(Math.cos(o.angle) * e.dirX + Math.sin(o.angle) * e.dirY) < 0.75;
      // a convoy goes through whole: nobody drives in between
      if (cross && (od < remaining - 1 * M || (od < 6 * M && remaining > 6 * M) || o.brain?.kind === 'convoy')) {
        allowed = Math.min(allowed, Math.max(0, (remaining - 6.5 * M) * 1.1));
        if (scan.blocker === 0) scan.blocker = 1;
      }
    }
  }

  const blocked = allowed < 0.6 * M && Math.abs(v.speed) < 0.6 * M;
  b.waiting = blocked ? b.waiting + dt : Math.max(0, b.waiting - dt * 3);
  // only an impatient few honk, and seldom (`HONK`)
  if (blocked && way === 0 && b.waiting > HONK.after && impatient(v)) {
    b.honk -= dt;
    if (b.honk <= 0 && g.time - g.traffic.lastHonk > HONK.gap) {
      b.honk = g.rng.range(HONK.every[0], HONK.every[1]);
      g.traffic.lastHonk = g.time;
      v.hornTimer = 0.35;
      g.audio.horn(v.x, v.y, 0.45, ...hornOf(v.def.horn, v.id));
    }
  }
  // Break stand-offs instead of gridlocking: drive around something that will never
  // move, let the lower id go first when two drivers face each other across a
  // junction, and squeeze past anything after a long wait.
  let squeezing = false;
  if (blocked && scan.blocker === 1 && !scan.isPlayer && b.waiting > 1.8) {
    const standoff = scan.aligned < 0.75 && v.id < scan.id;
    if (scan.inert || standoff || b.waiting > 10) squeezing = true;
  } else if (blocked && scan.blocker === 2 && b.waiting > 7) squeezing = true;
  if (squeezing) {
    const dodge = scan.side >= 0 ? -1 : 1;
    v.input.steer = clamp(v.input.steer + dodge * 0.9, -1, 1);
    allowed = Math.max(allowed, 2.3 * M);
  }
  // a quick one gets past: over into the next lane, or (a bike) between the lanes
  // and anyone, a bus or a dustcart that stands at its stop, or a learner
  if ((v.def.pace?.overtake || (scan.goRound && !v.def.round && !v.def.learner)) && b.faction === 'civ' && way === 0) overtake(v, g, e, scan.blocker === 1 && scan.aligned > 0.8 && allowed < target * 0.85, dt);
  target = Math.min(target, allowed, halt);
  if (v.def.learner) target = learn(v, g, dt, target);
  holdSpeed(v, target);
  if (!blocked || squeezing) unstick(v, g, dt, target > 1 * M);
}

function deploy(v: Vehicle, g: Game): void {
  const b = v.brain!;
  const crew = v.def.crew;
  for (let i = 0; i < b.crewLeft; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const along = (i < 2 ? 0.25 : -0.5) * v.halfL;
    const p = v.localToWorld(along, side * (v.halfW + 0.7 * M));
    const spot = g.world.isInsideBuilding(p.x, p.y) ? v.localToWorld(-v.halfL - 0.8 * M, 0) : p;
    const npc = g.spawnNpc(crew[i % crew.length] ?? v.def.driver, spot.x, spot.y, { angle: v.angle, beside: v });
    npc.homeVehicle = v;
    npc.tag = v.tag;
    npc.owner = v.owner;
    b.crewOut.push(npc);
  }
  b.crewLeft = 0;
  b.state = 'deployed';
  b.deployTimer = 0;
  v.driver = 'none';
  g.audio.door(v.x, v.y);
}

/**
 * Pursuit units (police, and a crew's cars tailing you in a mission): route along the
 * road graph with A*, switch to direct interception when the target is in sight, and
 * (police) drop the officers off to arrest a suspect who is on foot or stopped. Nobody shoots.
 */
export function drivePursuit(v: Vehicle, g: Game, dt: number): void {
  const b = v.brain!;
  // a unit chases the player whose heat (or quest) brought it: its owner
  const chased = g.slot(v.owner);

  if (b.state === 'deployed') {
    v.input.throttle = 0;
    v.input.brake = 1;
    v.input.steer = 0;
    b.deployTimer += dt;
    b.crewOut = b.crewOut.filter((c) => c.alive);
    if (b.crewLeft > 0) {
      // somebody climbed back in
      v.driver = 'ai';
      const everyoneBack = b.crewOut.length === 0;
      if (everyoneBack || b.deployTimer > 30) b.state = !chased || (b.faction === 'police' && chased.wanted.level === 0) ? 'leaving' : 'drive';
    } else if (b.crewOut.length === 0 && b.deployTimer > 1) {
      // the crew wandered off: an empty car anyone can take
      v.brain = null;
      v.driver = 'none';
      v.sirenOn = false;
    }
    return;
  }
  // the player it chased is gone: it drives off like anyone else
  if (b.state === 'leaving' || !chased) {
    v.sirenOn = false;
    b.kind = 'traffic';
    b.edge = null;
    return;
  }
  const t = chased.playerTarget();
  const d = dist(v.x, v.y, t.x, t.y);
  const wanted = chased.wanted;

  const targetSpeed = Math.hypot(t.vx, t.vy);
  // one on a bridge overhead, or on the street under it, is not come at straight: the way there is by the roads
  const sees = d < 34 * M && (t.level === v.level || g.world.decks.joined(t, v)) && g.world.lineOfSight(v.x, v.y, t.x, t.y);
  // Police only know where the suspect was last seen (radioed by whoever has eyes
  // on them). Out of sight, they converge on that spot and then prowl the area —
  // which is what makes breaking line of sight a real way to escape.
  const police = b.faction === 'police';
  const aware = sees || !police || wanted.seen;
  const goalX = aware ? t.x : wanted.lastKnownX,
    goalY = aware ? t.y : wanted.lastKnownY;
  if (!aware && dist(v.x, v.y, goalX, goalY) < 26 * M) {
    b.cruise = 0.9;
    driveTraffic(v, g, dt);
    b.path.length = 0;
    return;
  }

  // suspect on foot or stationary close by: stop and send the crew out
  if (sees && d < 15 * M && (!t.inVehicle || targetSpeed < 2.2 * M) && b.crewLeft > 0) {
    holdSpeed(v, 0);
    v.input.steer = 0;
    if (Math.abs(v.speed) < 2.5 * M) deploy(v, g);
    return;
  }

  const top = v.def.maxSpeed * M;
  let want: number;
  if (sees) {
    // intercept: aim ahead of the target
    const lead = clamp(d / (32 * M), 0, 0.85);
    const err = steerTo(v, t.x + t.vx * lead, t.y + t.vy * lead);
    want = top * clamp(1 - Math.abs(err) * 0.55, 0.4, 1);
    // ease off when closing on someone who is not going anywhere: box in, do not T-bone
    if (!t.inVehicle || targetSpeed < 4 * M) want = Math.min(want, 4 * M + d * 0.9);
    b.path.length = 0;
  } else {
    // where they were going, a moment ahead
    const lead = aware ? 1.2 : 0;
    want = followRoute(v, g, dt, goalX, goalY, goalX + t.vx * lead, goalY + t.vy * lead, aware ? t.level : 0);
  }
  // weave around whatever is in the way (but never dodge the target itself)
  want = weave(v, g, want);
  holdSpeed(v, want);
  v.input.handbrake = Math.abs(v.input.steer) > 0.95 && v.speed > 16 * M;
  unstick(v, g, dt, want > 1 * M);
}

/**
 * Along the road graph towards (goalX, goalY), the way found again every second or so
 * (`to`: where the way is looked for, if not the goal itself), keeping to the right of the
 * centre line and slowing for the corners: steers the car, and gives the speed it wants
 * (px/s). The search is a short one, with a cap (`WORLD_CONFIG.routes.chase`): for
 * somewhere near (a pursuit, a fire engine on its way). `level`: the level the goal is on
 * (a bridge's deck); the way starts on the car's own.
 */
export function followRoute(v: Vehicle, g: Game, dt: number, goalX: number, goalY: number, toX = goalX, toY = goalY, level = 0): number {
  const b = v.brain!;
  b.repath -= dt;
  if (b.repath <= 0 || !b.path.length) {
    b.repath = 1.3 + g.rng.range(0, 0.5);
    const nav = g.world.nav;
    const ax = v.x + Math.cos(v.angle) * 4 * M,
      ay = v.y + Math.sin(v.angle) * 4 * M;
    const from = nav.nearestOn(v.level, ax, ay, 90 * M) ?? nav.nearestCore(ax, ay, 90 * M);
    const to = nav.nearestOn(level, toX, toY, 120 * M) ?? nav.nearestCore(toX, toY, 120 * M);
    b.path = from && to ? (nav.findPath(from, to, CHASE.visits, CHASE.haste) ?? []) : [];
    b.pathI = b.path.length > 1 ? 1 : 0;
  }
  return alongPath(v, goalX, goalY);
}

/** A node of a route this near (px) is passed, and the next one steered for. */
export const NODE_REACH = 7.5 * M;

/** Along `brain.path` from `pathI` (past its end, `path.length`: on to the goal), keeping right: the speed it may go there. */
export function alongPath(v: Vehicle, goalX: number, goalY: number): number {
  const b = v.brain!;
  const top = v.def.maxSpeed * M;
  let node: NavNode | undefined = b.path[b.pathI];
  while (node && dist(v.x, v.y, node.x, node.y) < NODE_REACH && b.pathI < b.path.length - 1) node = b.path[++b.pathI];
  // at the route's end (the junction nearest the goal): on to the goal itself for good, never back round that junction
  if (node && b.pathI === b.path.length - 1 && dist(v.x, v.y, node.x, node.y) < NODE_REACH) node = b.path[++b.pathI];
  if (!node) {
    const err = steerTo(v, goalX, goalY);
    return top * 0.6 * clamp(1 - Math.abs(err) * 0.5, 0.4, 1);
  }
  // keep to the right of the centre line while following the route
  const prev = b.path[b.pathI - 1] ?? node;
  const sl = dist(prev.x, prev.y, node.x, node.y) || 1;
  const ox = (-(node.y - prev.y) / sl) * 1.5 * M,
    oy = ((node.x - prev.x) / sl) * 1.5 * M;
  const err = steerTo(v, node.x + ox, node.y + oy);
  let want = top * 0.82 * clamp(1 - Math.abs(err) * 0.6, 0.35, 1);
  // a node near and off its nose: slow to a speed whose lock turns into it, or it circles it for good
  // (the circle through it that leaves along the car's heading; a little tighter, for the wheel's lag)
  if (!v.def.bike && Math.abs(err) > 0.3) {
    const r = dist(v.x, v.y, node.x + ox, node.y + oy) / (2 * Math.sin(Math.min(Math.abs(err), Math.PI / 2)));
    want = Math.min(want, Math.max(2 * M, turnSpeed(v.def, r * 0.8)));
  }
  const after = b.path[b.pathI + 1];
  if (after) {
    const turn = Math.abs(angleDiff(Math.atan2(node.y - v.y, node.x - v.x), Math.atan2(after.y - node.y, after.x - node.x)));
    const corner = lerp(want, 6.5 * M, clamp01(turn / 1.3));
    want = Math.min(want, Math.sqrt(corner * corner + 2 * 7 * M * dist(v.x, v.y, node.x, node.y)));
  }
  return want;
}

/** The fastest it may go for what is ahead of it in its lane (px/s; `scanAhead`). */
export const gapAhead = (v: Vehicle, g: Game): number => scanAhead(v, g, 7 * M + Math.max(0, v.speed) * 1.15, scan);

/**
 * Going round a car that stands with nobody at its wheel (`weave`). `gap`: the room kept beside
 * it (m), and `band`: how much further off it still minds it (never turning in towards it).
 * `against`: how much further round (m, with the wheel hard over towards its way) it goes rather
 * than turn away from its way; `offRoad`: and rather than leave the carriageway. `steer`: how hard
 * it turns the wheel for the angle its nose is still short of clear. `lat`: the sideways pull
 * (m/s²) it steers clear with, which gives its speed for the room it has; `crawl`: never slower
 * (m/s). `turn`: the tightest circle it counts on (m): too near to steer clear inside that, it
 * backs off first, `back` s at a time. `keep`: how long at most (s) it stays on its side of the
 * car once that is out of its way, till its tail is past.
 */
const ROUND = { gap: 0.5, band: 0.4, against: 4, offRoad: 4, steer: 5, lat: 4, crawl: 1.5, turn: 6, back: 0.3, keep: 3 };

/** Room to pass `scan`'s blocker on side `s` (-1 its left, 1 its right), `clear` px from its middle: no wall, no other car standing there. */
function roomBeside(v: Vehicle, g: Game, s: number, clear: number): boolean {
  const fx = Math.cos(v.angle),
    fy = Math.sin(v.angle);
  const px = scan.x - fy * s * clear,
    py = scan.y + fx * s * clear;
  if (g.world.raycast(v.x, v.y, px, py) || g.world.raycast(scan.x, scan.y, px - fy * s * v.halfW, py + fx * s * v.halfW)) return false;
  tmpV.length = 0;
  g.vehicleGrid.queryRadius(px, py, v.halfW + 4 * M, tmpV);
  for (const o of tmpV) {
    if (o === v || o.id === scan.id || !o.alive || (o.level !== v.level && !g.world.decks.joined(o, v)) || Math.abs(o.speed) > 1 * M) continue;
    const dx = o.x - px,
      dy = o.y - py;
    const cos = Math.abs(Math.cos(o.angle) * fx + Math.sin(o.angle) * fy),
      sin = Math.abs(Math.sin(o.angle) * fx - Math.cos(o.angle) * fy);
    if (Math.abs(-dx * fy + dy * fx) < v.halfW + o.halfL * sin + o.halfW * cos && Math.abs(dx * fx + dy * fy) < v.halfL + o.halfL * cos + o.halfW * sin) return false;
  }
  return true;
}

/**
 * Steer round whatever is in the way ahead (a person, a car no player drives; with `players`, a
 * player's car too), never slower than a crawl: the speed it may go. Someone who will move on
 * gets a nudge of the wheel. A car that stands with nobody at its wheel (parked, left, a wreck)
 * is gone round: a side picked once for it (the side its way lies on and the carriageway is,
 * where there is room; else the nearer), the wheel over until its nose points clear, no faster
 * than it can steer clear in the room it has; too near for that, it backs off first (`unstick`,
 * which every caller runs after this, does the backing).
 */
export function weave(v: Vehicle, g: Game, want: number, players = false): number {
  const b = v.brain!;
  // where its way lies: the wheel as its route has just set it
  const way = v.input.steer;
  const allowed = scanAhead(v, g, 6 * M + Math.max(0, v.speed) * 0.6, scan, (ROUND.gap + ROUND.band) * M);
  const standing = scan.blocker === 1 && scan.inert && !scan.towed;
  // (one that will move on is in its way only as near its side as anyone's lane is)
  const inWay = scan.blocker !== 0 && (players || !scan.isPlayer) && allowed < want && (standing || scan.blocker === 2 || Math.abs(scan.side) <= v.halfW + scan.halfW + 0.3 * M);
  if (!inWay || !standing) {
    // beside the one it went round still: not in across its nose until its tail is past
    if (b.dodge !== 0 && g.time < b.dodgeTill) v.input.steer = b.dodge < 0 ? Math.min(way, 0) : Math.max(way, 0);
    else b.dodge = b.blockedBy = 0;
    if (!inWay) return want;
    const dodge = scan.side >= 0 ? -1 : 1;
    v.input.steer = clamp(v.input.steer + dodge * 0.9, -1, 1);
    return Math.max(Math.min(want, allowed + 9 * M), scan.blocker === 2 ? 3 * M : 6 * M);
  }
  const clear = v.halfW + scan.halfW + ROUND.gap * M;
  if (b.blockedBy !== scan.id || b.dodge === 0) {
    const fx = Math.cos(v.angle),
      fy = Math.sin(v.angle);
    const cost = (s: number): number => {
      let c = clear + s * scan.side;
      if (s * way < 0) c += ROUND.against * M * Math.abs(way);
      if (g.world.roadClearance(scan.x - fy * s * clear, scan.y + fx * s * clear, 10 * M, (r) => r.drivable) > 0) c += ROUND.offRoad * M;
      return roomBeside(v, g, s, clear) ? c : c + 1000 * M;
    };
    b.blockedBy = scan.id;
    b.dodge = cost(-1) <= cost(1) ? -1 : 1;
  }
  const s = b.dodge;
  b.dodgeTill = g.time + clamp((scan.ahead + scan.halfL + v.halfL) / Math.max(Math.abs(v.speed), 2 * M), 0.2, ROUND.keep);
  // how far aside its nose still has to point, and the room it has before the car for that
  const shift = clear + s * scan.side;
  if (shift <= 0) {
    // it points clear of it: on, and not in towards it
    v.input.steer = s < 0 ? Math.min(way, 0) : Math.max(way, 0);
    return want;
  }
  const room = scan.ahead - v.halfL - scan.halfL;
  // the wheel over until its nose points clear, and a little more: harder the less room there is
  v.input.steer = clamp(s * Math.atan2(shift + ROUND.band * 0.5 * M, Math.max(room, 1 * M)) * ROUND.steer, -1, 1);
  // too near to steer clear: back off first, the wheel the other way
  if (room < Math.sqrt(shift * Math.max(0, 2 * ROUND.turn * M - shift)) * 0.8 && b.reversing <= 0) b.reversing = ROUND.back;
  const clearIn = Math.sqrt((2 * shift) / (ROUND.lat * M));
  return Math.max(Math.min(want, allowed + 9 * M, Math.max(0, room) / clearIn), ROUND.crawl * M);
}

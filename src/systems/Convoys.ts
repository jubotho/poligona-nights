import type { Game } from '../Game';
import { M, clamp, dist } from '../core/math';
import type { Vec2 } from '../core/math';
import { CONVOY as C, CONVOYS } from '../data/convoys';
import type { ConvoyDef } from '../data/convoys';
import { hornOf } from '../data/sounds';
import { TEXT } from '../data/text';
import { makeBrain } from '../entities/Vehicle';
import type { Vehicle } from '../entities/Vehicle';
import type { Slot } from '../game/Slot';
import { backToTraffic, dispatch } from './dispatch';
import { gapAhead, holdSpeed, steerTo, unstick, weave } from './VehicleAI';

/** The way the head has driven is kept as a point every so far (px): those behind drive the same line. */
const STEP = 1.5 * M;

interface Member {
  v: Vehicle;
  /** Which point of the way it is at (counted from the start of the convoy). */
  at: number;
  /** How long it has been held up, and until it blows its horn again (s). */
  held: number;
  horn: number;
}

interface Convoy {
  def: ConvoyDef;
  since: number;
  row: Member[];
  /** Still to come out of the place the head set off from. */
  coming: string[];
  gate: { x: number; y: number; angle: number; level: number };
  /** The way of the head, and how many of its points are forgotten behind the last car. */
  way: Vec2[];
  past: number;
  /** Until their next horns together, how long these go on, and until they answer a greeting again (s). */
  horns: number;
  blow: number;
  greeted: number;
  /** How far each player has driven at its tail (px; Infinity: rewarded). */
  joined: Map<number, number>;
}

/**
 * The convoys (`CONVOYS`): the head drives as any car in the traffic, and each one behind drives
 * the very line it drove, keeping its gap to the car ahead, so they take every turn together. They
 * come out of one place out of sight, one after another. One a player takes, or that is held up
 * for long, leaves the row and it closes up. Who drives along at the tail is rewarded.
 */
export class Convoys {
  readonly list: Convoy[] = [];
  /** When the next one may pass each player (`Slot.id` → sim seconds). */
  private readonly next = new Map<number, number>();
  private timer = 0;

  constructor(private readonly g: Game) {}

  update(dt: number): void {
    const g = this.g;
    for (const c of this.list) this.record(c, dt);
    this.timer += dt;
    if (this.timer < 0.2) return;
    const gone = this.timer;
    this.timer = 0;
    for (const id of this.next.keys()) if (!g.slot(id)) this.next.delete(id);
    for (const s of g.slots) {
      const at = this.next.get(s.id);
      if (at === undefined) this.next.set(s.id, g.time + g.rng.range(C.every[0], C.every[1]) * 0.5);
      else if (g.time >= at && s.state === 'playing') {
        const f = s.focus();
        this.next.set(s.id, g.time + (this.list.length < C.atOnce && this.send(this.pick(), f.x, f.y) ? g.rng.range(C.every[0], C.every[1]) : 6));
      }
    }
    for (let i = this.list.length - 1; i >= 0; i--) if (!this.tend(this.list[i]!, gone)) this.list.splice(i, 1);
  }

  private pick(): ConvoyDef {
    let r = this.g.rng.next() * CONVOYS.reduce((n, d) => n + d.weight, 0);
    return CONVOYS.find((d) => (r -= d.weight) < 0) ?? CONVOYS[0]!;
  }

  /** The head of one sets off near a point; false when there is no street for it just now. */
  send(def: ConvoyDef, x: number, y: number): boolean {
    const g = this.g;
    const v = dispatch(g, def.lead, 'traffic', x, y, C.from);
    if (!v) return false;
    v.persistent = true;
    v.brain!.cruise = def.pace;
    v.sirenOn = !!def.siren;
    const any = def.any;
    const coming = [...def.then];
    if (any) for (let n = g.rng.int(any.count[0], any.count[1]); n > 0; n--) coming.push(g.rng.pick(any.of));
    this.list.push({
      def, since: g.time, row: [{ v, at: 0, held: 0, horn: 0 }], coming, gate: { x: v.x, y: v.y, angle: v.angle, level: v.level },
      way: [{ x: v.x, y: v.y }], past: 0, horns: 2, blow: 0, greeted: 0, joined: new Map(),
    });
    return true;
  }

  /** The next one comes out of the gate once there is room behind the last, while nobody sees it. */
  private come(c: Convoy): void {
    const g = this.g;
    const { x, y, angle, level } = c.gate;
    const last = c.row[c.row.length - 1]!.v;
    const id = c.coming[0]!;
    if (dist(last.x, last.y, x, y) < last.halfL + 6 * M) return;
    if (g.anyoneSees(x, y, 5 * M) || dist(last.x, last.y, x, y) > 45 * M) {
      // seen, or left behind: this is all of them
      c.coming.length = 0;
      return;
    }
    for (const o of g.vehicleGrid.queryRadius(x, y, 9 * M)) if (o.alive && o.level === level && dist(o.x, o.y, x, y) < o.halfL + 3.5 * M) return;
    c.coming.shift();
    const v = g.spawnVehicle(id, x, y, angle, { level, ...(c.def.color && !c.row.every((m) => m.v.def.id === id) ? { color: c.def.color } : {}) });
    v.driver = 'ai';
    v.driverType = v.def.driver;
    v.brain = makeBrain('convoy');
    v.persistent = true;
    v.vx = Math.cos(angle) * Math.max(2 * M, last.speed);
    v.vy = Math.sin(angle) * Math.max(2 * M, last.speed);
    c.row.push({ v, at: c.past, held: 0, horn: 0 });
  }

  /** Each step: the head leaves its way behind it for the others. */
  private record(c: Convoy, dt: number): void {
    const head = c.row[0]?.v;
    if (!head) return;
    const end = c.way[c.way.length - 1]!;
    if (dist(head.x, head.y, end.x, end.y) > STEP) c.way.push({ x: head.x, y: head.y });
    if (c.def.horns) this.blow(c, dt);
  }

  /** Every now and then: who is still in the row, who comes, who drives along; false when it is over. */
  private tend(c: Convoy, dt: number): boolean {
    const g = this.g;
    const on = (m: Member): boolean => m.v.alive && !m.v.wreck && !m.v.onFire && m.v.driver === 'ai' && !!m.v.brain;
    // one that left it is the city's again, or whose who took it
    for (const m of c.row) if (!on(m)) m.v.persistent = m.v.playerOwned && m.v.persistent;
    const was = c.row[0]!;
    c.row = c.row.filter(on);
    for (let i = c.row.length - 1; i > 0; i--) {
      const m = c.row[i]!,
        ahead = c.row[i - 1]!.v;
      m.held = Math.abs(m.v.speed) < 0.5 * M && dist(m.v.x, m.v.y, ahead.x, ahead.y) > 16 * M ? m.held + dt : 0;
      if (m.held > C.held || dist(m.v.x, m.v.y, ahead.x, ahead.y) > C.lost * M) this.release(c.row.splice(i, 1)[0]!.v);
    }
    const head = c.row[0];
    if (!head) return false;
    if (head !== was) {
      // the next one leads, from where it is on the way
      c.way.length = Math.max(1, Math.min(c.way.length, head.at - c.past + 1));
      backToTraffic(head.v);
      head.v.brain!.cruise = c.def.pace;
      head.v.sirenOn = !!c.def.siren;
      c.coming.length = 0;
    }
    // the head looks in its mirror
    const apart = c.row.some((m, i) => i > 0 && dist(m.v.x, m.v.y, c.row[i - 1]!.v.x, c.row[i - 1]!.v.y) > C.stretch * M + m.v.halfL + c.row[i - 1]!.v.halfL);
    head.v.brain!.cruise = c.def.pace * (apart ? C.waits : 1);
    if (c.coming.length) this.come(c);
    else {
      // what the last one has passed is forgotten
      const cut = c.row[c.row.length - 1]!.at - c.past - 4;
      if (cut > 40 && c.row.length > 1) {
        c.way.splice(0, cut);
        c.past += cut;
      } else if (c.row.length === 1) {
        c.past += c.way.length - 1;
        c.way.splice(0, c.way.length - 1);
      }
    }
    const far = c.row.every(({ v }) => {
      const p = g.nearestPlayer(v.x, v.y);
      return (!p || dist(p.x, p.y, v.x, v.y) > C.gone * M) && !g.anyoneSees(v.x, v.y, v.radius + 2 * M);
    });
    if (far) {
      for (const m of c.row) m.v.alive = false;
      return false;
    }
    // alone again, off the map's edge, or it has been round for long
    if ((c.row.length < 2 && !c.coming.length) || head.v.brain!.state === 'leaving' || g.time - c.since > C.life) {
      for (const m of c.row) this.release(m.v);
      return false;
    }
    for (const s of g.slots) this.join(c, s);
    return true;
  }

  private release(v: Vehicle): void {
    v.persistent = false;
    v.sirenOn = false;
    v.brain!.cruise = 1;
    backToTraffic(v);
  }

  /** A player driving at its tail. */
  private join(c: Convoy, s: Slot): void {
    const car = s.driving;
    const last = c.row[c.row.length - 1]!.v;
    const j = C.join;
    if (!car || c.coming.length || car.speed < j.speed * M || car.level !== last.level) return;
    const dx = car.x - last.x,
      dy = car.y - last.y;
    const co = Math.cos(last.angle),
      si = Math.sin(last.angle);
    if (Math.hypot(dx, dy) > (j.within + last.def.length / 2) * M || dx * co + dy * si > 0 || Math.cos(car.angle) * co + Math.sin(car.angle) * si < 0.3) return;
    const had = c.joined.get(s.id);
    if (had === undefined) s.messages.notify(TEXT.convoy.joined[c.def.id] ?? '', '#ffd84a');
    const now = (had ?? 0) + car.speed * 0.2;
    c.joined.set(s.id, now);
    if (now === Infinity || now < j.metres * M) return;
    c.joined.set(s.id, Infinity);
    s.addCash(c.def.reward);
    s.messages.notify((TEXT.convoy.thanks[c.def.id] ?? ((n: number): string => `+$${n}`))(c.def.reward), '#7dffa0');
  }

  /** The horns of a wedding: all together now and then, and in answer to a player's. */
  private blow(c: Convoy, dt: number): void {
    const g = this.g;
    c.greeted -= dt;
    c.horns -= dt;
    if (c.greeted <= 0)
      for (const s of g.slots) {
        const car = s.driving;
        if (!car || car.hornTimer <= 0 || !c.row.some(({ v }) => dist(v.x, v.y, car.x, car.y) < C.greet.within * M)) continue;
        c.greeted = C.greet.again;
        c.blow = C.greet.answer;
        s.messages.notify(TEXT.convoy.greeted, '#ffd84a');
        break;
      }
    if (c.horns <= 0) {
      c.horns = g.rng.range(c.def.horns![0], c.def.horns![1]);
      c.blow = Math.max(c.blow, 1.3);
    }
    if (c.blow <= 0) return;
    c.blow -= dt;
    for (const m of c.row) {
      m.horn -= dt;
      if (m.horn > 0) continue;
      m.horn = g.rng.range(0.4, 1.1);
      m.v.hornTimer = 0.3;
      g.audio.horn(m.v.x, m.v.y, 0.28, ...hornOf(m.v.def.horn, m.v.id));
    }
  }

  /** One step of a driver in the row (from `TrafficSystem`, with the rest of the AI). */
  drive(v: Vehicle, dt: number): void {
    const g = this.g;
    let c: Convoy | undefined,
      i = -1;
    for (const o of this.list) if ((i = o.row.findIndex((m) => m.v === v)) > 0) { c = o; break; }
    if (!c) {
      this.release(v);
      return;
    }
    const m = c.row[i]!,
      ahead = c.row[i - 1]!.v;
    // where it is on the way: the nearest of the points just ahead
    const at = (n: number): Vec2 => c.way[clamp(n - c.past, 0, c.way.length - 1)]!;
    const last = c.past + c.way.length - 1;
    let best = dist(v.x, v.y, at(m.at).x, at(m.at).y);
    for (let n = m.at + 1; n <= Math.min(last, m.at + 10); n++) {
      const d = dist(v.x, v.y, at(n).x, at(n).y);
      if (d <= best) {
        best = d;
        m.at = n;
      }
    }
    const look = clamp(Math.abs(v.speed) * 0.5, 4.5 * M, 11 * M);
    const n = m.at + Math.ceil(look / STEP);
    const to = n <= last ? at(n) : ahead;
    const err = steerTo(v, to.x, to.y);
    const speed = Math.max(0, v.speed);
    const gap = dist(v.x, v.y, ahead.x, ahead.y) - v.halfL - ahead.halfL;
    let want = Math.max(0, ahead.speed) + (gap - C.gap * M - speed * C.lag) * 0.8;
    // no faster round a corner than it can turn
    want = clamp(want, 0, Math.min(v.def.maxSpeed * 0.7, 21) * M * clamp(1 - Math.abs(err) * 0.7, 0.3, 1));
    // whoever got in between, or stands in the way; one that stays there is driven round
    want = m.held > 4 ? weave(v, g, Math.max(want, 3 * M)) : Math.min(want, gapAhead(v, g));
    holdSpeed(v, want);
    unstick(v, g, dt, want > 1 * M);
  }
}

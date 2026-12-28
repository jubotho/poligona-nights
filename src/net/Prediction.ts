import { M, angleDiff } from '../core/math';
import { airOf } from '../entities/balloon';
import { flingOf } from '../entities/Fling';
import { sameLevel } from '../entities/flight';
import { NET } from '../data/net';
import type { Entity } from '../entities/Entity';
import type { DriveInput, Vehicle } from '../entities/Vehicle';
import type { Game } from '../Game';
import type { Slot } from '../game/Slot';
import { Hitches } from '../systems/Hitches';
import type { Box, Manifold } from '../systems/PhysicsSystem';
import type { Mirror } from './Mirror';
import { levelIn, VF_LEVEL_SHIFT } from './protocol';
import type { Snapshot, VehicleRow } from './protocol';
import { VR } from './vehicleRow';

/** What this player did at one step: done again when the step is played again. */
interface Done {
  seq: number;
  car: DriveInput | null;
  moveX: number;
  moveY: number;
  run: boolean;
  jump: boolean;
  rise: boolean;
  aimX: number;
  aimY: number;
}

/** A knock felt here at once, at the step `seq`: the server's sound of it is not played again. */
interface Knock {
  x: number;
  y: number;
  seq: number;
}

/** What a car counts on its own each step for the view and the sound: kept as it was while steps are played again. */
interface Counters {
  v: Vehicle;
  rpm: number;
  gear: number;
  impactCooldown: number;
  hornTimer: number;
}

/** Where something was shown (to glide from there to where it now is) and where it was (to tell how far it was put right). */
interface Shown {
  e: Entity;
  x: number;
  y: number;
  a: number;
  wasX: number;
  wasY: number;
}

/**
 * The present in a browser of the shared world. The player's own car or hero and the cars
 * near them are moved on ahead of the game server here, with the server's own physics
 * (`PhysicsSystem.predictGroup`): the player's controls at once, every other car on the
 * controls the server last told for it. So a knock happens when it is seen, to both cars.
 *
 * When a snapshot comes it tells how things stood after the step `ack` of this player's
 * commands: every car of the group is put back there, and the steps since are played
 * again with what the player did at each (`done`). What then differs from what was shown
 * glides away in the view (`Entity.ox / oy / oa`), or is jumped past `NET.snapMetres`.
 * What the server decides (damage, fire, who drives what) it alone decides.
 */
export class Prediction {
  /** The cars moved on here; the player's own first when there is one. */
  readonly group: Vehicle[] = [];
  private done: Done[] = [];
  private readonly shown: Shown[] = [];
  private knocks: Knock[] = [];
  private seq = 0;
  /** Cars that came into the group at the last rewind, out of the past they were drawn in. */
  private readonly fresh = new Set<Vehicle>();
  private readonly boxA: Box = { x: 0, y: 0, angle: 0, halfL: 0, halfW: 0 };
  private readonly boxB: Box = { x: 0, y: 0, angle: 0, halfL: 0, halfW: 0 };
  private readonly seen: Manifold = { nx: 0, ny: 0, depth: 0 };
  private readonly real: Manifold = { nx: 0, ny: 0, depth: 0 };

  constructor(
    private readonly g: Game,
    private readonly me: Slot,
    private readonly mirror: Mirror,
  ) {
    g.physics.onKnock = (x, y) => this.knocks.push({ x, y, seq: this.seq });
  }

  /**
   * Was a knock the server tells of (a crash sound, at a step up to `ack`) already felt
   * here? Then it is not played again; one the browser did not see coming is.
   */
  felt(x: number, y: number, ack: number): boolean {
    this.knocks = this.knocks.filter((k) => k.seq > ack - 60);
    const i = this.knocks.findIndex((k) => k.seq <= ack + 2 && Math.hypot(k.x - x, k.y - y) < 3 * M);
    if (i < 0) return false;
    this.knocks.splice(i, 1);
    return true;
  }

  /**
   * One step of the present: the player's controls are on their car or hero
   * (`PlayerControls.drive`). A car they only ride in runs on its driver's controls,
   * as told, like the cars round them.
   */
  step(seq: number, dt: number): void {
    const p = this.me.player;
    const v = this.me.driving;
    this.done.push({
      seq,
      car: v ? { ...v.input } : null,
      moveX: p.moveX,
      moveY: p.moveY,
      run: p.wantRun,
      jump: p.wantJump,
      rise: p.wantRise,
      aimX: p.aimX,
      aimY: p.aimY,
    });
    if (this.done.length > NET.predict.replayMax * 2) this.done.shift();
    this.seq = seq;
    this.advance(dt, this.me);
  }

  /**
   * A snapshot came and the mirror took it in: back to the server's word at its `ack`,
   * then the steps since played again.
   */
  rewind(snap: Snapshot, dt: number, jump: boolean): void {
    // `jump`: the player got in or out, or is new here: their own body jumps, the rest glide
    const p = this.me.player;
    this.done = this.done.filter((d) => d.seq > snap.ack);
    this.choose();

    // where everything was shown, to glide on from there
    this.shown.length = 0;
    const bodies: Entity[] = [...this.group];
    if (!p.vehicle) bodies.push(p);
    for (const e of bodies) this.shown.push({ e, x: e.x + e.ox, y: e.y + e.oy, a: e.angle + e.oa, wasX: e.x, wasY: e.y });

    // the server's word
    for (const v of this.group) {
      const row = this.mirror.row(v);
      if (row) setCar(v, row);
    }
    if (!p.vehicle) {
      const [, x, y, angle, vx, vy, z, vz] = snap.me.body;
      // a jump goes on from the height it was last drawn from (`place` would start it at the ground)
      const pz = p.pz;
      p.place(x, y, angle);
      p.vx = vx;
      p.vy = vy;
      p.z = z;
      p.vz = vz;
      p.pz = pz;
      p.level = snap.me.body[11] ?? 0;
      p.air = airOf(snap.me.body[12]);
      // thrown off a motorbike: the throw goes on from the server's word too
      p.fling = flingOf(snap.me.body[9], snap.me.body[10]);
    }

    // and the steps since, again (what only the view and the sound count goes on from where it was)
    const late = this.done.length > NET.predict.replayMax;
    if (late) this.done.length = 0;
    const walk = p.walkPhase,
      jumping = p.wantJump,
      rising = p.wantRise,
      aimX = p.aimX,
      aimY = p.aimY;
    const counters: Counters[] = this.group.map((v) => ({ v, rpm: v.rpm, gear: v.gear, impactCooldown: v.impactCooldown, hornTimer: v.hornTimer }));
    const driving = this.me.driving;
    for (const d of this.done) {
      if (driving) Object.assign(driving.input, d.car ?? { throttle: 0, brake: 0, steer: 0, handbrake: false, pitch: 0 });
      p.moveX = d.moveX;
      p.moveY = d.moveY;
      p.wantRun = d.run;
      p.wantJump = d.jump;
      p.wantRise = d.rise;
      p.aimX = d.aimX;
      p.aimY = d.aimY;
      this.advance(dt, null);
    }
    p.walkPhase = walk;
    p.wantJump = jumping; // a jump asked for since the last step is still to come
    p.wantRise = rising;
    p.aimX = aimX; // where they aim now, not a step ago: the crosshair goes by it
    p.aimY = aimY;
    for (const c of counters) {
      c.v.rpm = c.rpm;
      c.v.gear = c.gear;
      c.v.impactCooldown = c.impactCooldown;
      c.v.hornTimer = c.hornTimer;
    }

    // what moved from where it was shown glides there. It jumps when the server put it
    // right by a lot (a glide still under way does not count: only how far this word moved
    // it), and the player's own body when it is new or got in or out.
    for (const s of this.shown) {
      const e = s.e;
      const dx = s.x - e.x,
        dy = s.y - e.y;
      const mine = e === p || e === p.vehicle;
      // a car just taken from the past into the present changed its time, not its place: it glides further
      const reach = (this.fresh.has(e as Vehicle) ? NET.handoffSnap : NET.snapMetres) * M;
      const near = !(jump && mine) && !late && Math.hypot(s.wasX - e.x, s.wasY - e.y) < reach && Math.hypot(dx, dy) < NET.handoffSnap * M;
      e.ox = near ? dx : 0;
      e.oy = near ? dy : 0;
      e.oa = near ? angleDiff(e.angle, s.a) : 0;
      if (!near) e.beginStep();
    }
  }

  /** One step of the group and the player, live (`feel`: seen, heard and felt) or played again. */
  private advance(dt: number, feel: Slot | null): void {
    const p = this.me.player;
    for (const v of this.group) v.beginStep();
    p.beginStep();
    p.update(dt);
    this.g.physics.predictGroup(this.group, p.vehicle ? null : p, dt, feel);
    const v = p.vehicle;
    if (v) {
      p.x = v.x;
      p.y = v.y;
      p.angle = v.angle;
      p.level = v.level;
    }
  }

  /**
   * What is shown never has two cars inside each other when they are not. Each car glides
   * from where it was shown on its own; when a correction changes how a knock went, two
   * glides can cross. Then both are pushed apart along the line of the overlap, by what
   * the view adds to how deep the cars really are in each other. Each step, after the glide.
   */
  settle(dt: number): void {
    const cars = this.group;
    const physics = this.g.physics;
    for (let i = 0; i < cars.length; i++) {
      const a = cars[i]!;
      for (let k = i + 1; k < cars.length; k++) {
        const b = cars[k]!;
        if (a.ox === 0 && a.oy === 0 && a.oa === 0 && b.ox === 0 && b.oy === 0 && b.oa === 0) continue;
        if (Hitches.coupled(a, b) || !sameLevel(a, b, this.g.world.decks)) continue;
        const reach = a.radius + b.radius;
        const really = this.closeGap(a, b, dt);
        if (Math.abs(a.x + a.ox - b.x - b.ox) > reach || Math.abs(a.y + a.oy - b.y - b.oy) > reach) continue;
        if (!physics.obbOverlap(shown(a, this.boxA), shown(b, this.boxB), this.seen)) continue;
        const d = (this.seen.depth - really) / 2;
        if (d <= 0) continue;
        a.ox -= this.seen.nx * d;
        a.oy -= this.seen.ny * d;
        b.ox += this.seen.nx * d;
        b.oy += this.seen.ny * d;
      }
    }
  }

  /**
   * Two independent glides can leave daylight between bumpers at the sound of a
   * knock. Spend that extra distance over the remaining steps to contact. Keep
   * sideways motion and any offset the cars share. Return the real overlap so the
   * view can also correct the opposite error without testing the boxes again.
   */
  private closeGap(a: Vehicle, b: Vehicle, dt: number): number {
    const vx = a.vx - b.vx, vy = a.vy - b.vy;
    const touch = 0.01 * M;
    const margin = Math.max(touch, Math.hypot(vx, vy) * NET.contactLead);
    const reach = a.radius + b.radius + margin;
    if (Math.abs(a.x - b.x) > reach || Math.abs(a.y - b.y) > reach) return 0;
    if (!this.g.physics.obbOverlap(a, b, this.real, margin)) return 0;

    const { nx, ny, depth } = this.real;
    const closing = vx * nx + vy * ny;
    const gap = -depth;
    if (gap >= touch && gap >= closing * NET.contactLead) return 0;
    const backA = -(a.ox * nx + a.oy * ny), backB = b.ox * nx + b.oy * ny;
    const extra = backA + backB;
    if (extra > 0) {
      // At contact the impulse may already have reversed the closing speed.
      const fraction = gap < touch ? 1 : closing * dt / (gap + closing * dt);
      const moveA = Math.min(extra, Math.max(0, backA)) * fraction;
      const moveB = extra * fraction - moveA;
      a.ox += nx * moveA;
      a.oy += ny * moveA;
      b.ox -= nx * moveB;
      b.oy -= ny * moveB;
    }
    return Math.max(0, depth);
  }

  /** A car with the one it is coupled to (its trailer or its tractor), when the server has told of it. */
  private rig(v: Vehicle): Vehicle[] {
    const o = this.mirror.vehicle(v.trailerId || v.towedById);
    return o && o.alive && this.mirror.row(o) ? [v, o] : [v];
  }

  /**
   * The cars moved on here: the player's own rig, then the soonest to touch (kept a little
   * longer than taken), a tractor and its trailer together or not at all, never more than
   * the budget.
   */
  private choose(): void {
    const p = this.me.player;
    const mine = p.vehicle;
    const f = mine ?? p;
    const take = NET.predict.radius * M,
      keep = NET.predict.release * M;
    const was = new Set(this.group);
    const near: [Vehicle, number][] = [];
    const t = NET.predict.horizon,
      stay = NET.predict.stay * M,
      max = this.me.input.touch ? NET.predict.phoneMax : NET.predict.max;
    for (const v of this.g.vehicles) {
      if (!v.alive || v === mine || !this.mirror.row(v)) continue;
      const dx = v.x - f.x,
        dy = v.y - f.y;
      const d = Math.hypot(dx, dy);
      // the gap left after a moment of closing in, along the line between them: a car
      // coming fast is near from further out, and has the time to glide into the present
      const closing = d > 0 ? -((v.vx - f.vx) * dx + (v.vy - f.vy) * dy) / d : 0;
      const gap = d - Math.max(0, closing) * t;
      if (gap >= (was.has(v) ? keep : take)) continue;
      // one already here keeps its place against one a little nearer, so none flap in and out
      near.push([v, gap - (was.has(v) ? stay : 0)]);
    }
    near.sort((a, b) => a[1] - b[1]);
    const next = new Set<Vehicle>();
    if (mine) for (const o of this.rig(mine)) next.add(o);
    for (const [v] of near) {
      if (next.size >= max) break;
      if (next.has(v)) continue;
      const rig = this.rig(v);
      if (next.size + rig.length > max) continue; // a rig that does not fit whole stays out; a single car after it may fit
      for (const o of rig) next.add(o);
    }
    for (const v of was) if (!next.has(v) && v.alive) this.mirror.release(v);
    this.group.length = 0;
    this.fresh.clear();
    for (const v of next) {
      this.group.push(v);
      this.mirror.ahead.add(v);
      if (!was.has(v)) this.fresh.add(v);
    }
  }
}

/** Where a car is shown: where it is, plus what is left of its glide. */
function shown(v: Vehicle, out: Box): Box {
  out.x = v.x + v.ox;
  out.y = v.y + v.oy;
  out.angle = v.angle + v.oa;
  out.halfL = v.halfL;
  out.halfW = v.halfW;
  return out;
}

/** A car as the server last told it: where, how it moves, the controls it is driven with. */
function setCar(v: Vehicle, row: VehicleRow): void {
  const angle = row[VR.angle];
  v.place(row[VR.x], row[VR.y], angle);
  // where the server had it; the steps played again from here take it onto a bridge or off it
  v.level = levelIn(row[VR.flags], VF_LEVEL_SHIFT);
  v.vx = row[VR.vx];
  v.vy = row[VR.vy];
  v.steerAngle = row[VR.steerAngle];
  v.spin = v.omega = row[VR.spin];
  v.input.throttle = row[VR.throttle];
  v.input.steer = row[VR.steer];
  v.input.brake = row[VR.brake];
  v.speed = v.vx * Math.cos(angle) + v.vy * Math.sin(angle);
  const f = v.flight;
  if (f) {
    f.z = row[VR.flightZ] ?? 0;
    f.vz = row[VR.flightVz] ?? 0;
    f.bank = row[VR.bank] ?? 0;
    f.lever = row[VR.lever] ?? 0;
    v.input.pitch = row[VR.pitch] ?? 0;
    f.pz = f.z;
    f.pbank = f.bank;
  }
  // a fire engine's cannon as the server had it (where it is aimed stays this browser's)
  const h = v.hose;
  if (h && !f) {
    h.yaw = h.pyaw = row[VR.hoseYaw] ?? h.yaw;
    h.reach = row[VR.hoseReach] ?? h.reach;
  }
}

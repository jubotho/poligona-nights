import { M, angleDiff } from '../core/math';
import { NET } from '../data/net';
import type { Entity } from '../entities/Entity';
import type { DriveInput, Vehicle } from '../entities/Vehicle';
import type { Game } from '../Game';
import type { Slot } from '../game/Slot';
import type { Mirror } from './Mirror';
import type { Snapshot, VehicleRow } from './protocol';

/** What this player did at one step: done again when the step is played again. */
interface Done {
  seq: number;
  car: DriveInput | null;
  moveX: number;
  moveY: number;
  run: boolean;
  jump: boolean;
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

/** Where something was shown, to glide from there to where it now is. */
interface Shown {
  e: Entity;
  x: number;
  y: number;
  a: number;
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

  /** One step of the present: the player's controls are on their car or hero (`PlayerControls.drive`). */
  step(seq: number, dt: number): void {
    const p = this.me.player;
    const v = p.vehicle;
    this.done.push({
      seq,
      car: v ? { ...v.input } : null,
      moveX: p.moveX,
      moveY: p.moveY,
      run: p.wantRun,
      jump: p.wantJump,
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
    for (const e of bodies) this.shown.push({ e, x: e.x + e.ox, y: e.y + e.oy, a: e.angle + e.oa });

    // the server's word
    for (const v of this.group) {
      const row = this.mirror.row(v);
      if (row) setCar(v, row);
    }
    if (!p.vehicle) {
      const [, x, y, angle, vx, vy, z, vz] = snap.me.body;
      p.place(x, y, angle);
      p.vx = vx;
      p.vy = vy;
      p.z = z;
      p.vz = vz;
    }

    // and the steps since, again (what only the view and the sound count goes on from where it was)
    const late = this.done.length > NET.predict.replayMax;
    if (late) this.done.length = 0;
    const walk = p.walkPhase,
      jumping = p.wantJump;
    const counters: Counters[] = this.group.map((v) => ({ v, rpm: v.rpm, gear: v.gear, impactCooldown: v.impactCooldown, hornTimer: v.hornTimer }));
    for (const d of this.done) {
      const v = p.vehicle;
      if (v) Object.assign(v.input, d.car ?? { throttle: 0, brake: 0, steer: 0, handbrake: false });
      p.moveX = d.moveX;
      p.moveY = d.moveY;
      p.wantRun = d.run;
      p.wantJump = d.jump;
      p.aimX = d.aimX;
      p.aimY = d.aimY;
      this.advance(dt, null);
    }
    p.walkPhase = walk;
    p.wantJump = jumping; // a jump asked for since the last step is still to come
    for (const c of counters) {
      c.v.rpm = c.rpm;
      c.v.gear = c.gear;
      c.v.impactCooldown = c.impactCooldown;
      c.v.hornTimer = c.hornTimer;
    }

    // what moved from where it was shown glides there (the first time, or far: jumps)
    for (const s of this.shown) {
      const e = s.e;
      const dx = s.x - e.x,
        dy = s.y - e.y;
      const mine = e === p || e === p.vehicle;
      const near = !(jump && mine) && !late && Math.hypot(dx, dy) < NET.snapMetres * M;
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
    }
  }

  /** The cars moved on here: the player's own, then the nearest (kept a little further than taken), each with its trailer or tractor. */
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
      if (d >= (was.has(v) ? keep : take)) continue;
      // how fast the two close in, along the line between them
      const closing = d > 0 ? -((v.vx - f.vx) * dx + (v.vy - f.vy) * dy) / d : 0;
      // one already here keeps its place against one a little nearer, so none flap in and out
      near.push([v, d - Math.max(0, closing) * t - (was.has(v) ? stay : 0)]);
    }
    near.sort((a, b) => a[1] - b[1]);
    const next = new Set<Vehicle>();
    if (mine) next.add(mine);
    for (const [v] of near) {
      if (next.size >= max) break;
      next.add(v);
    }
    // a trailer goes with its tractor
    for (const v of [...next]) {
      for (const o of this.g.vehicles) if (o.alive && this.mirror.row(o) && ((v.trailerId && o.id === v.trailerId) || (v.towedById && o.id === v.towedById))) next.add(o);
    }
    for (const v of was) if (!next.has(v) && v.alive) this.mirror.release(v);
    this.group.length = 0;
    for (const v of next) {
      this.group.push(v);
      this.mirror.ahead.add(v);
    }
  }
}

/** A car as the server last told it: where, how it moves, the controls it is driven with. */
function setCar(v: Vehicle, row: VehicleRow): void {
  const [, x, y, angle, vx, vy, steerAngle, , , , , spin, throttle, steer, brake] = row;
  v.place(x, y, angle);
  v.vx = vx;
  v.vy = vy;
  v.steerAngle = steerAngle;
  v.spin = spin;
  v.omega = spin;
  v.input.throttle = throttle;
  v.input.steer = steer;
  v.input.brake = brake;
  v.speed = vx * Math.cos(angle) + vy * Math.sin(angle);
}

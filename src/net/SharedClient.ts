import type { Action } from '../core/InputManager';
import { M, angleDiff } from '../core/math';
import { NET } from '../data/net';
import type { Player } from '../entities/Player';
import type { Vehicle } from '../entities/Vehicle';
import type { Game } from '../Game';
import type { Intent } from '../game/Intents';
import type { Slot } from '../game/Slot';
import { Mirror } from './Mirror';
import type { NetClient } from './NetClient';
import type { Snapshot, StepCmd } from './protocol';
import { playCues } from './SoundCues';

/** The held commands that travel each step (the rest are intents). */
const HELD: readonly Action[] = ['up', 'down', 'left', 'right', 'action', 'run'];
/** Seconds between saves of what the server says this player has. */
const SAVE_EVERY = 20;

interface Predicted {
  seq: number;
  x: number;
  y: number;
  a: number;
  vx: number;
  vy: number;
}

/**
 * This browser in the shared world. Instead of stepping the game it sends, each fixed
 * step, what the player holds (and, as they happen, what they do: intents), moves the
 * player's own car or hero ahead at once with the same physics the server will use, and
 * draws everything else as the server's snapshots tell (`Mirror`). When the server's word
 * on the own body comes back (`ack`: the last step it played), the difference from what
 * was predicted for that step is glided away, or jumped when it is large (a crash, being
 * put somewhere).
 */
export class SharedClient {
  readonly mirror: Mirror;
  /** The first snapshot has come: there is a world to draw. */
  ready = false;
  private seq = 1;
  private pending: StepCmd[] = [];
  private intents: [number, Intent][] = [];
  private history: Predicted[] = [];
  /** What is still to glide away of the server's corrections (the body ends up `corr` further). */
  private corr = { x: 0, y: 0, a: 0 };
  /** Snapshots about steps before this one were predicted for a body since replaced: nothing to compare. */
  private trustFrom = 0;
  private sinceSave = 0;

  constructor(
    readonly g: Game,
    readonly me: Slot,
    private readonly net: NetClient,
    private readonly clock: () => number,
  ) {
    this.mirror = new Mirror(g, me);
    // this page's hero is empty until the server says what they have: nothing to save yet
    me.session.hold = true;
    // what the player does between steps belongs before the next one (`seq`)
    me.controls.intend = (it) => {
      this.intents.push([this.seq, it]);
      return true;
    };
    net.onMessage((msg) => {
      if (msg.t === 'snap') this.onSnapshot(msg);
    });
  }

  private body(): Vehicle | Player {
    return this.me.player.vehicle ?? this.me.player;
  }

  /** One fixed step (60 a second), in place of `Game.step`. */
  step(dt: number): void {
    if (!this.ready) return;
    const g = this.g;
    const s = this.me;
    const p = s.player;
    const inp = s.input;
    const free = s.state === 'playing' && !s.mapOpen;
    p.beginStep();
    p.vehicle?.beginStep();

    this.pending.push({
      held: free ? HELD.filter((a) => inp.isDown(a)) : [],
      stick: free ? [inp.stick.x, inp.stick.y] : [0, 0],
      look: [p.lookYaw, p.lookPitch, p.aimX, p.aimY],
    });
    const seq = this.seq++;

    if (free) s.controls.drive();
    else {
      p.moveX = p.moveY = 0;
      if (p.vehicle) p.vehicle.input.throttle = p.vehicle.input.steer = 0;
    }
    const v = p.vehicle;
    if (v) {
      g.physics.predict(v, dt);
      p.x = v.x;
      p.y = v.y;
      p.angle = v.angle;
    } else {
      p.update(dt);
      g.physics.predict(p, dt);
    }
    const b = this.body();
    const k = 1 - Math.exp(-NET.correctRate * dt);
    b.x += this.corr.x * k;
    b.y += this.corr.y * k;
    b.angle += this.corr.a * k;
    this.corr.x -= this.corr.x * k;
    this.corr.y -= this.corr.y * k;
    this.corr.a -= this.corr.a * k;
    if (v) {
      p.x = v.x;
      p.y = v.y;
    }
    // kept as where the body will be once the gliding is done, so a correction is never counted twice
    this.history.push({ seq, x: b.x + this.corr.x, y: b.y + this.corr.y, a: b.angle + this.corr.a, vx: b.vx, vy: b.vy });
    if (this.history.length > 240) this.history.shift();

    g.time += dt;
    g.carDamage.updateLooks(dt);
    g.fx.update(dt);
    s.present(dt);
    this.sinceSave += dt;
    if (this.sinceSave > SAVE_EVERY) {
      this.sinceSave = 0;
      s.session.save();
    }
  }

  /** Each rendered frame: the others to where they were a moment ago, and what this player did to the server. */
  frame(dtReal: number): void {
    this.mirror.place(this.clock(), dtReal);
    if (!this.pending.length && !this.intents.length) return;
    this.net.send({ t: 'cmd', seq: this.seq - this.pending.length, steps: this.pending, intents: this.intents });
    this.pending = [];
    this.intents = [];
  }

  private onSnapshot(snap: Snapshot): void {
    const g = this.g;
    const s = this.me;
    const before = s.player.vehicle;
    const hero = s.player;
    this.mirror.apply(snap, this.clock());
    const p = s.player;
    const told = this.mirror.vehicle(snap.me.body[8]);
    const changed = !this.ready || hero !== p || before !== told;
    p.vehicle = told;
    // what the server took away is gone here too (nothing else sweeps this game)
    if (g.vehicles.some((v) => !v.alive)) g.vehicles = g.vehicles.filter((v) => v.alive);
    if (g.npcs.some((n) => !n.alive)) g.npcs = g.npcs.filter((n) => n.alive);

    // the server's word on the body, at the step it last played
    const [, bx, by, ba, bvx, bvy] = snap.me.body;
    let server: { x: number; y: number; a: number; vx: number; vy: number } | null = { x: bx, y: by, a: ba, vx: bvx, vy: bvy };
    if (told) {
      const row = snap.v.find((r) => r[0] === told.id);
      server = row ? { x: row[1], y: row[2], a: row[3], vx: row[4], vy: row[5] } : null;
    }
    const at = this.history.find((h) => h.seq === snap.ack);
    this.history = this.history.filter((h) => h.seq > snap.ack);
    const b = this.body();
    if (server && (changed || (snap.ack >= this.trustFrom && (!at || Math.hypot(server.x - at.x, server.y - at.y) > NET.snapMetres * M)))) {
      // got in or out, was put somewhere, or far off: take the server's word as it is
      b.x = b.px = server.x;
      b.y = b.py = server.y;
      b.angle = b.pangle = server.a;
      b.vx = server.vx;
      b.vy = server.vy;
      this.corr = { x: 0, y: 0, a: 0 };
      this.history = [];
      this.trustFrom = this.seq;
    } else if (server && at && snap.ack >= this.trustFrom) {
      // off by a little: the steps since then were off by as much, and the body glides there
      const e = { x: server.x - at.x, y: server.y - at.y, a: angleDiff(at.a, server.a), vx: server.vx - at.vx, vy: server.vy - at.vy };
      for (const h of this.history) {
        h.x += e.x;
        h.y += e.y;
        h.a += e.a;
        h.vx += e.vx;
        h.vy += e.vy;
      }
      this.corr.x += e.x;
      this.corr.y += e.y;
      this.corr.a += e.a;
      b.vx += e.vx;
      b.vy += e.vy;
    }
    if (told) {
      p.x = told.x;
      p.y = told.y;
    }

    playCues(s.audio, snap.cues);
    for (const [x, y, r] of snap.booms) g.fx.explosionFx(x, y, r);
    for (const [text, x, y, color, size] of snap.pops) g.fx.popup(text, x, y, color, size);
    this.ready = true;
    s.session.hold = false;
  }
}

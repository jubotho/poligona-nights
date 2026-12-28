import { M } from '../core/math';
import { NET } from '../data/net';
import type { Entity } from '../entities/Entity';
import type { Game } from '../Game';
import type { Intent } from '../game/Intents';
import type { Slot } from '../game/Slot';
import { Mirror } from './Mirror';
import { Pacing } from './Pacing';
import { Prediction } from './Prediction';
import type { NetClient } from './NetClient';
import { HELD } from './protocol';
import type { Snapshot, StepCmd } from './protocol';
import { playCues } from './SoundCues';

/** The held commands that travel each step (the rest are intents). */
/** Seconds between saves of what the server says this player has. */
const SAVE_EVERY = 20;
/** What is left of a correction in the view shrinks by `k` each step, by `most` at most: a long glide takes its time. */
function glide(e: Entity, k: number, most: number): void {
  if (e.ox === 0 && e.oy === 0 && e.oa === 0) return;
  const far = Math.hypot(e.ox, e.oy);
  const left = far - Math.min(far * (1 - k), most);
  const f = far > 0 && left >= 0.05 ? left / far : 0;
  e.ox *= f;
  e.oy *= f;
  e.oa = Math.abs(e.oa) < 0.0005 ? 0 : e.oa * k;
}

/**
 * This browser in the shared world. Instead of stepping the game it sends, each fixed
 * step, what the player holds (and, as they happen, what they do: intents), moves the
 * player and the cars near them on ahead of the server with the server's own physics
 * (`Prediction`), and draws everything further as the server's snapshots tell (`Mirror`).
 * Each snapshot puts the near cars back where the server had them and plays the steps
 * since again, so a knock is felt at once and the server still has the last word.
 */
export class SharedClient {
  readonly mirror: Mirror;
  /** The first snapshot has come: there is a world to draw. */
  ready = false;
  /** Called once, when it has. */
  onReady: (() => void) | null = null;
  private seq = 1;
  private pending: StepCmd[] = [];
  private intents: [number, Intent][] = [];
  private readonly prediction: Prediction;
  /** How fast this browser steps, to stay just ahead of the server. */
  private readonly pacing = new Pacing();
  /** The newest snapshot not yet gone back to, and whether the player's own body changed since. */
  private told: Snapshot | null = null;
  private jumped = false;
  private sinceSave = 0;
  /** When the last snapshot came, and when the longest wait now shown was seen. */
  private heardAt = 0;
  private gapAt = 0;

  constructor(
    readonly g: Game,
    readonly me: Slot,
    private readonly net: NetClient,
    private readonly clock: () => number,
  ) {
    this.mirror = new Mirror(g, me);
    // this page's hero is empty until the server says what they have: nothing to save yet
    me.session.hold = true;
    this.prediction = new Prediction(g, me, this.mirror);
    // what the player does between steps belongs before the next one (`seq`); a jump is seen at once
    me.controls.intend = (it) => {
      this.intents.push([this.seq, it]);
      const p = me.player;
      if (it.do === 'jump' && !p.vehicle && !p.dead) p.wantJump = true;
      return true;
    };
    net.onMessage((msg) => {
      if (msg.t === 'snap') this.onSnapshot(msg);
    });
  }

  /**
   * The seconds of steps to run for `real` seconds of the wall: a little more or less
   * while this browser makes up what it is behind or ahead of the server (`Pacing`).
   */
  pace(real: number): number {
    return this.ready ? this.pacing.advance(real, this.clock()) : real;
  }

  /** One fixed step (60 a second), in place of `Game.step`. */
  step(dt: number): void {
    if (!this.ready) return;
    const g = this.g;
    const s = this.me;
    const p = s.player;
    const inp = s.input;
    const free = s.state === 'playing' && !s.halted;

    this.pending.push({
      held: free ? HELD.filter((a) => inp.isDown(a)) : [],
      stick: free ? [inp.stick.x, inp.stick.y] : [0, 0],
      // where the player looks: in photo mode along its camera, so the server's view of them
      // (what may appear or go out of sight) follows the picture, not the view left behind
      look: [s.photo.open ? s.photo.yaw : p.lookYaw, p.lookPitch, p.aimX, p.aimY],
    });
    const seq = this.seq++;

    // the server's latest word first: once a step, however many snapshots came since the last
    if (this.told) {
      this.prediction.rewind(this.told, dt, this.jumped);
      this.told = null;
      this.jumped = false;
    }

    if (free) s.controls.drive();
    else {
      // as the server has it (`Slot.drive`): out of the action the hero stands, the car brakes
      p.moveX = p.moveY = 0;
      p.wantRise = false;
      const v = s.driving;
      if (v) {
        v.input.throttle = v.input.steer = v.input.pitch = 0;
        v.input.brake = 1;
        if (v.hose) v.hose.on = false;
      }
    }
    this.prediction.step(seq, dt);

    // corrections glide away in the view, and never show two cars inside each other
    const k = Math.exp(-NET.correctRate * dt),
      most = NET.glideSpeed * M * dt;
    for (const v of g.vehicles) glide(v, k, most);
    for (const o of g.slots) glide(o.player, k, most);
    this.prediction.settle(dt);

    g.time += dt;
    g.carDamage.updateLooks(dt);
    g.hoses.update(dt, false);
    g.shots.update(dt, false);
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
    // who and what stands near a point is asked here too (the crosshair, steam on a fire): the grids as things are drawn
    this.g.rebuildGrids();
    if (!this.pending.length && !this.intents.length) return;
    this.net.send({ t: 'cmd', seq: this.seq - this.pending.length, steps: this.pending, intents: this.intents });
    this.pending = [];
    this.intents = [];
  }

  /** How the line is doing, for the player to see (`UiState.line`): told faintly, next to the frames a second. */
  private heard(snap: Snapshot): void {
    const line = (this.me.ui.line ??= { answer: 0, gap: 0, heard: 0, sent: 0 });
    line.heard = this.net.heardChars;
    line.sent = this.net.sentChars;
    const now = this.clock();
    // steps sent and not yet answered: the way there and back, and the wait in the server's queue
    const answer = Math.max(0, this.seq - 1 - snap.ack) / 60;
    if (typeof snap.lead === 'number') this.pacing.heard(snap.lead, now, answer);
    else this.pacing.reset();
    line.answer = this.heardAt ? line.answer + (answer - line.answer) * 0.1 : answer;
    const gap = this.heardAt ? now - this.heardAt : 0;
    // the longest of the last few seconds
    if (gap >= line.gap || now - this.gapAt > 3) {
      line.gap = gap;
      this.gapAt = now;
    }
    this.heardAt = now;
  }

  private onSnapshot(snap: Snapshot): void {
    const g = this.g;
    const s = this.me;
    this.heard(snap);
    const before = s.player.vehicle;
    const hero = s.player;
    this.mirror.apply(snap, this.clock());
    const p = s.player;
    const told = this.mirror.vehicle(snap.me.body[8]);
    // got in or out, or a new hero: no glide from what was shown
    if (!this.ready || hero !== p || before !== told) this.jumped = true;
    p.vehicle = told;
    // what the server took away is gone here too (nothing else sweeps this game)
    if (g.vehicles.some((v) => !v.alive)) g.vehicles = g.vehicles.filter((v) => v.alive);
    if (g.npcs.some((n) => !n.alive)) g.npcs = g.npcs.filter((n) => n.alive);

    // the next step goes back to it and plays on from there (`step`): only the newest counts
    this.told = snap;

    // a knock felt here as it happened is not heard again; one not seen coming is heard, and felt when it is this player's
    const cues = snap.cues.filter((c) => {
      if (c[0] !== 'crash') return true;
      const [, k = 0, x = NaN, y = NaN] = c;
      if (this.prediction.felt(x, y, snap.ack)) return false;
      const mine = p.vehicle;
      if (mine && Math.hypot(x - mine.x, y - mine.y) < Math.max(mine.halfL, mine.halfW) + 2 * M) s.camera.addTrauma(k * 0.55);
      // thrown off a motorbike by it: felt as hard
      else if (!mine && p.fling && Math.hypot(x - p.x, y - p.y) < 6 * M) s.camera.addTrauma(Math.max(0.7, k * 0.55));
      return true;
    });
    playCues(s.audio, cues);
    for (const [x, y, r, level] of snap.booms) g.fx.on(level ?? 0).explosionFx(x, y, r);
    for (const [text, x, y, color, size] of snap.pops) g.fx.popup(text, x, y, color, size);
    this.ready = true;
    s.session.hold = false;
    this.onReady?.();
    this.onReady = null;
  }
}

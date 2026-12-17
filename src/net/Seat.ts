import { InputManager } from '../core/InputManager';
import type { Action } from '../core/InputManager';
import { parseSave } from '../core/SaveSystem';
import { clamp } from '../core/math';
import { NET } from '../data/net';
import { LOOK_PITCH_LIMIT } from '../data/views';
import type { Game } from '../Game';
import { isIntent, playIntent } from '../game/Intents';
import type { Slot } from '../game/Slot';
import type { Intent } from '../game/Intents';
import type { ClientMsg, Snapshot, StepCmd } from './protocol';
import { Snapshots } from './snapshot';
import type { WorldNews } from './snapshot';
import { SoundCues } from './SoundCues';

/** The held commands a player's steps may carry (edges travel as intents). */
const HELD: readonly Action[] = ['up', 'down', 'left', 'right', 'action', 'run'];
const IS_HELD = new Set<string>(HELD);
/** Control characters, invisible marks and the ones that turn text around. */
const UNPRINTABLE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g;

/** A name as it will float over a hero: printable, one line, not too long; '' if nothing is left. */
export function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const s = raw.replace(UNPRINTABLE, '').replace(/\s+/g, ' ').trim();
  return [...s].slice(0, NET.nameMax).join('').trim();
}

/** `name`, or `name 2`, `name 3`… when someone has it already. */
export function freeName(name: string, taken: Set<string>): string {
  let out = name;
  for (let i = 2; taken.has(out.toLowerCase()); i++) out = `${name} ${i}`;
  return out;
}

/** The same keys held and the same stick (where the player looks may differ: the newest look is taken). */
function sameKeys(a: StepCmd, b: StepCmd): boolean {
  if (!Array.isArray(a.held) || !Array.isArray(b.held) || a.held.length !== b.held.length) return false;
  for (const k of a.held) if (!b.held.includes(k)) return false;
  const [ax, ay] = Array.isArray(a.stick) ? a.stick : [0, 0],
    [bx, by] = Array.isArray(b.stick) ? b.stick : [0, 0];
  return Math.abs(ax - bx) < 0.05 && Math.abs(ay - by) < 0.05;
}

/**
 * How a player's line has kept up, counted in steps of the world since `Seat.takeStats`: for
 * the server's log, nothing in the game reads it.
 */
export interface SeatStats {
  /** Steps played with a step of the player's commands. */
  played: number;
  /** Steps with none waiting: the server went on with the keys last held. */
  starved: number;
  /** Steps of commands thrown away because too many waited (a line or a server that stalled). */
  dropped: number;
  /** Steps of commands let go by to keep the queue short (`drain`). */
  skipped: number;
  /** The fewest and the most that waited before a step. */
  fewest: number;
  most: number;
}
const noStats = (): SeatStats => ({ played: 0, starved: 0, dropped: 0, skipped: 0, fewest: Infinity, most: 0 });

/**
 * One player's place at the game server: their slot in the shared world, the commands
 * they sent and the server has yet to play (one per fixed step, in order, so their car
 * moves on the server as it moved in their browser), and what they were last told.
 * Knows nothing of sockets: the server (`server/sharedWorld.ts`) and the tests feed it.
 */
export class Seat {
  slot: Slot | null = null;
  readonly sound = new SoundCues();
  private readonly snaps = new Snapshots();
  private readonly input = new InputManager(null);
  private queue: { seq: number; cmd: StepCmd }[] = [];
  /** What the player did, each played just before the step it happened before (so where it happened). */
  private intents: { at: number; it: Intent }[] = [];
  /** When the last waypoint was set or cleared (each one plans a route). */
  private lastWaypoint = -Infinity;
  /** The last step of commands played: told back in every snapshot (`ack`). */
  private ack = 0;
  /** Steps since a command came: a page that went quiet (hidden, the line lost) lets go of its keys. */
  private starved = 0;
  /** This seat paused its player for going quiet (and will un-pause them). */
  private quiet = false;
  /** The fewest commands left waiting after a step, over the steps counted in `watched`. */
  private fewest = Infinity;
  private watched = 0;
  private stats = noStats();

  /** How the line kept up since this was last asked. */
  takeStats(): SeatStats {
    const out = this.stats;
    if (out.fewest === Infinity) out.fewest = 0;
    this.stats = noStats();
    return out;
  }

  /** Steps of commands waiting to be played: input the player has given and not yet seen answered. */
  get waiting(): number {
    return this.queue.length;
  }

  /** A message from the player's browser. 'refused' when the world cannot take them. */
  receive(g: Game, msg: ClientMsg, taken: Set<string>): 'joined' | 'refused' | 'name' | null {
    // anything can come over the line: take only what has the shape of a message
    if (!msg || typeof msg !== 'object') return null;
    if (msg.t === 'join') {
      if (this.slot) return null;
      const name = cleanName(msg.name);
      if (!name) return 'name';
      if (g.slots.length >= NET.maxPlayers) return 'refused';
      const s = g.addSlot({ input: this.input, audio: this.sound, name: freeName(name, taken) });
      const save = parseSave(msg.save);
      if (save) s.session.restore(save);
      s.state = 'playing';
      this.slot = s;
      return 'joined';
    }
    if (msg.t !== 'cmd' || !this.slot) return null;
    if (!Number.isInteger(msg.seq) || !Array.isArray(msg.steps) || msg.steps.length > 60) return null;
    msg.steps.forEach((cmd, i) => {
      if (cmd && typeof cmd === 'object') this.queue.push({ seq: msg.seq + i, cmd });
    });
    // a line that lags lets commands pile up: keep only the freshest
    if (this.queue.length > NET.commandQueue) {
      this.stats.dropped += this.queue.length - NET.commandQueue;
      this.queue.splice(0, this.queue.length - NET.commandQueue);
    }
    if (Array.isArray(msg.intents)) {
      for (const pair of msg.intents.slice(0, 8)) {
        if (!Array.isArray(pair) || !Number.isFinite(pair[0]) || !isIntent(pair[1])) continue;
        this.intents.push({ at: pair[0], it: pair[1] });
      }
      if (this.intents.length > 16) this.intents.splice(0, this.intents.length - 16);
    }
    return null;
  }

  /** Before each step of the world: play this player's next step of commands (or hold the last). */
  beforeStep(): void {
    const s = this.slot;
    const st = this.stats;
    st.most = Math.max(st.most, this.queue.length);
    st.fewest = Math.min(st.fewest, this.queue.length);
    let next = this.queue.shift();
    if (!s) return;
    if (next) next = this.drain(s, next);
    if (next) st.played++;
    else st.starved++;
    if (!next) {
      // nothing to tie what was done to: play it now
      this.play(s, Infinity);
      if (++this.starved === 15) {
        for (const a of HELD) this.input.hold(a, false);
        this.input.stick.x = this.input.stick.y = 0;
        // out of the action until the page speaks again: the hero stands, the car stops
        if (s.state === 'playing') {
          s.state = 'paused';
          this.quiet = true;
        }
      }
      return;
    }
    this.starved = 0;
    if (this.quiet) {
      this.quiet = false;
      if (s.state === 'paused') s.state = 'playing';
    }
    const { cmd } = next;
    this.ack = next.seq;
    this.play(s, next.seq);
    const held = new Set(Array.isArray(cmd.held) ? cmd.held.filter((a) => IS_HELD.has(a)) : []);
    for (const a of HELD) this.input.hold(a, held.has(a));
    const [sx, sy] = Array.isArray(cmd.stick) ? cmd.stick : [0, 0];
    this.input.stick.x = Number.isFinite(sx) ? clamp(sx, -1, 1) : 0;
    this.input.stick.y = Number.isFinite(sy) ? clamp(sy, -1, 1) : 0;
    const [yaw, pitch, ax, ay] = Array.isArray(cmd.look) ? cmd.look : [];
    const p = s.player;
    if (Number.isFinite(yaw)) p.lookYaw = yaw!;
    if (Number.isFinite(pitch)) p.lookPitch = clamp(pitch!, -LOOK_PITCH_LIMIT, LOOK_PITCH_LIMIT);
    if (Number.isFinite(ax) && Number.isFinite(ay)) {
      p.aimX = ax!;
      p.aimY = ay!;
    }
  }

  /**
   * The queue is kept short. A browser sends one step of commands a step and one is
   * played a step, so what a stall leaves waiting would wait for good, and each waiting
   * step is input felt a step later. When more than `NET.commandTarget` have been left
   * waiting through every one of `NET.commandDrain` steps (a pile, not the bunches an
   * uneven line or a slow page sends), `next` is let go by for the one after it, if that
   * one holds the same keys and neither step carries a one-off action. A jump needs
   * every step through landing, or a second jump can arrive while still in the air.
   */
  private drain(s: Slot, next: { seq: number; cmd: StepCmd }): { seq: number; cmd: StepCmd } {
    this.fewest = Math.min(this.fewest, this.queue.length);
    if (++this.watched < NET.commandDrain) return next;
    const after = this.queue[0];
    if (this.fewest <= NET.commandTarget || !after) {
      this.fewest = Infinity;
      this.watched = 0;
      return next;
    }
    if (s.player.airborne || (this.intents.length && this.intents[0]!.at <= after.seq)) return next;
    if (!sameKeys(next.cmd, after.cmd)) return next;
    this.fewest = Infinity;
    this.watched = 0;
    this.queue.shift();
    this.stats.skipped++;
    return after;
  }

  /** Play what the player did before step `upTo`. */
  private play(s: Slot, upTo: number): void {
    while (this.intents.length && this.intents[0]!.at <= upTo) {
      const { it } = this.intents.shift()!;
      if (it.do === 'waypoint') {
        if (s.g.time - this.lastWaypoint < 0.25) continue;
        this.lastWaypoint = s.g.time;
      }
      playIntent(s, it);
    }
  }

  /** After each step: presses are once (as in the browser, where a frame clears them). */
  afterStep(): void {
    this.input.endFrame();
  }

  snapshot(g: Game, news: WorldNews): Snapshot | null {
    return this.slot ? this.snaps.build(g, this.slot, this.ack, news, this.sound.take()) : null;
  }

  leave(g: Game): void {
    if (this.slot) g.removeSlot(this.slot);
    this.slot = null;
  }
}

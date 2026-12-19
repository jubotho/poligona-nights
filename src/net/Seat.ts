import { InputManager } from '../core/InputManager';
import { parseSave } from '../core/SaveSystem';
import type { SaveData } from '../core/SaveSystem';
import { clamp } from '../core/math';
import { NET } from '../data/net';
import { LOOK_PITCH_LIMIT } from '../data/views';
import type { Game } from '../Game';
import { isIntent, playIntent } from '../game/Intents';
import type { Slot } from '../game/Slot';
import type { Intent } from '../game/Intents';
import { HELD } from './protocol';
import type { ClientMsg, Snapshot, StepCmd } from './protocol';
import { Snapshots } from './snapshot';
import type { WorldNews } from './snapshot';
import { SoundCues } from './SoundCues';

/** The held commands a player's steps may carry (edges travel as intents). */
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
  /** Steps played with the player's own step of commands. */
  played: number;
  /** Steps whose commands had not come: the server went on with the keys it had. */
  starved: number;
  /** Steps of commands that came after their step, and how many of them held other keys than were played. */
  late: number;
  changed: number;
  /** Steps of commands thrown away because the browser ran too far ahead (a server that stalled). */
  dropped: number;
  /** Times the player's steps were tied to the world's anew: too far behind (a page that stalled). */
  retied: number;
  /** How early the player's steps were before a step, at worst and at best (1: just in time; 0 or less: late). */
  fewest: number;
  most: number;
}
const noStats = (): SeatStats => ({ played: 0, starved: 0, late: 0, changed: 0, dropped: 0, retied: 0, fewest: Infinity, most: -Infinity });

/**
 * One player's place at the game server: their slot in the shared world, the commands
 * they sent and the server has yet to play, and what they were last told. Knows nothing
 * of sockets: the server (`server/sharedWorld.ts`) and the tests feed it.
 *
 * The player's steps are tied to the world's: once their first step of commands has come,
 * every step of the world plays the next of theirs (`ack`), whether it has come or not.
 * One that comes after its step is not played late (that would move every step after it
 * too, which the player sees as their car put right, twice): the server went on with the
 * keys it had, usually the very same, and takes the newest keys from the late one. How
 * early the steps come is told back (`Snapshot.lead`), and the browser keeps its pace by
 * it (`net/Pacing.ts`).
 */
export class Seat {
  slot: Slot | null = null;
  readonly sound = new SoundCues();
  private readonly snaps = new Snapshots();
  /** The player's keys, as they send them; made again at their join, for the device they play on. */
  private input = new InputManager(null);
  /** Steps of commands that came before their step, in order. */
  private queue: { seq: number; cmd: StepCmd }[] = [];
  /** The player's steps are tied to the world's (not before their first comes, nor while they are quiet). */
  private tied = false;
  /** The newest step of commands that has come, and the keys the server holds for the player. */
  private newest = 0;
  private keys: StepCmd | null = null;
  /** A step of commands came since the last step of the world. */
  private heard = false;
  /** How early the player's steps were at worst, since the last snapshot. */
  private lead = Infinity;
  /** Steps in a row at which the newest step that had come was far behind the world's. */
  private behind = 0;
  /** What the player did, each played just before the step it happened before (so where it happened). */
  private intents: { at: number; it: Intent }[] = [];
  /** When the last waypoint was set or cleared (each one plans a route). */
  private lastWaypoint = -Infinity;
  /** The player's step the world last played: told back in every snapshot (`ack`). */
  private ack = 0;
  /** Steps since a command came: a page that went quiet (hidden, the line lost) lets go of its keys. */
  private silent = 0;
  /** This seat paused its player for going quiet (and will un-pause them). */
  private quiet = false;
  private stats = noStats();

  /** How the line kept up since this was last asked. */
  takeStats(): SeatStats {
    const out = this.stats;
    if (out.fewest === Infinity) out.fewest = out.most = 0;
    this.stats = noStats();
    return out;
  }

  /** Steps of commands waiting to be played: input the player has given and not yet seen answered. */
  get waiting(): number {
    return this.queue.length;
  }

  /**
   * The player is let in as `name`, with `save`: what the game server keeps of them (none:
   * a new player, from nothing). 'refused' when the world cannot take them.
   */
  join(g: Game, name: string, save: SaveData | null, touch: boolean, taken: Set<string>): 'joined' | 'refused' | 'name' | null {
    if (this.slot) return null;
    const clean = cleanName(name);
    if (!clean) return 'name';
    if (g.slots.length >= NET.maxPlayers) return 'refused';
    this.input = new InputManager(null, touch);
    const s = g.addSlot({ input: this.input, audio: this.sound, name: freeName(clean, taken) });
    const kept = parseSave(save);
    if (kept) s.session.restore(kept);
    s.state = 'playing';
    this.slot = s;
    return 'joined';
  }

  /** A message from the player's browser, once they are in (joining is the server's: `join`). */
  receive(g: Game, msg: ClientMsg): null {
    // anything can come over the line: take only what has the shape of a message
    if (!msg || typeof msg !== 'object') return null;
    if (msg.t !== 'cmd' || !this.slot) return null;
    if (!Number.isInteger(msg.seq) || !Array.isArray(msg.steps) || msg.steps.length > 60) return null;
    const n = msg.steps.length;
    if (n) {
      this.heard = true;
      // their first word, or the first after going quiet: their steps are tied to the world's here
      if (!this.tied) this.tie(msg.seq - 1);
    }
    // how many steps late this message is: what was done in its late steps keeps its order and its spacing
    const lateBy = this.tied ? Math.max(0, this.ack + 1 - msg.seq) : 0;
    msg.steps.forEach((cmd, i) => {
      const seq = msg.seq + i;
      // only on from the newest that has come: nothing twice, nothing out of order
      if (!cmd || typeof cmd !== 'object' || seq <= this.newest) return;
      // no browser holds more keys than there are
      if (Array.isArray(cmd.held) && cmd.held.length > HELD.length) return;
      this.newest = seq;
      if (seq > this.ack) {
        this.queue.push({ seq, cmd });
        return;
      }
      // its step has been played, on the keys the server had: only what it holds now still counts
      this.stats.late++;
      if (this.keys && !sameKeys(cmd, this.keys)) this.stats.changed++;
      this.hold(cmd);
    });
    // a browser far ahead of the world: the oldest go, and its steps are tied on from there
    if (this.queue.length > NET.commandQueue) {
      const extra = this.queue.length - NET.commandQueue;
      this.stats.dropped += extra;
      this.queue.splice(0, extra);
      this.ack = this.queue[0]!.seq - 1;
      this.lead = Infinity;
    }
    if (Array.isArray(msg.intents)) {
      let floor = -Infinity;
      for (const pair of msg.intents.slice(0, 8)) {
        if (!Array.isArray(pair) || !Number.isFinite(pair[0]) || !isIntent(pair[1])) continue;
        // done in a step that came late: as much later; never before what was done before it
        const at = Math.max(floor, pair[0] <= this.ack ? pair[0] + lateBy : pair[0]);
        floor = at;
        this.intents.push({ at, it: pair[1] });
      }
      if (this.intents.length > 16) this.intents.splice(0, this.intents.length - 16);
    }
    return null;
  }

  /** The player's steps are tied to the world's so that the next step plays theirs after `ack`. */
  private tie(ack: number): void {
    this.queue.length = 0;
    this.ack = ack;
    this.newest = ack;
    this.tied = true;
    this.behind = 0;
    // what was told of the old tie says nothing of this one
    this.lead = Infinity;
  }

  /** Before each step of the world: the player's next step of commands, or the keys the server has. */
  beforeStep(): void {
    const s = this.slot;
    if (!s) return;
    const st = this.stats;
    const heard = this.heard;
    this.heard = false;
    if (heard && this.quiet) {
      this.quiet = false;
      if (s.state === 'paused') s.state = 'playing';
    }
    if (!this.tied) {
      // nothing to tie what was done to: play it now
      this.play(s, Infinity);
      if (heard) this.silent = 0;
      else if (++this.silent === 15) this.goQuiet(s);
      return;
    }
    // A page far behind the world (it lost steps: a long frame) would wait seconds to catch up: its
    // steps are tied anew where they now are. Judged at a step, of the newest that has come, and
    // only when it stays so: a bunch held up on the line comes all at once and is not behind.
    if (heard) this.behind = this.newest <= this.ack - NET.commandBehind ? this.behind + 1 : 0;
    if (this.behind >= 3) {
      st.retied++;
      // the newest that has come is the step now played (its keys are held already); the next is the player's next
      const newest = this.newest;
      this.tie(newest - 1);
      this.newest = newest;
    }
    const lead = Math.max(-60, Math.min(60, this.newest - this.ack));
    st.most = Math.max(st.most, lead);
    st.fewest = Math.min(st.fewest, lead);
    this.lead = Math.min(this.lead, lead);
    const seq = ++this.ack;
    this.play(s, seq);
    while (this.queue.length && this.queue[0]!.seq < seq) this.queue.shift();
    const next = this.queue[0]?.seq === seq ? this.queue.shift()! : null;
    if (next) {
      st.played++;
      this.hold(next.cmd);
    } else st.starved++;
    // steps with nothing from the page, neither come nor waiting
    if (heard || next) this.silent = 0;
    else if (++this.silent === 15) this.goQuiet(s);
  }

  /** A page that went quiet (hidden, the line lost) lets go of its keys, and its steps of the world's. */
  private goQuiet(s: Slot): void {
    for (const a of HELD) this.input.hold(a, false);
    this.input.stick.x = this.input.stick.y = 0;
    this.keys = null;
    // out of the action until the page speaks again: the hero stands, the car stops
    if (s.state === 'playing') {
      s.state = 'paused';
      this.quiet = true;
    }
    // and its steps are tied to the world's again where they are when it does
    this.tied = false;
    this.queue.length = 0;
  }

  /** The keys, the stick and the look of a step of commands become what the player holds. */
  private hold(cmd: StepCmd): void {
    const s = this.slot;
    if (!s) return;
    this.keys = cmd;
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
    if (!this.slot) return null;
    const lead = this.lead;
    this.lead = Infinity;
    return this.snaps.build(g, this.slot, this.ack, Number.isFinite(lead) ? lead : null, news, this.sound.take());
  }

  leave(g: Game): void {
    if (this.slot) g.removeSlot(this.slot);
    this.slot = null;
  }
}

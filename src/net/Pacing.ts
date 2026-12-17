import { NET } from '../data/net';

/**
 * How fast this browser steps, against the wall. The server plays one step of the
 * player's commands for each step of the world, so the browser must stay a little ahead
 * of it: its commands should reach the server just before their step. Two clocks never
 * run alike, a page drops steps when a frame takes long, and a line is uneven; so the
 * server tells how early the steps came (`Snapshot.lead`), and the browser runs its own
 * steps a little faster or slower until that is as it should be (`NET.pace`). Nothing
 * else changes: every step is still 1/60 s of the game.
 */
export class Pacing {
  /** Steps still to gain on the server (to lose, when negative). */
  private owed = 0;
  /** The least lead told since `since` (s; -1: not looking yet). Nothing counts before `from`. */
  private least = Infinity;
  private since = -1;
  private from = 0;
  /** Seconds to wait once what is owed is made up: until the server's word tells of it. */
  private wait = 0;
  /** Snapshots in a row that told of steps clearly late. */
  private behind = 0;

  /** The server tells nothing of the steps (they are not tied to the world's: a page that was away): start afresh. */
  reset(): void {
    this.owed = 0;
    this.since = -1;
    this.behind = 0;
  }

  /** The steps this browser is making up for now (0: it runs as the wall does). */
  get owes(): number {
    return this.owed;
  }

  /**
   * A snapshot came at `now` (s) and told `lead`: how early the player's steps were at
   * worst (1: the next one was there when its step came; 0 or less: late). `answer`:
   * seconds from a step sent to its answer, now.
   */
  heard(lead: number, now: number, answer: number): void {
    const P = NET.pace;
    // what is told while the pace changes, and of steps sent before it had, says nothing new
    if (this.owed !== 0 || now < this.from) return;
    if (this.since < 0) {
      this.since = now;
      this.least = Infinity;
    }
    if (lead < this.least) this.least = lead;
    const low = NET.commandTarget;
    // clearly behind, snapshot after snapshot (a page that lost steps, not a message held up): no need to wait
    this.behind = lead <= low - P.urgent ? this.behind + 1 : 0;
    const urgent = this.behind >= P.urgentFor;
    if (!urgent && now - this.since < P.window) return;
    const least = urgent ? lead : this.least;
    this.behind = 0;
    if (least < low) this.owed = Math.min(low - least, urgent ? NET.commandBehind : P.most);
    else if (least > low + P.spare) this.owed = Math.max(low + P.spare - least, -NET.commandBehind);
    this.since = -1;
    this.wait = answer + P.settle;
  }

  /** `real` seconds went by on the wall, until `now`: the seconds of steps to run for them. */
  advance(real: number, now: number): number {
    if (this.owed === 0) return real;
    const most = real * NET.pace.rate * 60;
    const d = Math.sign(this.owed) * Math.min(Math.abs(this.owed), most);
    this.owed -= d;
    if (Math.abs(this.owed) < 1e-9) this.owed = 0;
    if (this.owed === 0) this.from = now + this.wait;
    return real + d / 60;
  }
}

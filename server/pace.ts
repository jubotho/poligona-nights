/**
 * How the shared world keeps time with the wall. The world steps 60 times a second; when
 * the server was held up (the collector, a heavy step, the machine), the steps it missed
 * are made up at once, so the world's clock stays the wall's and the players' commands
 * that came meanwhile are all played: a browser then sees a moment's stillness, not a
 * world that fell behind (which it could only show as a jump back). Only when more than
 * `CATCH_UP` seconds are owed, a server that cannot keep the pace at all, is the world's
 * time let go.
 */
export const STEP = 1 / 60;
/** The most that is made up (s). */
export const CATCH_UP = 0.25;
/** A tick steps no longer than this (ms) before the lines are heard again; what is still owed waits for the next tick. */
export const TICK_BUDGET_MS = 40;

export class Pace {
  /** The world's time owed (s). */
  private owed = 0;

  /** `real` seconds went by on the wall. */
  add(real: number): void {
    this.owed += Math.min(CATCH_UP, Math.max(0, real));
  }

  /** Is a step due? Then it is taken. */
  next(): boolean {
    if (this.owed < STEP) return false;
    this.owed -= STEP;
    return true;
  }

  /** The end of a tick: how many steps were let go because too much was owed. */
  settle(): number {
    if (this.owed <= CATCH_UP) return 0;
    const lost = Math.floor(this.owed / STEP);
    this.owed = 0;
    return lost;
  }

  /** Nobody plays: the world stands still and owes nothing. */
  reset(): void {
    this.owed = 0;
  }
}

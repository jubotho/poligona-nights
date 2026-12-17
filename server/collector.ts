/**
 * When the server's memory is collected in full. The whole city is over a gigabyte of
 * small objects, and a full collection walks them all: on the machine's two cores the
 * world stands still for about half a second, which every player sees as a jump. So:
 *
 * - Node is started with `NODE_FLAGS` (on the machine: server/deploy/deploy.sh; here:
 *   `npm run server`). Left to itself V8 collects in full "to give memory back" when
 *   little memory is asked for (its memory reducer), which is exactly a world that steps
 *   without leaving garbage: every minute or two of play. And the V8 of the machine's node
 *   lets the old memory grow by only a twentieth before it collects again (60 MB over a
 *   gigabyte: every three or four minutes of six people playing); it is told to let it
 *   double. The server's memory is its own (`heapMb` of the site): there is nobody to give
 *   it back to, and room to grow. Both switches work only on node's command line (not in
 *   NODE_OPTIONS, not set once running).
 * - The full collection is run by us when nobody plays: once the world is ready, and each
 *   time the last player has left. What a session left behind is gone before the next.
 *
 * V8 still collects in full by itself in two cases, so neither may come about in play:
 * the old memory reaching its limit (twice what the last full collection left, by the
 * switch: a step must leave little behind, `npm run loadtest -- --garbage F`), and 64 MB more of
 * memory outside its heap, which is buffers that outlived the young generation (`outside`
 * in the log's line: it must stand still while people play; the sockets' compression
 * once filled it by a megabyte a second, server/main.ts).
 */
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

/** Nobody has played for this long (s): the time to collect. */
const EMPTY_FOR = 5;

/**
 * What node must be started with: no collections to give memory back, and the old memory
 * may double before V8 collects it (how much it lets it grow by itself differs from one
 * node to the next: measure on the machine's, not on a newer one).
 */
export const NODE_FLAGS = ['--no-memory-reducer', '--heap-growing-percent=100'];

/** Those of `NODE_FLAGS` this server was started without. */
export function missingFlags(): string[] {
  return NODE_FLAGS.filter((f) => !process.execArgv.includes(f));
}

let gc: (() => void) | undefined;

/** A full collection, now. Says how long it took (ms) and what it freed (MB). */
export function collectNow(): { ms: number; freedMb: number } {
  if (!gc) {
    // the collector's own function, without starting node with a switch
    setFlagsFromString('--expose-gc');
    gc = runInNewContext('gc') as () => void;
  }
  const before = process.memoryUsage().heapUsed;
  const at = performance.now();
  gc();
  return { ms: performance.now() - at, freedMb: (before - process.memoryUsage().heapUsed) / 2 ** 20 };
}

/** Collects once the world has been empty for a while after someone played. */
export class Collector {
  private played = false;
  private emptySince = 0;

  constructor(
    private readonly log: (line: string) => void = console.log,
    private readonly collect: () => { ms: number; freedMb: number } = collectNow,
  ) {}

  /** Every tick of the world: `players` play at `now` (ms). */
  tick(players: number, now: number): void {
    if (players > 0) {
      this.played = true;
      this.emptySince = 0;
      return;
    }
    if (!this.played) return;
    if (!this.emptySince) this.emptySince = now;
    if (now - this.emptySince < EMPTY_FOR * 1000) return;
    this.played = false;
    this.emptySince = 0;
    this.now('nobody plays');
  }

  now(why: string): void {
    const { ms, freedMb } = this.collect();
    this.log(`world: memory collected in full (${why}): ${Math.round(ms)} ms, ${Math.round(freedMb)} MB freed`);
  }
}

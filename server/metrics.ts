/**
 * What the shared world costs and how well it keeps its pace: one line in the server's log
 * every few seconds while anyone plays, a line at once for a step that took far too long,
 * and the last numbers in `/health`. Read on the machine with
 * `journalctl -u poligona@main | grep world:`.
 *
 * Only watches: the parts of a step are timed from outside (`watchGame`), nothing in the
 * game knows it is measured. The load test (`scripts/loadtest/`) times the same parts.
 */
import { PerformanceObserver, constants, monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { Npc } from '../src/entities/Npc';
import type { Game } from '../src/Game';
import { Slot } from '../src/game/Slot';
import type { SeatStats } from '../src/net/Seat';
import { NavGraph } from '../src/world/NavGraph';

/** Milliseconds spent in each watched part since they were last taken. */
export class Parts {
  private cur = new Map<string, number>();

  /** Time every call of `obj[method]` under `label`. */
  wrap(obj: object, method: string, label: string): void {
    const o = obj as Record<string, (...a: unknown[]) => unknown>;
    const orig = o[method]!;
    const cur = (): Map<string, number> => this.cur;
    o[method] = function (this: unknown, ...a: unknown[]): unknown {
      const at = performance.now();
      try {
        return orig.apply(this, a);
      } finally {
        const m = cur();
        m.set(label, (m.get(label) ?? 0) + performance.now() - at);
      }
    };
  }

  take(): Map<string, number> {
    const out = this.cur;
    this.cur = new Map();
    return out;
  }
}

let watched: Parts | null = null;
/**
 * Times the parts of `g`'s step: its world systems, each player's side, the people, and
 * every route planned (`routes`: inside whichever part asked for it). One game a process.
 */
export function watchGame(g: Game): Parts {
  if (watched) return watched;
  const p = (watched = new Parts());
  p.wrap(g.traffic, 'update', 'traffic');
  p.wrap(g.physics, 'step', 'physics');
  p.wrap(g.carDamage, 'update', 'carDamage');
  p.wrap(g.peds, 'update', 'peds');
  for (const m of ['drive', 'move', 'update', 'present']) p.wrap(Slot.prototype, m, `slot.${m}`);
  p.wrap(Npc.prototype, 'update', 'people');
  // routes: those found in one go (a pursuit's, people's) and the step's share of those looked for bit by bit
  p.wrap(NavGraph.prototype, 'findPath', 'routes');
  p.wrap(g.routes, 'ask', 'routes');
  p.wrap(g.routes, 'update', 'routes');
  return p;
}

const ms = (x: number): string => (x >= 10 ? x.toFixed(0) : x.toFixed(2));

/** A step this long (ms) is told at once, with its parts: several steps of the world were lost to it. */
const SLOW_STEP = 40;

/** One player's line, as the server sees it. */
export interface SeatReport {
  name: string;
  /** The round trip of the server's last ping (ms), -1 before the first answer. */
  rtt: number;
  /** Snapshots written and not yet taken by the line (bytes), the most seen. */
  backlog: number;
  stats: SeatStats;
}

interface Window {
  steps: number[];
  /** Steps of the world's time let go because the server fell too far behind. */
  lost: number;
  /** The longest a tick came after it was due (ms). */
  late: number;
  snaps: number;
  snapMs: number;
  snapBytes: number;
  http: number;
  httpBytes: number;
  gc: number;
  gcMajor: number;
  gcMs: number;
  gcMax: number;
  parts: Map<string, number>;
}

const fresh = (): Window => ({ steps: [], lost: 0, late: 0, snaps: 0, snapMs: 0, snapBytes: 0, http: 0, httpBytes: 0, gc: 0, gcMajor: 0, gcMs: 0, gcMax: 0, parts: new Map() });

export class Metrics {
  private w = fresh();
  private since = performance.now();
  private cpu = process.cpuUsage();
  private elu = performance.eventLoopUtilization();
  private readonly loop = monitorEventLoopDelay({ resolution: 10 });
  private lastSlow = 0;
  private lastSlowMs = 0;
  /** The last window's numbers, for `/health`. */
  last: Record<string, number> = {};

  constructor(
    private readonly game: Game,
    private readonly parts: Parts,
    /** Seconds between lines. */
    private readonly every = 10,
    private readonly log: (line: string) => void = console.log,
  ) {
    this.loop.enable();
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        this.w.gc++;
        this.w.gcMs += e.duration;
        this.w.gcMax = Math.max(this.w.gcMax, e.duration);
        const major = (e as unknown as { detail?: { kind?: number } }).detail?.kind === constants.NODE_PERFORMANCE_GC_MAJOR;
        if (major) this.w.gcMajor++;
        // told at once, like a slow step: this is the world standing still
        if (e.duration >= SLOW_STEP && this.game.slots.length) this.log(`world: the collector stopped everything for ${ms(e.duration)}ms (${major ? 'a full collection' : 'a small one'})`);
      }
    }).observe({ entryTypes: ['gc'] });
  }

  /** A tick of the world's timer came `late` ms after it was due. */
  tick(late: number): void {
    if (late > this.w.late) this.w.late = late;
  }

  /** A step of the world took `took` ms. */
  step(took: number): void {
    this.w.steps.push(took);
    const parts = this.parts.take();
    for (const [k, v] of parts) this.w.parts.set(k, (this.w.parts.get(k) ?? 0) + v);
    if (took < SLOW_STEP) return;
    // at most one a second, but never a worse one hidden behind a lesser
    const now = performance.now();
    if (now - this.lastSlow < 1000 && took <= this.lastSlowMs) return;
    this.lastSlow = now;
    this.lastSlowMs = took;
    const what = [...parts].filter(([, v]) => v > 2).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${ms(v)}`);
    this.log(`world: slow step ${ms(took)}ms (${what.join(', ') || 'none of the watched parts: the collector, or the machine'})`);
  }

  /** `steps` of the world's time were let go: the server could not catch up. */
  lost(steps: number): void {
    this.w.lost += steps;
  }

  /** Snapshots for everyone took `took` ms to build and were `bytes` long. */
  snapshots(n: number, took: number, bytes: number): void {
    this.w.snaps += n;
    this.w.snapMs += took;
    this.w.snapBytes += bytes;
  }

  /** A request answered (tiles, map cells, places), `bytes` long; or `requests` of them, by the files' process. */
  http(bytes: number, requests = 1): void {
    this.w.http += requests;
    this.w.httpBytes += bytes;
  }

  /** Each tick: writes the line when it is due. `seats` is asked only then (and resets their counts). */
  report(seats: () => SeatReport[]): void {
    const now = performance.now();
    const span = (now - this.since) / 1000;
    if (span < this.every) return;
    const w = this.w;
    const cpu = process.cpuUsage(this.cpu);
    const elu = performance.eventLoopUtilization(this.elu);
    const steps = [...w.steps].sort((a, b) => a - b);
    const mean = steps.reduce((a, b) => a + b, 0) / Math.max(1, steps.length);
    const p99 = steps[Math.min(steps.length - 1, Math.floor(steps.length * 0.99))] ?? 0;
    const max = steps[steps.length - 1] ?? 0;
    const mem = process.memoryUsage();
    const heap = mem.heapUsed / 1e6;
    const g = this.game;
    this.last = {
      seconds: Math.round(span), players: g.slots.length, cars: g.vehicles.length, people: g.npcs.length,
      steps: steps.length, stepMean: +mean.toFixed(2), stepP99: +p99.toFixed(2), stepMax: +max.toFixed(1),
      slowSteps: steps.filter((s) => s > 1000 / 60).length, lostSteps: w.lost, tickLate: +w.late.toFixed(1),
      loopDelayMax: +(this.loop.max / 1e6).toFixed(1), busy: +elu.utilization.toFixed(3), cpu: +((cpu.user + cpu.system) / 1e6 / span).toFixed(3),
      gc: w.gc, gcMajor: w.gcMajor, gcMs: +w.gcMs.toFixed(1), gcMax: +w.gcMax.toFixed(1), heapMb: Math.round(heap),
      // memory outside V8's heap that it is told of (buffers, compression): 64 MB more of it since the last full collection asks for one
      outsideMb: +(mem.external / 1e6).toFixed(1), buffersMb: +(mem.arrayBuffers / 1e6).toFixed(1),
      snapshots: w.snaps, snapshotBytes: w.snapBytes, http: w.http, httpBytes: w.httpBytes,
    };
    // a world nobody played in this window has nothing to say
    if (steps.length) {
      const l = this.last;
      const parts = [...w.parts].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} ${ms(v)}`);
      const who = seats().map((s) => `${s.name}: rtt ${s.rtt < 0 ? '?' : Math.round(s.rtt)}ms, early ${s.stats.fewest}..${s.stats.most}, not in time ${s.stats.starved}, late ${s.stats.late} (${s.stats.changed} with other keys), dropped ${s.stats.dropped}, tied anew ${s.stats.retied}, backlog ${Math.round(s.backlog / 1024)}KB`);
      this.log(
        `world: ${l.seconds}s players=${l.players} cars=${l.cars} people=${l.people}` +
          ` | steps=${l.steps} mean=${ms(mean)}ms p99=${ms(p99)}ms max=${ms(max)}ms over17ms=${l.slowSteps} lost=${l.lostSteps}` +
          ` | tick late max=${ms(w.late)}ms loop delay max=${ms(this.loop.max / 1e6)}ms busy=${Math.round(elu.utilization * 100)}% cpu=${Math.round((l.cpu ?? 0) * 100)}%` +
          ` | gc=${l.gc} major=${l.gcMajor} ${ms(w.gcMs)}ms max=${ms(w.gcMax)}ms heap=${l.heapMb}MB outside=${l.outsideMb}MB (buffers ${l.buffersMb})` +
          ` | snaps=${w.snaps} ${ms(w.snapMs / Math.max(1, w.snaps))}ms each ${Math.round(w.snapBytes / 1024)}KB` +
          ` | http=${w.http} ${(w.httpBytes / 1e6).toFixed(1)}MB` +
          ` | parts(ms): ${parts.join(', ')}` +
          ` | ${who.join('; ')}`,
      );
    } else seats();
    this.w = fresh();
    this.since = now;
    this.cpu = process.cpuUsage();
    this.elu = performance.eventLoopUtilization();
    this.loop.reset();
  }
}

import type * as THREE from 'three';
import { DIAG, type RequestKind } from '../data/diagnostics';
import type { UiState } from '../game/types';
import { GpuTimer } from './three/gpuTimer';

const KEY = 'poligona.diag';

/** Google's tiles as the panel shows them (`GoogleTiles3D.diag`): counts since the page opened. */
export interface TileDiag {
  tiles: number;
  bytes: number;
  maxBytes: number;
  asked: number;
  again: number;
  loading: number;
  parsing: number;
  coarser: number;
}

/** One reading of the panel: the last `DIAG.every` seconds; null where the browser does not tell. */
export interface DiagReading {
  fps: number;
  frameMs: number;
  worstMs: number;
  /** The main thread: busy part of the time, and per frame the game's steps and the drawing (ms). */
  busy: number;
  simMs: number;
  drawMs: number;
  stalls: { n: number; ms: number } | null;
  pressure: string | null;
  gpu: { busy: number; ms: number } | null;
  draws: { calls: number; triangles: number; geometries: number; textures: number };
  memory: { usedMb: number; limitMb: number } | null;
  deviceGb: number | null;
  tiles: { n: number; mb: number; maxMb: number; coarser: number; asked: number; again: number; loading: number; parsing: number } | null;
  tileCache: { hits: number; misses: number; kb: number } | null;
  /** A second: every request, those that went over the network and what they brought, the busiest kinds. */
  requests: { n: number; net: number; kb: number; kinds: [RequestKind, number][] };
  link: { type: string | null; mbps: number | null; rtt: number | null } | null;
  server: { answerMs: number; gapMs: number; downKb: number; upKb: number } | null;
}

/** What only some browsers have (Chrome): the heap, the connection, the CPU's load. */
interface Navigator2 {
  connection?: { effectiveType?: string; downlink?: number; rtt?: number };
  deviceMemory?: number;
}
interface PressureRecord {
  state: string;
}
interface PressureObserverLike {
  observe(source: 'cpu', options?: { sampleInterval?: number }): Promise<void>;
  disconnect(): void;
}
type PressureObserverCtor = new (cb: (records: PressureRecord[]) => void) => PressureObserverLike;

function kept(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false; // storage is off (private browsing): the panel starts hidden
  }
}

function keep(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    /* storage is off or full: the switch lasts this visit */
  }
}

const kindOf = (url: string): RequestKind => {
  let path = url;
  try {
    path = new URL(url, location.href).pathname;
  } catch {
    // a name that is no address: counted as other
  }
  for (const [kind, prefix] of DIAG.kinds) if (path.startsWith(prefix)) return kind;
  return 'other';
};

/**
 * The page measuring itself, for the diagnostics panel (`DIAG`): the frames, the main thread,
 * the GPU, the memory, the requests, the tiles, the line to the server. It measures only while
 * the panel is on (its observers are let go of when switched off), and touches nothing of the
 * game: it is the view's, as the quality governor is. The switch is kept in the browser.
 */
export class Diagnostics {
  /** The panel is shown. */
  on: boolean;
  /** The last reading; null until the first second has passed. */
  reading: DiagReading | null = null;
  private readonly gpu: GpuTimer | null;
  private since = 0;
  /** When the last frame was drawn (ms; 0: none yet since the panel was switched on). */
  private last = 0;
  private frames = 0;
  private frameSum = 0;
  private worst = 0;
  private sim = 0;
  private draw = 0;
  private stallN = 0;
  private stallMs = 0;
  private pressure: string | null = null;
  private requests = 0;
  private netRequests = 0;
  private netBytes = 0;
  private readonly kinds = new Map<RequestKind, number>();
  private observers: PerformanceObserver[] = [];
  private pressureObserver: PressureObserverLike | null = null;
  private longTasks = false;
  /** The tiles' worker's counts at the last reading, and the newest it told. */
  private swBefore: { hits: number; misses: number; bytes: number } | null = null;
  private swNow: { hits: number; misses: number; bytes: number } | null = null;
  private tilesBefore: { asked: number; again: number } | null = null;
  private lineBefore: { heard: number; sent: number } | null = null;

  constructor(gl: WebGLRenderingContext | WebGL2RenderingContext) {
    this.gpu = 'createQuery' in gl ? new GpuTimer(gl) : null;
    this.on = kept();
    if (this.on) this.start();
  }

  /**
   * Once a frame: the switch as the player left it (`UiState.diag`), told the first time a
   * player's state is seen and kept in the browser when it changes.
   */
  follow(ui: UiState): void {
    if (ui.diag === null) ui.diag = this.on;
    if (ui.diag === this.on) return;
    this.on = ui.diag;
    keep(this.on);
    if (this.on) this.start();
    else this.stop();
  }

  /** The game's steps of this frame took `ms` of the main thread. */
  stepped(ms: number): void {
    if (this.on) this.sim += ms;
  }

  /** Round the frame's 3D drawing: the GPU's timer. */
  gpuBegin(): void {
    if (this.on) this.gpu?.begin();
  }
  gpuEnd(): void {
    if (this.on) this.gpu?.end();
  }

  /**
   * After a frame is drawn (it took `drewMs` of the main thread): a new reading once
   * `DIAG.every` seconds have passed.
   */
  frame(now: number, drewMs: number, info: THREE.WebGLInfo, tiles: TileDiag | null, ui: UiState): void {
    if (!this.on) return;
    const dtMs = this.last > 0 ? now - this.last : 0;
    this.last = now;
    this.frames++;
    this.frameSum += dtMs;
    this.worst = Math.max(this.worst, dtMs);
    this.draw += drewMs;
    const span = now - this.since;
    if (span < DIAG.every * 1000) return;
    const s = span / 1000;
    const n = Math.max(1, this.frames);
    const gpu = this.gpu?.take();
    const nav = navigator as Navigator & Navigator2;
    const heap = (performance as Performance & { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
    const conn = nav.connection;
    const sw = this.swNow && this.swBefore ? this.swNow : null;
    const swFrom = this.swBefore;
    const line = ui.line;
    this.reading = {
      fps: this.frames / s,
      frameMs: this.frameSum / n,
      worstMs: this.worst,
      busy: Math.min(1, (this.sim + this.draw) / span),
      simMs: this.sim / n,
      drawMs: this.draw / n,
      stalls: this.longTasks ? { n: this.stallN, ms: this.stallMs } : null,
      pressure: this.pressure,
      gpu: gpu && gpu.frames > 0 ? { ms: gpu.ms / gpu.frames, busy: Math.min(1, (gpu.ms / gpu.frames) * (this.frames / span)) } : null,
      draws: { calls: info.render.calls, triangles: info.render.triangles, geometries: info.memory.geometries, textures: info.memory.textures },
      memory: heap ? { usedMb: heap.usedJSHeapSize / 1048576, limitMb: heap.jsHeapSizeLimit / 1048576 } : null,
      deviceGb: nav.deviceMemory ?? null,
      tiles: tiles
        ? {
            n: tiles.tiles,
            mb: tiles.bytes / 1048576,
            maxMb: tiles.maxBytes / 1048576,
            coarser: tiles.coarser,
            asked: Math.round((tiles.asked - (this.tilesBefore?.asked ?? tiles.asked)) / s),
            again: Math.round((tiles.again - (this.tilesBefore?.again ?? tiles.again)) / s),
            loading: tiles.loading,
            parsing: tiles.parsing,
          }
        : null,
      // a worker started again counts from nothing: then what it told is all since
      tileCache:
        sw && swFrom
          ? (() => {
              const from = sw.hits < swFrom.hits || sw.misses < swFrom.misses ? { hits: 0, misses: 0, bytes: 0 } : swFrom;
              return { hits: Math.round((sw.hits - from.hits) / s), misses: Math.round((sw.misses - from.misses) / s), kb: (sw.bytes - from.bytes) / 1024 / s };
            })()
          : null,
      requests: {
        n: Math.round(this.requests / s),
        net: Math.round(this.netRequests / s),
        kb: this.netBytes / 1024 / s,
        kinds: [...this.kinds].sort((a, b) => b[1] - a[1]).slice(0, DIAG.kindsShown).map(([k, v]) => [k, Math.round(v / s)]),
      },
      link: conn ? { type: conn.effectiveType ?? null, mbps: conn.downlink ?? null, rtt: conn.rtt ?? null } : null,
      server: line
        ? {
            answerMs: line.answer * 1000,
            gapMs: line.gap * 1000,
            downKb: this.lineBefore ? (line.heard - this.lineBefore.heard) / 1024 / s : 0,
            upKb: this.lineBefore ? (line.sent - this.lineBefore.sent) / 1024 / s : 0,
          }
        : null,
    };
    this.since = now;
    this.frames = this.frameSum = this.worst = this.sim = this.draw = 0;
    this.stallN = this.stallMs = 0;
    this.requests = this.netRequests = this.netBytes = 0;
    this.kinds.clear();
    this.tilesBefore = tiles ? { asked: tiles.asked, again: tiles.again } : null;
    this.lineBefore = line ? { heard: line.heard, sent: line.sent } : null;
    if (this.swNow) this.swBefore = this.swNow;
    this.askWorker();
  }

  private start(): void {
    this.since = performance.now();
    this.last = 0;
    this.reading = null;
    const types = PerformanceObserver.supportedEntryTypes ?? [];
    const watch = (type: string, f: (list: PerformanceObserverEntryList) => void): void => {
      if (!types.includes(type)) return;
      const o = new PerformanceObserver(f);
      o.observe({ type, buffered: false });
      this.observers.push(o);
    };
    watch('resource', (list) => {
      for (const e of list.getEntries() as PerformanceResourceTiming[]) {
        const kind = kindOf(e.name);
        this.requests++;
        this.kinds.set(kind, (this.kinds.get(kind) ?? 0) + 1);
        // nothing came over the network for what a cache answered; the tiles' worker counts its own
        if (e.transferSize > 0 && !(kind === 'tiles' && e.workerStart > 0)) {
          this.netRequests++;
          this.netBytes += e.transferSize;
        }
      }
    });
    this.longTasks = types.includes('longtask');
    watch('longtask', (list) => {
      for (const e of list.getEntries()) {
        this.stallN++;
        this.stallMs += e.duration;
      }
    });
    const Pressure = (globalThis as { PressureObserver?: PressureObserverCtor }).PressureObserver;
    if (Pressure) {
      try {
        const o = new Pressure((records) => (this.pressure = records[records.length - 1]?.state ?? this.pressure));
        o.observe('cpu', { sampleInterval: 1000 }).catch(() => (this.pressure = null));
        this.pressureObserver = o;
      } catch {
        this.pressureObserver = null;
      }
    }
    this.askWorker();
  }

  private stop(): void {
    for (const o of this.observers) o.disconnect();
    this.observers = [];
    this.pressureObserver?.disconnect();
    this.pressureObserver = null;
    this.pressure = null;
    this.gpu?.stop();
    this.swBefore = this.swNow = null;
    this.tilesBefore = this.lineBefore = null;
    this.reading = null;
  }

  /** The tiles' worker (public/google-tiles-sw.js) is asked for its counts; it answers on a port of its own. */
  private askWorker(): void {
    const worker = navigator.serviceWorker?.controller;
    if (!worker) return;
    const ch = new MessageChannel();
    ch.port1.onmessage = (e: MessageEvent<{ hits: number; misses: number; bytes: number }>) => {
      if (!this.on) return;
      this.swNow = e.data;
      this.swBefore ??= e.data;
    };
    worker.postMessage('diag', [ch.port2]);
  }
}

import type * as THREE from 'three';
import { DIAG, type RequestKind } from '../data/diagnostics';
import type { UiState } from '../game/types';
import { GpuTimer } from './three/gpuTimer';

const KEY = 'poligona.diag';

/** Google's tiles as the page measures them (`GoogleTiles3D.diag`): counts since the page opened. */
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

/** One reading: the last seconds of the page (a second for the panel, `DIAG.report.every` for the log); null where the browser does not tell. */
export interface DiagReading {
  /** How long it is over (s). */
  seconds: number;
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
  /** A second: every request, those that went over the network and what they brought, each kind's. */
  requests: { n: number; net: number; kb: number; kinds: Partial<Record<RequestKind, number>> };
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
type WorkerCounts = { hits: number; misses: number; bytes: number };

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

let origin: string | null = null;
/** A request's kind by its address; no URL is made (a storm of tiles is thousands a second). */
const kindOf = (url: string): RequestKind => {
  origin ??= location.origin;
  const path = url.startsWith(origin) ? url.slice(origin.length) : url;
  for (const [kind, prefix] of DIAG.kinds) if (path.startsWith(prefix)) return kind;
  return 'other';
};

/** What the frames and requests of one stretch of time came to, until its reading. */
class Span {
  since = performance.now();
  /** When its last frame was drawn (ms; 0: none yet). */
  last = 0;
  frames = 0;
  frameSum = 0;
  worst = 0;
  sim = 0;
  draw = 0;
  gpuMs = 0;
  gpuFrames = 0;
  stallN = 0;
  stallMs = 0;
  requests = 0;
  netRequests = 0;
  netBytes = 0;
  readonly kinds = new Map<RequestKind, number>();
  /** The counts the reading's rates are told from: at the last reading. */
  tilesBefore: { asked: number; again: number } | null = null;
  lineBefore: { heard: number; sent: number } | null = null;
  workerBefore: WorkerCounts | null = null;

  constructor(readonly seconds: number) {}

  due(now: number): boolean {
    return now - this.since >= this.seconds * 1000;
  }
}

/**
 * The page measuring itself (`DIAG`): the frames, the main thread, the GPU, the memory, the
 * requests, the tiles, the line to the server. It measures all the time, over two stretches:
 * a second for the panel (shown while `on`, the switch kept in the browser) and
 * `DIAG.report.every` seconds for the line every browser tells our server
 * (`render/DiagReport.ts`). It touches nothing of the game: it is the view's, as the quality
 * governor is.
 */
export class Diagnostics {
  /** The panel is shown. */
  on: boolean;
  /** The panel's last reading; null while it is hidden and until its first second has passed. */
  reading: DiagReading | null = null;
  private readonly gpu: GpuTimer | null;
  private readonly screen = new Span(DIAG.every);
  private readonly log = new Span(DIAG.report.every);
  private readonly spans = [this.screen, this.log];
  private pressure: string | null = null;
  private longTasks = false;
  /** The newest counts the tiles' worker told. */
  private worker: WorkerCounts | null = null;
  /** The page was hidden (another tab, a locked phone): no frames were drawn, so the stretches start again when it is back. */
  private away = false;

  constructor(gl: WebGLRenderingContext | WebGL2RenderingContext) {
    this.gpu = 'createQuery' in gl ? new GpuTimer(gl) : null;
    this.on = kept();
    this.watch();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.away = true;
    });
  }

  /** The GPU's timer is there (`EXT_disjoint_timer_query_webgl2`). */
  get gpuTimed(): boolean {
    return this.gpu?.available ?? false;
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
    this.reading = null;
  }

  /** The game's steps of this frame took `ms` of the main thread. */
  stepped(ms: number): void {
    for (const s of this.spans) s.sim += ms;
  }

  /** Round the frame's 3D drawing: the GPU's timer. */
  gpuBegin(): void {
    this.gpu?.begin();
  }
  gpuEnd(): void {
    this.gpu?.end();
  }

  /**
   * After a frame is drawn (it took `drewMs` of the main thread): the panel's reading once its
   * second has passed, and the log's reading, returned, once its seconds have.
   */
  frame(now: number, drewMs: number, info: THREE.WebGLInfo, tiles: TileDiag | null, ui: UiState): DiagReading | null {
    const gpu = this.gpu?.take();
    // back from hidden: the time away is no slow frame; its readings are thrown away, the next start from now
    if (this.away) {
      this.away = false;
      for (const s of this.spans) {
        this.read(s, now, info, tiles, ui);
        s.last = 0;
      }
      return null;
    }
    for (const s of this.spans) {
      const dtMs = s.last > 0 ? now - s.last : 0;
      s.last = now;
      s.frames++;
      s.frameSum += dtMs;
      s.worst = Math.max(s.worst, dtMs);
      s.draw += drewMs;
      if (gpu) {
        s.gpuMs += gpu.ms;
        s.gpuFrames += gpu.frames;
      }
    }
    if (this.screen.due(now)) {
      const r = this.read(this.screen, now, info, tiles, ui);
      this.reading = this.on ? r : null;
      this.askWorker();
    }
    return this.log.due(now) ? this.read(this.log, now, info, tiles, ui) : null;
  }

  /** The reading of a stretch, which then starts again. */
  private read(sp: Span, now: number, info: THREE.WebGLInfo, tiles: TileDiag | null, ui: UiState): DiagReading {
    const span = now - sp.since;
    const s = span / 1000;
    const n = Math.max(1, sp.frames);
    const nav = navigator as Navigator & Navigator2;
    const heap = (performance as Performance & { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
    const conn = nav.connection;
    const line = ui.line;
    const kinds: Partial<Record<RequestKind, number>> = {};
    for (const [k, v] of sp.kinds) kinds[k] = v / s;
    // a worker started again counts from nothing: then what it told is all since
    const w = this.worker;
    const before = sp.workerBefore;
    const wFrom = w && before ? (w.hits < before.hits || w.misses < before.misses ? { hits: 0, misses: 0, bytes: 0 } : before) : null;
    const reading: DiagReading = {
      seconds: s,
      fps: sp.frames / s,
      frameMs: sp.frameSum / n,
      worstMs: sp.worst,
      busy: Math.min(1, (sp.sim + sp.draw) / span),
      simMs: sp.sim / n,
      drawMs: sp.draw / n,
      stalls: this.longTasks ? { n: sp.stallN, ms: sp.stallMs } : null,
      pressure: this.pressure,
      gpu: sp.gpuFrames > 0 ? { ms: sp.gpuMs / sp.gpuFrames, busy: Math.min(1, (sp.gpuMs / sp.gpuFrames) * (sp.frames / span)) } : null,
      draws: { calls: info.render.calls, triangles: info.render.triangles, geometries: info.memory.geometries, textures: info.memory.textures },
      memory: heap ? { usedMb: heap.usedJSHeapSize / 1048576, limitMb: heap.jsHeapSizeLimit / 1048576 } : null,
      deviceGb: nav.deviceMemory ?? null,
      tiles: tiles
        ? {
            n: tiles.tiles,
            mb: tiles.bytes / 1048576,
            maxMb: tiles.maxBytes / 1048576,
            coarser: tiles.coarser,
            asked: (tiles.asked - (sp.tilesBefore?.asked ?? tiles.asked)) / s,
            again: (tiles.again - (sp.tilesBefore?.again ?? tiles.again)) / s,
            loading: tiles.loading,
            parsing: tiles.parsing,
          }
        : null,
      tileCache: w && wFrom ? { hits: (w.hits - wFrom.hits) / s, misses: (w.misses - wFrom.misses) / s, kb: (w.bytes - wFrom.bytes) / 1024 / s } : null,
      requests: { n: sp.requests / s, net: sp.netRequests / s, kb: sp.netBytes / 1024 / s, kinds },
      link: conn ? { type: conn.effectiveType ?? null, mbps: conn.downlink ?? null, rtt: conn.rtt ?? null } : null,
      server: line
        ? {
            answerMs: line.answer * 1000,
            gapMs: line.gap * 1000,
            downKb: sp.lineBefore ? (line.heard - sp.lineBefore.heard) / 1024 / s : 0,
            upKb: sp.lineBefore ? (line.sent - sp.lineBefore.sent) / 1024 / s : 0,
          }
        : null,
    };
    sp.since = now;
    sp.frames = sp.frameSum = sp.worst = sp.sim = sp.draw = sp.gpuMs = sp.gpuFrames = 0;
    sp.stallN = sp.stallMs = 0;
    sp.requests = sp.netRequests = sp.netBytes = 0;
    sp.kinds.clear();
    sp.tilesBefore = tiles ? { asked: tiles.asked, again: tiles.again } : null;
    sp.lineBefore = line ? { heard: line.heard, sent: line.sent } : null;
    sp.workerBefore = w;
    return reading;
  }

  /** The browser's own measures, watched for good: the requests, the long tasks, the CPU's load. */
  private watch(): void {
    const types = PerformanceObserver.supportedEntryTypes ?? [];
    const watch = (type: string, f: (list: PerformanceObserverEntryList) => void): void => {
      if (types.includes(type)) new PerformanceObserver(f).observe({ type, buffered: false });
    };
    watch('resource', (list) => {
      for (const e of list.getEntries() as PerformanceResourceTiming[]) {
        const kind = kindOf(e.name);
        // nothing came over the network for what a cache answered; the tiles' worker counts its own
        const net = e.transferSize > 0 && !(kind === 'tiles' && e.workerStart > 0);
        for (const s of this.spans) {
          s.requests++;
          s.kinds.set(kind, (s.kinds.get(kind) ?? 0) + 1);
          if (net) {
            s.netRequests++;
            s.netBytes += e.transferSize;
          }
        }
      }
    });
    this.longTasks = types.includes('longtask');
    watch('longtask', (list) => {
      for (const e of list.getEntries())
        for (const s of this.spans) {
          s.stallN++;
          s.stallMs += e.duration;
        }
    });
    const Pressure = (globalThis as { PressureObserver?: PressureObserverCtor }).PressureObserver;
    if (Pressure) {
      try {
        const o = new Pressure((records) => (this.pressure = records[records.length - 1]?.state ?? this.pressure));
        o.observe('cpu', { sampleInterval: 1000 }).catch(() => (this.pressure = null));
      } catch {
        this.pressure = null;
      }
    }
    this.askWorker();
  }

  /** The tiles' worker (public/google-tiles-sw.js) is asked for its counts; it answers on a port of its own. */
  private askWorker(): void {
    const worker = navigator.serviceWorker?.controller;
    if (!worker) return;
    const ch = new MessageChannel();
    ch.port1.onmessage = (e: MessageEvent<WorkerCounts>) => {
      this.worker = e.data;
      for (const s of this.spans) s.workerBefore ??= e.data;
      ch.port1.close();
    };
    worker.postMessage('diag', [ch.port2]);
  }
}

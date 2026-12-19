import { DEVICE } from '../core/Device';
import { M } from '../core/math';
import { DIAG } from '../data/diagnostics';
import type { Slot } from '../game/Slot';
import type { DiagReading } from './Diagnostics';

/** What a device tells of itself: a short word, number or yes/no a name. */
type Facts = Record<string, string | number | boolean | null>;

/** Chrome's own account of the device (User-Agent Client Hints): a phone's model, the system's version. */
interface UaData {
  mobile?: boolean;
  platform?: string;
  getHighEntropyValues?(hints: string[]): Promise<{ model?: string; platform?: string; platformVersion?: string; architecture?: string; fullVersionList?: { brand: string; version: string }[] }>;
}

const short = (s: unknown, n = 120): string | null => (typeof s === 'string' && s ? s.slice(0, n) : null);

/** The device, once: what its GPU is, its screen, cores, memory, language and time zone. */
function deviceFacts(gl: WebGLRenderingContext | WebGL2RenderingContext, gpuTimed: boolean): Facts {
  // the GPU by its own name where the browser tells it (Chrome, Safari), else the browser's word for it
  const named = gl.getExtension('WEBGL_debug_renderer_info');
  const nav = navigator as Navigator & { deviceMemory?: number; userAgentData?: UaData };
  return {
    kind: DEVICE,
    gpu: short(gl.getParameter(named ? named.UNMASKED_RENDERER_WEBGL : gl.RENDERER)),
    gpuVendor: short(gl.getParameter(named ? named.UNMASKED_VENDOR_WEBGL : gl.VENDOR), 60),
    webgl2: 'createQuery' in gl,
    gpuTimer: gpuTimed,
    cores: navigator.hardwareConcurrency ?? null,
    memGb: nav.deviceMemory ?? null,
    screen: `${screen.width}x${screen.height}`,
    dpr: window.devicePixelRatio || 1,
    touchPoints: navigator.maxTouchPoints ?? 0,
    mobile: nav.userAgentData?.mobile ?? null,
    os: short(nav.userAgentData?.platform, 40),
    lang: short(navigator.language, 20),
    tz: short(Intl.DateTimeFormat().resolvedOptions().timeZone, 40),
    installed: matchMedia('(display-mode: standalone)').matches,
  };
}

/** What only Chrome tells, and only when asked: the phone's model, the system's version, the browser's. */
async function moreFacts(): Promise<Facts> {
  const ua = (navigator as Navigator & { userAgentData?: UaData }).userAgentData;
  if (!ua?.getHighEntropyValues) return {};
  try {
    const h = await ua.getHighEntropyValues(['model', 'platformVersion', 'architecture', 'fullVersionList']);
    return {
      model: short(h.model, 60),
      osVersion: short(h.platformVersion, 30),
      arch: short(h.architecture, 20),
      browser: short((h.fullVersionList ?? []).filter((b) => !/not.a.brand/i.test(b.brand)).map((b) => `${b.brand} ${b.version}`).join(', '), 120),
    };
  } catch {
    return {};
  }
}

/** A reading's numbers as the log keeps them: two decimals are plenty. */
function rounded<T>(v: T): T {
  if (typeof v === 'number') return (Number.isFinite(v) ? Math.round(v * 100) / 100 : null) as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, rounded(x)])) as T;
  return v;
}

/**
 * What every browser tells our server of itself, every `DIAG.report.every` seconds: the
 * reading of those seconds (`Diagnostics`), the device, and the player (their name, where
 * they are, what they drive, the view's quality step). Our server adds who asked (the
 * address, the browser, the country and city the CDN tells: `server/diagLog.ts`) and writes
 * it to CloudWatch. One line of JSON, posted and forgotten: nothing waits for its answer.
 */
export class DiagReport {
  /** This page's own id: every line of one visit carries it. */
  private readonly session = typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : Math.random().toString(36).slice(2);
  private readonly opened = performance.now();
  private readonly device: Facts;
  private seq = 0;
  /** Lines sent, the last of them and what our server answered to it (for the smoke run; 0: no answer yet). */
  sent = 0;
  last: Record<string, unknown> | null = null;
  answered = 0;

  constructor(gl: WebGLRenderingContext | WebGL2RenderingContext, gpuTimed: boolean) {
    this.device = deviceFacts(gl, gpuTimed);
    void moreFacts().then((more) => Object.assign(this.device, more));
  }

  /** The line of a reading: also what the smoke run reads. */
  line(r: DiagReading, me: Slot, view: { step: number; steps: number; coarser: number }): Record<string, unknown> {
    const p = me.player;
    const v = p.vehicle;
    return {
      v: 1,
      session: this.session,
      seq: this.seq++,
      build: __BUILD__,
      up: Math.round((performance.now() - this.opened) / 1000),
      name: me.name || null,
      slot: me.id,
      shared: me.g.shared,
      state: me.state,
      at: { x: Math.round(p.x / M), y: Math.round(p.y / M) },
      car: v ? v.def.id : null,
      room: p.indoor || null,
      view: me.views.current.id,
      quality: view.step,
      steps: view.steps,
      coarser: view.coarser,
      window: `${window.innerWidth}x${window.innerHeight}`,
      ...rounded(r),
      device: this.device,
    };
  }

  send(r: DiagReading, me: Slot, view: { step: number; steps: number; coarser: number }): void {
    const line = this.line(r, me, view);
    const body = JSON.stringify(line);
    if (body.length > DIAG.report.maxBytes) return;
    this.sent++;
    this.last = line;
    // keepalive: a line sent as the page closes still goes
    void fetch(DIAG.report.to, { method: 'POST', body, keepalive: true, headers: { 'Content-Type': 'text/plain' } }).then(
      (res) => void (this.answered = res.status),
      () => {},
    );
  }
}

import { DIAG } from '../../data/diagnostics';

/** WebGL2's timer of the GPU (`EXT_disjoint_timer_query_webgl2`); not on every device. */
interface TimerExt {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

/**
 * How long the GPU takes over a frame: a timer query round the frame's drawing, read a few
 * frames later when the GPU has its answer (asking at once would stall the page). Null where
 * the device has no timer (most phones, Safari): the panel says the browser does not tell.
 * Only while the diagnostics panel is on.
 */
export class GpuTimer {
  private readonly ext: TimerExt | null;
  private readonly waiting: WebGLQuery[] = [];
  private open: WebGLQuery | null = null;
  /** GPU milliseconds of the frames answered since the last `take`, and how many. */
  private ms = 0;
  private frames = 0;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.ext = typeof gl.createQuery === 'function' ? (gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExt | null) : null;
  }

  get available(): boolean {
    return this.ext !== null;
  }

  begin(): void {
    const { gl, ext } = this;
    if (!ext || this.open || this.waiting.length >= DIAG.gpuQueries) return;
    const q = gl.createQuery();
    if (!q) return;
    gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
    this.open = q;
  }

  end(): void {
    const { gl, ext } = this;
    if (!ext || !this.open) return;
    gl.endQuery(ext.TIME_ELAPSED_EXT);
    this.waiting.push(this.open);
    this.open = null;
    // the answers that have come, oldest first; a disjoint GPU (a clock change) spoils them all
    const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT) as boolean;
    while (this.waiting.length) {
      const q = this.waiting[0]!;
      if (!disjoint && !(gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) as boolean)) break;
      if (!disjoint) {
        this.ms += (gl.getQueryParameter(q, gl.QUERY_RESULT) as number) / 1e6;
        this.frames++;
      }
      gl.deleteQuery(q);
      this.waiting.shift();
    }
  }

  /** The GPU's time over the frames answered since the last call: in all, and how many frames. */
  take(): { ms: number; frames: number } {
    const out = { ms: this.ms, frames: this.frames };
    this.ms = 0;
    this.frames = 0;
    return out;
  }

  /** Lets go of every query (the panel was switched off). */
  stop(): void {
    const { gl, ext } = this;
    if (ext && this.open) gl.endQuery(ext.TIME_ELAPSED_EXT);
    for (const q of [...this.waiting, ...(this.open ? [this.open] : [])]) gl.deleteQuery(q);
    this.waiting.length = 0;
    this.open = null;
    this.take();
  }
}

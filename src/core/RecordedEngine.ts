import { SOUND_MIX, type EngineBank } from '../data/sounds';
import { clamp, clamp01 } from './math';

type Span = [number, number, number, number];

/** Half a sine, the window of a grain. */
const SINE = Float32Array.from({ length: 33 }, (_, i) => Math.sin((Math.PI * i) / 32));

/**
 * A real engine, from a recording of it (`EngineBank`): the sound is laid down as short
 * overlapping grains, each cut from the moment of the recording where the engine had
 * the revs the car has now, and nudged to the exact pitch. Three layers cross-fade:
 * the engine idling, pulling under load and coasting off the throttle. The grains are
 * scheduled a little ahead on the audio clock (`update`, each frame). View only.
 */
export class RecordedEngine {
  private readonly gain: GainNode;
  private on = false;
  private rpm = 0;
  private load = 0;
  private level = 0;
  private gear = 0;
  private cutUntil = 0;
  /** Audio time of each layer's next grain. */
  private next = { idle: 0, on: 0, off: 0 };
  private readonly lo: number;
  private readonly hi: number;

  constructor(
    private readonly ctx: AudioContext,
    out: AudioNode,
    private readonly bank: EngineBank,
    private readonly buffer: AudioBuffer,
  ) {
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    this.gain.connect(out);
    const hz = bank.on.flatMap((s) => [s[2], s[3]]);
    this.lo = Math.min(...hz);
    this.hi = Math.max(...hz) * bank.top;
  }

  /** `rpm` 0..1 (0.2 at idle), `load` 0..1 (throttle), `gear` from the simulation, `loud` from the voice. */
  set(on: boolean, rpm: number, load: number, gear: number, loud: number): void {
    const t = this.ctx.currentTime;
    if (on && gear > this.gear && load > 0.6) this.cutUntil = t + 0.08;
    this.gear = gear;
    this.on = on;
    this.rpm = clamp01(rpm);
    // the throttle is felt a moment late, as a real engine answers
    this.load += (clamp01(load) - this.load) * 0.18;
    this.level = on ? SOUND_MIX.engine * (0.55 + 0.45 * this.load) * loud : 0;
    this.gain.gain.setTargetAtTime(t < this.cutUntil ? this.level * 0.45 : this.level, t, t < this.cutUntil ? 0.015 : 0.05);
  }

  /** Schedule the grains of the next moment. */
  update(): void {
    if (!this.on) return;
    const t = this.ctx.currentTime;
    // a quarter second ahead: a slow frame (a phone loading the city) must not leave a gap
    const ahead = t + 0.28;
    // 0 at idle, 1 at the top of the revs
    const u = clamp01((this.rpm - 0.2) / 0.8);
    const pitch = this.lo * (this.hi / this.lo) ** u;
    const moving = clamp01((this.rpm - 0.21) / 0.09);
    const hasOff = this.bank.off.length > 0;
    // layers cut from different moments are unrelated sounds: they mix by power, so by square roots
    const weights = {
      idle: Math.sqrt(1 - moving),
      on: Math.sqrt(moving * (hasOff ? this.load : 0.45 + 0.55 * this.load)),
      off: hasOff ? Math.sqrt(moving * (1 - this.load)) : 0,
    };
    for (const layer of ['idle', 'on', 'off'] as const) {
      const w = weights[layer];
      if (this.next[layer] < t) this.next[layer] = t + 0.005;
      const d = layer === 'idle' ? SOUND_MIX.idleGrain : SOUND_MIX.grain;
      while (this.next[layer] < ahead) {
        const at = this.next[layer];
        this.next[layer] += d / 2;
        if (w < 0.02) continue;
        if (layer === 'idle') {
          const [a, b] = this.bank.idle;
          const rate = clamp(1 + (this.rpm - 0.2) * 1.4, 0.85, 1.5);
          this.grain(at, a + Math.random() * Math.max(0, b - a - d * rate), d, rate, w);
        } else {
          const span = pick(layer === 'on' ? this.bank.on : this.bank.off, pitch);
          const [pos, hz] = placeIn(span, pitch, d, (Math.random() - 0.5) * 0.06);
          this.grain(at, pos, d, clamp(pitch / hz, 0.5, 2.2), w);
        }
      }
    }
  }

  /**
   * One grain: `d` seconds from `offset` in the file at `rate`, under a sine window. Its
   * neighbours are cut from other moments, so they add by power: sine windows half a grain
   * apart keep that power steady (a triangle would dip between grains, a buzz).
   */
  private grain(at: number, offset: number, d: number, rate: number, w: number): void {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.buffer;
    src.playbackRate.value = rate;
    const env = ctx.createGain();
    env.gain.value = 0;
    env.gain.setValueCurveAtTime(SINE.map((v) => v * w), at, d);
    src.connect(env).connect(this.gain);
    src.start(at, Math.max(0, offset), d * rate + 0.01);
    src.stop(at + d + 0.02);
  }
}

/** The pull (or coast) whose pitches hold `hz`, else the nearest. */
function pick(spans: Span[], hz: number): Span {
  let best = spans[0],
    bestD = Infinity;
  for (const s of spans) {
    const lo = Math.min(s[2], s[3]),
      hi = Math.max(s[2], s[3]);
    const d = hz < lo ? Math.log(lo / hz) : hz > hi ? Math.log(hz / hi) : 0;
    if (d < bestD) (bestD = d), (best = s);
  }
  return best;
}

/**
 * Where in a span the engine had `hz` (moved by `jitter` seconds), and the pitch there.
 * Past either end of the span, grains come from anywhere in its last (or first) stretch
 * and the playback rate does the pitching: one spot repeated would be a mechanical loop.
 */
function placeIn(s: Span, hz: number, d: number, jitter: number): [number, number] {
  const [a, b, h0, h1] = s;
  const raw = h0 === h1 ? 0.5 : Math.log(hz / h0) / Math.log(h1 / h0);
  const edge = Math.min(0.8, (b - a) / 3);
  const spread = raw > 1 ? -Math.random() * edge : raw < 0 ? Math.random() * edge : 0;
  const k = clamp01(raw);
  const pos = clamp(a + (b - a) * k + jitter + spread, a, Math.max(a, b - d * 2.2));
  const at = h0 * (h1 / h0) ** clamp01((pos - a) / (b - a));
  return [pos, at];
}

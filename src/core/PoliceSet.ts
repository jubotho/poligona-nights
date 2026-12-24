import { POLICE_RADIO } from '../data/policeRadio';
import { CLIP_SOUNDS, ENGINE_SOUNDS } from '../data/sounds';
import { SET_RATE, toSetRate, transmitting } from './radioVoice';
import type { SoundBank } from './SoundBank';

/** One call to put on the air. */
export interface PoliceCall {
  /** The recordings of its clauses, in order. */
  files: readonly string[];
  weak: number;
  /** An officer in their car (its siren and engine are heard behind them), or the dispatcher at a desk. */
  officer: boolean;
}

/** The police set in the player's car: puts a call together from its recorded clauses and plays it. View only. */
export class PoliceSet {
  private readonly out: GainNode;
  private playing: AudioBufferSourceNode | null = null;
  /** The siren and the engine behind an officer, once loaded. */
  private behind: { sound: Float32Array; level: number }[] | null = null;

  constructor(
    private readonly ctx: AudioContext,
    private readonly bank: SoundBank,
    dest: AudioNode,
  ) {
    this.out = ctx.createGain();
    this.out.gain.value = POLICE_RADIO.level;
    this.out.connect(dest);
  }

  /** The call being made ready, a part each time it is asked for. */
  private job: { key: string; files: readonly string[]; work: Generator<void, Float32Array> | null } | null = null;

  get speaking(): boolean {
    return this.playing !== null;
  }

  /**
   * Plays the call; answers how long it is (s), 0 while its recordings load and its sound is
   * made: asked again each step until it plays.
   */
  say(call: PoliceCall, rnd: () => number): number {
    const key = call.files.join();
    if (this.job?.key !== key) {
      this.forget();
      this.job = { key, files: call.files, work: null };
    }
    const job = this.job!;
    if (!job.work) {
      const bufs = call.files.map((f) => this.bank.get(f));
      if (!bufs.length || bufs.some((b) => !b)) return 0;
      job.work = this.make(bufs as AudioBuffer[], call, rnd);
    }
    const made = job.work.next();
    if (!made.done) return 0;
    this.forget();
    this.hush();
    const buf = this.ctx.createBuffer(1, made.value.length, SET_RATE);
    buf.getChannelData(0).set(made.value);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    this.out.gain.cancelScheduledValues(this.ctx.currentTime);
    this.out.gain.setValueAtTime(POLICE_RADIO.level, this.ctx.currentTime);
    src.connect(this.out);
    src.start();
    src.onended = () => {
      src.disconnect();
      if (this.playing === src) this.playing = null;
    };
    this.playing = src;
    return buf.duration;
  }

  private *make(bufs: AudioBuffer[], call: PoliceCall, rnd: () => number): Generator<void, Float32Array> {
    const clauses: Float32Array[] = [];
    for (const b of bufs) {
      clauses.push(toSetRate(b.getChannelData(0), b.sampleRate));
      yield;
    }
    const behind = call.officer ? this.car() : [];
    yield;
    return yield* transmitting({ clauses, weak: call.weak, tones: !call.officer, behind }, rnd);
  }

  /** The call being made is done with, or given up. A decoded clause is many times its file: the browser's cache has it the next time. */
  private forget(): void {
    for (const f of this.job?.files ?? []) this.bank.drop(f);
    this.job = null;
  }

  /** Cut off (the player got out, the page hides). */
  hush(): void {
    if (!this.playing) return;
    this.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    this.playing.stop(this.ctx.currentTime + 0.12);
    this.playing = null;
  }

  private car(): { sound: Float32Array; level: number }[] {
    if (this.behind) return this.behind;
    const { siren, engine, loop } = POLICE_RADIO.behind;
    const held = ENGINE_SOUNDS[engine.id]!.loops[loop]!;
    const s = this.bank.get(CLIP_SOUNDS[siren.id]!.file),
      e = this.bank.get(held.file);
    if (!s || !e) return [];
    const evened = (b: AudioBuffer, from = 0, to = b.duration): Float32Array => {
      const a = toSetRate(b.getChannelData(0).subarray(Math.floor(from * b.sampleRate), Math.floor(to * b.sampleRate)), b.sampleRate);
      const peak = a.reduce((m, v) => Math.max(m, Math.abs(v)), 0) || 1;
      return a.map((v) => (v * 0.8) / peak);
    };
    this.behind = [
      { sound: evened(s, ...(CLIP_SOUNDS[siren.id]!.loop ?? [])), level: siren.level },
      { sound: evened(e, ...held.loop), level: engine.level },
    ];
    return this.behind;
  }
}

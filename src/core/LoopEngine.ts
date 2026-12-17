import { ENGINE_SOUNDS, type EngineBank } from '../data/sounds';
import { clamp, clamp01, lerp } from './math';
import type { SoundBank } from './SoundBank';

/** The game's revs (`Vehicle.rpm`) at idle and at the top: what `idle` and `top` of a bank stand for. */
const REV_IDLE = 0.18;
const REV_SPAN = 0.85;

interface Voice {
  src: AudioBufferSourceNode;
  gain: GainNode;
}

/**
 * A car's engine from a recording (the player's, and those of the cars around them): a real engine holding its revs at a few steps
 * (`ENGINE_SOUNDS`), each step a seamless loop. The two loops nearest the revs play
 * together, crossfaded (equal power) and sped up or slowed to the very note, so the
 * engine keeps its real texture at every rev. Lifting off the throttle muffles and quietens
 * it (no recording has the engine coasting yet), and an upshift under power cuts it for a
 * moment. View only: nothing here changes the game.
 */
export class LoopEngine {
  private id = '';
  private bank: EngineBank | null = null;
  private voices: Voice[] = [];
  private readonly filter: BiquadFilterNode;
  private readonly gain: GainNode;
  private prevGear = 0;
  /** Until when (audio time) a gear change cuts the note. */
  private cutUntil = 0;

  constructor(
    private readonly ctx: AudioContext,
    out: AudioNode,
    private readonly sounds: SoundBank,
  ) {
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.Q.value = 0.7;
    this.filter.frequency.value = 18000;
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    this.filter.connect(this.gain).connect(out);
  }

  /**
   * Plays bank `id` at these revs (`rpm` and `load` as `Vehicle` has them). Answers whether
   * it is heard: false with no bank, and while its loops load (the synthesised engine plays then).
   */
  set(on: boolean, id: string | undefined, rpm: number, load: number, gear: number, loud: number): boolean {
    const t = this.ctx.currentTime;
    // another car's engine: only when one runs (getting out fades the last one below)
    if (on && (id ?? '') !== this.id) {
      this.stop();
      this.id = id ?? '';
      this.bank = id && Object.hasOwn(ENGINE_SOUNDS, id) ? ENGINE_SOUNDS[id]! : null;
    }
    const bank = this.bank;
    if (!on || !bank) {
      this.gain.gain.setTargetAtTime(0, t, 0.08);
      // a moment after the engine stops, its loops stop too (by the audio clock: a hidden page gets no frames)
      if (this.voices.length) this.stop(0.5);
      return false;
    }
    if (!this.voices.length && !this.start(bank)) return false;

    // the note the revs ask for, and the two loops on either side of it
    const revs = clamp01((rpm - REV_IDLE) / REV_SPAN);
    const hz = bank.idle + (bank.top - bank.idle) * revs;
    const loops = bank.loops;
    let lo = 0;
    while (lo < loops.length - 1 && loops[lo + 1].hz <= hz) lo++;
    const hi = Math.min(lo + 1, loops.length - 1);
    const x = hi === lo || hz <= loops[lo].hz ? 0 : clamp01(Math.log(hz / loops[lo].hz) / Math.log(loops[hi].hz / loops[lo].hz));
    for (let k = 0; k < this.voices.length; k++) {
      const v = this.voices[k];
      const w = k === lo ? Math.cos((x * Math.PI) / 2) : k === hi ? Math.sin((x * Math.PI) / 2) : 0;
      v.src.playbackRate.setTargetAtTime(clamp(hz / loops[k].hz, 0.4, 2.5), t, 0.03);
      v.gain.gain.setTargetAtTime(w, t, 0.03);
    }

    // off the throttle the engine goes quiet and dull
    load = clamp01(load);
    this.filter.frequency.setTargetAtTime(lerp(1800, 18000, load ** 0.6), t, 0.06);
    if (gear > this.prevGear && load > 0.6) this.cutUntil = t + 0.09;
    this.prevGear = gear;
    const level = (0.38 + 0.32 * load + 0.12 * revs) * loud;
    const cut = t < this.cutUntil;
    this.gain.gain.setTargetAtTime(cut ? level * 0.4 : level, t, cut ? 0.015 : 0.05);
    return true;
  }

  /** Starts every loop of `bank` (silent), once all of them have loaded. */
  private start(bank: EngineBank): boolean {
    const bufs = bank.loops.map((l) => this.sounds.get(l.file));
    if (bufs.some((b) => !b)) return false;
    const t = this.ctx.currentTime;
    this.voices = bank.loops.map((l, i) => {
      const src = this.ctx.createBufferSource();
      src.buffer = bufs[i];
      src.loop = true;
      src.loopStart = l.loop[0];
      src.loopEnd = l.loop[1];
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain).connect(this.filter);
      // each loop from its own point, so two of them never start in step
      src.start(t, l.loop[0] + ((i * 0.37) % (l.loop[1] - l.loop[0])));
      return { src, gain };
    });
    this.gain.gain.setValueAtTime(0, t);
    return true;
  }

  /** Fades every loop out and stops it `after` seconds from now (never a click), then lets it go. */
  private stop(after = 0.12): void {
    const t = this.ctx.currentTime;
    for (const v of this.voices) {
      v.gain.gain.setTargetAtTime(0, t, Math.min(0.02, after / 6));
      v.src.stop(t + after);
      v.src.onended = () => {
        v.src.disconnect();
        v.gain.disconnect();
      };
    }
    this.voices = [];
  }
}

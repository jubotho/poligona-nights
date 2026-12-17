import type { EngineVoice } from '../data/vehicles';
import { clamp01, lerp } from './math';

/**
 * The player's engine, synthesised (the fallback while a recorded one loads, and the
 * exhaust's pops over it): two detuned saws and a square sub through a
 * soft saturator and a low-pass that opens with the revs. A vehicle's `EngineVoice`
 * adds what makes a sports car: the lope of a big V8 (the note's volume pulsing at a
 * quarter of its pitch), a turbo's whistle under load, and pops from the exhaust when
 * the driver lifts off or shifts up (the gear comes from the simulation, `Vehicle.gear`).
 * View only: nothing here changes the game.
 */
export class EngineSound {
  private readonly saw1: OscillatorNode;
  private readonly saw2: OscillatorNode;
  private readonly sub: OscillatorNode;
  private readonly lfo: OscillatorNode;
  private readonly lopeDepth: GainNode;
  private readonly drive: GainNode;
  private readonly filter: BiquadFilterNode;
  private readonly gain: GainNode;
  private readonly whistle: OscillatorNode;
  private readonly whistleGain: GainNode;
  private prevLoad = 0;
  private prevGear = 0;
  /** Until when (audio time) a gear change cuts the note. */
  private cutUntil = 0;

  constructor(
    private readonly ctx: AudioContext,
    private readonly out: AudioNode,
    private readonly noiseBuf: AudioBuffer,
  ) {
    const osc = (type: OscillatorType): OscillatorNode => {
      const o = ctx.createOscillator();
      o.type = type;
      o.start();
      return o;
    };
    this.saw1 = osc('sawtooth');
    this.saw2 = osc('sawtooth');
    this.sub = osc('square');
    this.lfo = osc('triangle');
    this.whistle = osc('sine');

    // the lope: the note's volume pulses with the lfo
    const lope = ctx.createGain();
    lope.gain.value = 1;
    this.lopeDepth = ctx.createGain();
    this.lopeDepth.gain.value = 0;
    this.lfo.connect(this.lopeDepth).connect(lope.gain);

    const mix = ctx.createGain();
    mix.gain.value = 0.7;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.5;
    const sawGain = ctx.createGain();
    sawGain.gain.value = 0.45;
    this.saw1.connect(mix);
    this.saw2.connect(sawGain).connect(mix);
    this.sub.connect(subGain).connect(mix);

    // soft saturation: harder the more the throttle and the sportier the engine
    this.drive = ctx.createGain();
    this.drive.gain.value = 1;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh(((i / (curve.length - 1)) * 2 - 1) * 2.2);
    shaper.curve = curve;

    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 300;
    this.filter.Q.value = 2;
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    mix.connect(lope).connect(this.drive).connect(shaper).connect(this.filter).connect(this.gain).connect(out);

    this.whistleGain = ctx.createGain();
    this.whistleGain.gain.value = 0;
    this.whistle.connect(this.whistleGain).connect(this.gain);
  }

  /**
   * `rpm` 0..1, `load` 0..1 (throttle), `gear` from the simulation. `tone` 0 keeps only
   * the exhaust's pops and the gear changes, under a recorded engine (`RecordedEngine`).
   */
  set(on: boolean, rpm: number, load: number, gear: number, voice: EngineVoice, tone = 1): void {
    const t = this.ctx.currentTime;
    if (!on) {
      this.gain.gain.setTargetAtTime(0, t, 0.08);
      this.whistleGain.gain.setTargetAtTime(0, t, 0.08);
      this.prevLoad = 0;
      return;
    }
    rpm = clamp01(rpm);
    load = clamp01(load);
    const burble = voice.burble ?? 0,
      whine = voice.whine ?? 0,
      crackle = voice.crackle ?? 0,
      loud = voice.loud ?? 1;
    const sport = clamp01(burble * 0.5 + crackle * 0.5 + whine * 0.3);

    const f = voice.idle + voice.range * rpm;
    this.saw1.frequency.setTargetAtTime(f, t, 0.03);
    this.saw2.frequency.setTargetAtTime(f * (1.006 + voice.rough * 0.01), t, 0.03);
    this.sub.frequency.setTargetAtTime(f * 0.5 * (1 + voice.rough * 0.012), t, 0.03);
    this.lfo.frequency.setTargetAtTime(f * 0.25, t, 0.05);
    this.lopeDepth.gain.setTargetAtTime(burble * 0.55 * (1 - rpm) * (1 - load * 0.4), t, 0.08);
    this.drive.gain.setTargetAtTime(0.55 + sport * (0.5 + load * 1.1), t, 0.05);
    const open = clamp01(rpm * 0.7 + load * 0.3);
    this.filter.frequency.setTargetAtTime(lerp(260, 1500 + sport * 1300, open) * (0.8 + voice.rough * 0.5), t, 0.05);
    this.whistle.frequency.setTargetAtTime(1700 + 3400 * rpm, t, 0.08);
    this.whistleGain.gain.setTargetAtTime(whine * 0.16 * load * rpm * rpm * tone, t, 0.12);

    // a gear change cuts the power for a moment; a sports exhaust barks
    if (gear !== this.prevGear) {
      if (gear > this.prevGear && load > 0.6) {
        this.cutUntil = t + 0.07 + 0.05 * (1 - sport);
        if (crackle > 0.25) this.pops(1 + Math.round(crackle), crackle, loud, 0.04, 0.12);
      } else if (gear < this.prevGear && load < 0.2 && crackle > 0) this.pops(2, crackle, loud, 0, 0.3);
      this.prevGear = gear;
    }
    // lifting off from high revs: the exhaust crackles
    if (crackle > 0 && this.prevLoad > 0.5 && load < 0.1 && rpm > 0.45) this.pops(3 + Math.round(crackle * 7), crackle, loud, 0.05, 0.9);
    this.prevLoad = load;

    const level = (0.055 + 0.05 * load + 0.03 * rpm) * loud * tone;
    this.gain.gain.setTargetAtTime(t < this.cutUntil ? level * 0.35 : level, t, t < this.cutUntil ? 0.015 : 0.04);
  }

  /** `n` exhaust pops spread over `over` seconds, starting `at` seconds from now. */
  private pops(n: number, crackle: number, loud: number, at: number, over: number): void {
    const ctx = this.ctx;
    for (let i = 0; i < n; i++) {
      const t = ctx.currentTime + at + Math.random() * over;
      const dur = 0.025 + Math.random() * 0.04;
      const g = (0.12 + Math.random() * 0.22) * crackle * loud;
      // the crack: a burst of band-passed noise
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 700 + Math.random() * 2200;
      bp.Q.value = 1.2;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(g, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(bp).connect(ng).connect(this.out);
      src.start(t, Math.random() * 1.5, dur + 0.02);
      // the thump under it
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(110 + Math.random() * 40, t);
      o.frequency.exponentialRampToValueAtTime(40, t + 0.07);
      const og = ctx.createGain();
      og.gain.setValueAtTime(g * 0.9, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      o.connect(og).connect(this.out);
      o.start(t);
      o.stop(t + 0.1);
    }
  }
}

import { TUNES } from '../data/vendors';
import { CITY_SOUND } from '../data/citySounds';
import { RADIO } from '../data/radio';
import { PoliceSet, type PoliceCall } from './PoliceSet';
import { CLIP_SOUNDS, HORN_IDS, HORN_SOUNDS, SOUND_MIX } from '../data/sounds';
import type { EngineVoice } from '../data/vehicles';
import { CitySound, RecordedLoop, type CityScene } from './CitySound';
import { TOUCH_FIRST, soundPastSilentSwitch } from './Device';
import { EngineSound } from './EngineSound';
import { LoopEngine } from './LoopEngine';
import { M, clamp, clamp01 } from './math';
import { RadioPlayer } from './RadioPlayer';
import { SoundBank } from './SoundBank';

/** A car heard around the player: its recorded engine (`EngineVoice.recorded`), where it is, its revs. */
export interface TrafficEngine {
  key: number;
  id: string;
  x: number;
  y: number;
  rpm: number;
  load: number;
  gear: number;
  loud: number;
}

/** The two tones of each key on a phone's dial, by its row and its column (Hz): the line dials with them. */
const DIAL_ROWS = [697, 770, 852, 941];
const DIAL_COLS = [1209, 1336, 1477];

/**
 * The game's sound, with the Web Audio API: real recordings where the game has them
 * (horns, the city around the player, steps, doors, crashes, tyres, the siren:
 * `src/data/sounds.ts`, loaded by `SoundBank`, the city played by `CitySound`), the rest
 * synthesised for now (an engine with no recording yet), and a synthesised stand-in while a recording loads.
 * `unlock()` must be called from a user gesture. `?engine=<id>` plays that recorded engine in every car the player
 * drives (`?engine=synth`: the synthesised one), to compare them while driving.
 */
export class AudioSynth {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfx!: GainNode;
  private noiseBuf!: AudioBuffer;
  /** The horn's saturation curve, made once. */
  private hornCurve?: Float32Array<ArrayBuffer>;
  muted = false;

  private bank!: SoundBank;
  private city!: CitySound;
  private scene: CityScene | null = null;
  private tyres!: RecordedLoop;
  private siren!: RecordedLoop;
  private skidLevel = 0;

  // continuous voices
  private engine!: EngineSound;
  private loops!: LoopEngine;
  private radio!: RadioPlayer;
  private police!: PoliceSet;
  /** The recorded engine `?engine=` puts in every car ('' = the synthesised one), undefined: each car's own. */
  private readonly forcedEngine = AudioSynth.engineParam();
  /** `?siren=<id>`: this siren in every police car (to try one). */
  private readonly forcedSiren = AudioSynth.sirenParam();
  /** The siren recording playing now (the nearest police car's). */
  private sirenId = this.forcedSiren ?? CITY_SOUND.siren[0]!;
  /** The engines of the cars around the player (`setTraffic`). */
  private traffic: { engine: LoopEngine; pan: StereoPannerNode | null; key: number }[] = [];
  private skidGain!: GainNode;
  private skidFilter!: BiquadFilterNode;
  /** A water cannon's rush: noise, low and broad (no recording yet). */
  private waterGain!: GainNode;
  private waterLevel = 0;
  private sirenOsc!: OscillatorNode;
  private sirenGain!: GainNode;
  private sirenPhase = 0;
  /** The tune a van plays (`setTune`): which, how loud, the next note and when it comes (s). */
  private tuneId = '';
  private tuneLevel = 0;
  private tuneAt = 0;
  private tuneWait = 0;
  private sirenLevel = 0;
  private ringTimer = 0;
  private ringLevel = 0;
  /** The line between phone booths (`setLine`): its clock (-1: silent), the hum that rises with it, the next tone and which. */
  private lineT = -1;
  private lineOsc!: OscillatorNode;
  private lineOsc2!: OscillatorNode;
  private lineFilter!: BiquadFilterNode;
  private lineGain!: GainNode;
  private lineWait = 0;
  private lineNote = 0;
  /** Listener position (the camera target) for distance attenuation and panning. */
  private lx = 0;
  private ly = 0;

  /** Every recording of the city heard so far, by id (`CitySound.heard`). */
  get heard(): ReadonlySet<string> {
    return this.city?.heard ?? new Set();
  }

  get ready(): boolean {
    return this.ctx !== null;
  }

  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC: typeof AudioContext | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    soundPastSilentSwitch();
    const ctx = (this.ctx = new AC());
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 6;
    comp.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(comp);
    this.sfx = ctx.createGain();
    this.sfx.connect(this.master);

    // two seconds of white noise, shared by every noise-based sound
    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // recordings: every horn now (small)
    this.bank = new SoundBank(ctx);
    this.bank.preload(Object.values(HORN_SOUNDS).map((h) => h.file));

    // the city around the player, its tyres and its siren
    this.city = new CitySound(ctx, this.master, this.sfx, this.bank);
    this.tyres = new RecordedLoop(ctx, this.bank, CLIP_SOUNDS[CITY_SOUND.tyres], this.master);
    this.siren = new RecordedLoop(ctx, this.bank, CLIP_SOUNDS[this.sirenId], this.master);
    this.bank.preload([CITY_SOUND.tyres, this.sirenId, ...CITY_SOUND.siren].map((id) => CLIP_SOUNDS[id]?.file).filter((f): f is string => !!f));

    // the player's engine (EngineSound.ts)
    this.engine = new EngineSound(ctx, this.master, this.noiseBuf);
    this.loops = new LoopEngine(ctx, this.master, this.bank);
    this.radio = new RadioPlayer(ctx, this.master, AudioSynth.realRadio());
    this.police = new PoliceSet(ctx, this.bank, this.master);

    // tyre screech: band-passed noise loop
    const skidSrc = ctx.createBufferSource();
    skidSrc.buffer = this.noiseBuf;
    skidSrc.loop = true;
    this.skidFilter = ctx.createBiquadFilter();
    this.skidFilter.type = 'bandpass';
    this.skidFilter.frequency.value = 1900;
    this.skidFilter.Q.value = 5;
    this.skidGain = ctx.createGain();
    this.skidGain.gain.value = 0;
    skidSrc.connect(this.skidFilter).connect(this.skidGain).connect(this.master);
    skidSrc.start();
    const waterSrc = ctx.createBufferSource();
    waterSrc.buffer = this.noiseBuf;
    waterSrc.loop = true;
    waterSrc.playbackRate.value = 0.83;
    const waterLow = ctx.createBiquadFilter();
    waterLow.type = 'lowpass';
    waterLow.frequency.value = 2600;
    const waterHigh = ctx.createBiquadFilter();
    waterHigh.type = 'highpass';
    waterHigh.frequency.value = 260;
    this.waterGain = ctx.createGain();
    this.waterGain.gain.value = 0;
    waterSrc.connect(waterHigh).connect(waterLow).connect(this.waterGain).connect(this.master);
    waterSrc.start();

    // the siren's stand-in (a wail)
    this.sirenOsc = ctx.createOscillator();
    this.sirenOsc.type = 'square';
    const sirenFilter = ctx.createBiquadFilter();
    sirenFilter.type = 'bandpass';
    sirenFilter.frequency.value = 900;
    sirenFilter.Q.value = 0.9;
    this.sirenGain = ctx.createGain();
    this.sirenGain.gain.value = 0;
    this.sirenOsc.connect(sirenFilter).connect(this.sirenGain).connect(this.master);
    this.sirenOsc.start();

    // the line's hum: two saws a fifth apart through a filter that opens as it rises
    this.lineOsc = ctx.createOscillator();
    this.lineOsc.type = 'sawtooth';
    this.lineOsc2 = ctx.createOscillator();
    this.lineOsc2.type = 'sawtooth';
    this.lineFilter = ctx.createBiquadFilter();
    this.lineFilter.type = 'lowpass';
    this.lineFilter.Q.value = 6;
    this.lineGain = ctx.createGain();
    this.lineGain.gain.value = 0;
    this.lineOsc.connect(this.lineFilter);
    this.lineOsc2.connect(this.lineFilter);
    this.lineFilter.connect(this.lineGain).connect(this.sfx);
    this.lineOsc.start();
    this.lineOsc2.start();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.03);
  }

  setListener(x: number, y: number): void {
    this.lx = x;
    this.ly = y;
  }

  /** Volume (0..1) and stereo pan (-1..1) of a world position. */
  private spatial(x?: number, y?: number, range = 1100): { vol: number; pan: number } {
    if (x === undefined || y === undefined) return { vol: 1, pan: 0 };
    const dx = x - this.lx,
      dy = y - this.ly;
    const d = Math.hypot(dx, dy);
    const vol = clamp01(1 - d / range);
    return { vol: vol * vol, pan: clamp(dx / 600, -0.8, 0.8) };
  }

  private out(pan: number): AudioNode {
    const ctx = this.ctx!;
    if (pan === 0 || typeof ctx.createStereoPanner !== 'function') return this.sfx;
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    p.connect(this.sfx);
    return p;
  }

  private noise(dur: number, freq: number, gain: number, dest: AudioNode, type: BiquadFilterType = 'lowpass', q = 0.8, at = 0): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.25), t + dur);
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(dest);
    src.start(t, Math.random() * 1.5, dur + 0.05);
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, gain: number, dest: AudioNode, at = 0, attack = 0.004): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  // -------------------------------------------------------------- one-shots
  /** A car blowing up. */
  explosion(x?: number, y?: number, size = 1): void {
    if (!this.ctx) return;
    const sp = this.spatial(x, y, 2600);
    if (sp.vol < 0.01) return;
    const dest = this.out(sp.pan);
    const g = sp.vol * size;
    this.noise(1.1, 900, g * 1.1, dest);
    this.tone('sine', 110, 28, 0.9, g * 1.2, dest);
    this.noise(0.12, 5000, g * 0.7, dest, 'highpass');
    this.noise(1.6, 240, g * 0.5, dest, 'lowpass', 0.8, 0.08); // rolling rumble
  }

  crash(intensity: number, x?: number, y?: number): void {
    if (!this.ctx) return;
    const sp = this.spatial(x, y, 1100);
    const g = sp.vol * clamp(intensity, 0.1, 1);
    if (g < 0.02) return;
    const dest = this.out(sp.pan);
    const hard = intensity > 0.45;
    if (this.city.hit(hard ? CITY_SOUND.crash : CITY_SOUND.knock, Math.min(1, g * (hard ? 0.9 : 1.3)), 0, 0.92 + Math.random() * 0.16, dest, 0.8)) return;
    this.noise(0.18 + intensity * 0.2, 2400, g * 0.8, dest, 'bandpass', 0.7);
    this.tone('square', 140, 50, 0.14, g * 0.45, dest);
    this.noise(0.06, 6500, g * 0.4, dest, 'highpass');
  }

  /** A short click (a booth's phone with nobody on the line). */
  click(): void {
    if (this.ctx) this.tone('square', 1300, 900, 0.025, 0.08, this.sfx);
  }
  /** A camera's shutter, opening and closing (synthesised until it has a recording). */
  shutter(): void {
    if (!this.ctx) return;
    this.noise(0.03, 4200, 0.24, this.sfx, 'highpass');
    this.noise(0.045, 2600, 0.2, this.sfx, 'bandpass', 1.4, 0.075);
  }
  door(x?: number, y?: number): void {
    if (!this.ctx) return;
    const sp = this.spatial(x, y, 700);
    if (sp.vol < 0.01) return;
    const dest = this.out(sp.pan);
    if (this.city.hit(CITY_SOUND.door, sp.vol * 0.6, 0, 0.95 + Math.random() * 0.1, dest)) return;
    this.noise(0.07, 700, sp.vol * 0.5, dest);
    this.tone('sine', 120, 60, 0.09, sp.vol * 0.4, dest);
  }
  /** A snowball thrown (`kind` 0) or a frost blaster's bolt (1): synthesised until it has a recording. */
  whoosh(x?: number, y?: number, kind = 0): void {
    if (!this.ctx) return;
    const sp = this.spatial(x, y, 600);
    if (sp.vol < 0.01) return;
    const dest = this.out(sp.pan);
    if (kind === 0) this.noise(0.16, 1500, sp.vol * 0.32, dest, 'bandpass', 1.1);
    else {
      // an icy "пшшт": a glassy chirp over hiss
      this.tone('triangle', 1900, 620, 0.13, sp.vol * 0.16, dest);
      this.noise(0.12, 6000, sp.vol * 0.2, dest, 'highpass');
    }
  }
  /** A snowball or a bolt bursting on something (`big`: it froze someone). */
  splat(x?: number, y?: number, big = 0): void {
    if (!this.ctx) return;
    const sp = this.spatial(x, y, 600);
    if (sp.vol < 0.01) return;
    const dest = this.out(sp.pan);
    this.noise(0.09, 900, sp.vol * 0.45, dest, 'lowpass', 0.7);
    this.noise(0.05, 3200, sp.vol * (big ? 0.3 : 0.18), dest, 'bandpass', 1.4, 0.01);
  }
  /** Someone frozen: ice cracking and a glassy shimmer. */
  freeze(x?: number, y?: number): void {
    if (!this.ctx) return;
    const sp = this.spatial(x, y, 700);
    if (sp.vol < 0.01) return;
    const dest = this.out(sp.pan);
    for (let i = 0; i < 4; i++) this.noise(0.04, 4800 - i * 600, sp.vol * 0.22, dest, 'bandpass', 3, i * 0.045);
    this.tone('sine', 2600, 3400, 0.35, sp.vol * 0.07, dest, 0.03, 0.02);
    this.tone('sine', 1750, 2300, 0.4, sp.vol * 0.05, dest, 0.06, 0.02);
  }
  /** A bubble of gum stretched to its limit: a rubbery creak, higher and higher (synthesised until it has a recording). */
  creak(x?: number, y?: number): void {
    if (!this.ctx) return;
    const sp = this.spatial(x, y, 500);
    if (sp.vol < 0.01) return;
    const dest = this.out(sp.pan);
    for (let i = 0; i < 6; i++) this.tone('triangle', 300 + i * 70, 420 + i * 95, 0.09, sp.vol * 0.13, dest, i * 0.15);
  }
  /** It bursts: a snap, and the air out of it. */
  burst(x?: number, y?: number): void {
    if (!this.ctx) return;
    const sp = this.spatial(x, y, 700);
    if (sp.vol < 0.01) return;
    const dest = this.out(sp.pan);
    this.noise(0.05, 2400, sp.vol * 0.6, dest, 'bandpass', 0.8);
    this.tone('sine', 420, 90, 0.11, sp.vol * 0.4, dest);
    this.noise(0.2, 1200, sp.vol * 0.14, dest, 'lowpass', 0.7, 0.03);
  }
  /**
   * A car horn for `dur` seconds: the recorded horn number `kind` (`HORN_IDS`), its pitch
   * moved by `pitch` (a car of its own); without one, or while it loads, a synthesised horn.
   */
  horn(x?: number, y?: number, dur = 0.6, kind = -1, pitch = 1): void {
    if (!this.ctx) return;
    const sp = this.spatial(x, y, 1500);
    if (sp.vol < 0.03) return;
    const sound = HORN_SOUNDS[HORN_IDS[kind] ?? ''];
    const buf = sound ? this.bank.get(sound.file) : null;
    if (buf) this.recordedHorn(buf, sp, dur, pitch);
    else this.synthHorn(sp, dur);
  }

  private recordedHorn(buf: AudioBuffer, sp: { vol: number; pan: number }, dur: number, pitch: number): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = clamp(pitch, 0.8, 1.25);
    const len = Math.min(dur, buf.duration / src.playbackRate.value);
    const env = ctx.createGain();
    const level = sp.vol * SOUND_MIX.horn;
    env.gain.setValueAtTime(level, t);
    env.gain.setValueAtTime(level, t + len);
    env.gain.linearRampToValueAtTime(0.0001, t + len + 0.06);
    src.connect(env).connect(this.out(sp.pan));
    src.start(t);
    src.stop(t + len + 0.08);
  }

  /**
   * The synthesised horn: the two notes of a pair of disc horns (a third apart), each a
   * pair of slightly detuned saws, driven into saturation for the brassy blare.
   */
  private synthHorn(sp: { vol: number; pan: number }, dur: number): void {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const drive = ctx.createGain();
    drive.gain.value = 0.9;
    const shaper = ctx.createWaveShaper();
    shaper.curve = this.hornCurve ??= Float32Array.from({ length: 1024 }, (_, i) => Math.tanh(2.6 * ((i / 1023) * 2 - 1)));
    shaper.oversample = '2x';
    const low = ctx.createBiquadFilter();
    low.type = 'highpass';
    low.frequency.value = 260;
    const bite = ctx.createBiquadFilter();
    bite.type = 'peaking';
    bite.frequency.value = 1500;
    bite.Q.value = 1.1;
    bite.gain.value = 7;
    const top = ctx.createBiquadFilter();
    top.type = 'lowpass';
    top.frequency.value = 4200;
    const env = ctx.createGain();
    const level = sp.vol * 0.18;
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(level, t + 0.015);
    env.gain.setValueAtTime(level, t + dur);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.08);
    drive.connect(shaper).connect(low).connect(bite).connect(top).connect(env).connect(this.out(sp.pan));
    for (const f of [415, 523])
      for (const cents of [-7, 7]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        const hz = f * 2 ** (cents / 1200);
        // a horn's diaphragm flares up to pitch in the first few hundredths of a second
        o.frequency.setValueAtTime(hz * 0.95, t);
        o.frequency.exponentialRampToValueAtTime(hz, t + 0.04);
        o.connect(drive);
        o.start(t);
        o.stop(t + dur + 0.12);
      }
  }
  pickup(): void {
    if (!this.ctx) return;
    this.tone('square', 660, 660, 0.07, 0.1, this.sfx);
    this.tone('square', 990, 990, 0.1, 0.1, this.sfx, 0.07);
  }
  cash(): void {
    if (!this.ctx) return;
    this.tone('triangle', 1320, 1320, 0.05, 0.14, this.sfx);
    this.tone('triangle', 1760, 1760, 0.12, 0.14, this.sfx, 0.05);
  }
  /** Typewriter tick; pitch varies per speaker so voices feel different. */
  blip(pitch = 1): void {
    if (this.ctx) this.tone('square', 520 * pitch + Math.random() * 60, 480 * pitch, 0.03, 0.045, this.sfx);
  }
  uiMove(): void {
    if (this.ctx) this.tone('square', 740, 740, 0.04, 0.06, this.sfx);
  }
  uiSelect(): void {
    if (!this.ctx) return;
    this.tone('square', 520, 520, 0.05, 0.08, this.sfx);
    this.tone('square', 780, 780, 0.08, 0.08, this.sfx, 0.05);
  }
  pager(): void {
    if (!this.ctx) return;
    for (let i = 0; i < 3; i++) this.tone('square', 1480, 1480, 0.06, 0.07, this.sfx, i * 0.11);
  }
  wantedUp(): void {
    if (!this.ctx) return;
    this.tone('sawtooth', 300, 620, 0.16, 0.1, this.sfx);
    this.tone('sawtooth', 450, 930, 0.2, 0.08, this.sfx, 0.1);
  }
  wantedClear(): void {
    if (!this.ctx) return;
    this.tone('triangle', 880, 440, 0.3, 0.12, this.sfx);
  }
  missionStart(): void {
    if (!this.ctx) return;
    [392, 494, 587].forEach((f, i) => this.tone('square', f, f, 0.12, 0.08, this.sfx, i * 0.09));
  }
  /** Mission-complete chime: rising major arpeggio with a shimmer. */
  chime(): void {
    if (!this.ctx) return;
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
      this.tone('triangle', f, f, 0.5, 0.14, this.sfx, i * 0.1, 0.01);
      this.tone('sine', f * 2, f * 2, 0.4, 0.05, this.sfx, i * 0.1 + 0.02, 0.01);
    });
  }
  /** An achievement earned: two bright notes, a fifth apart, and a sparkle over them. */
  achievement(): void {
    if (!this.ctx) return;
    this.tone('square', 783.99, 783.99, 0.1, 0.09, this.sfx);
    this.tone('square', 1174.66, 1174.66, 0.42, 0.1, this.sfx, 0.11, 0.01);
    [2349.3, 2793.8, 3135.9, 3729.3].forEach((f, i) => this.tone('sine', f, f, 0.16, 0.035, this.sfx, 0.18 + i * 0.06, 0.005));
  }
  fail(): void {
    if (!this.ctx) return;
    [392, 330, 262, 196].forEach((f, i) => this.tone('sawtooth', f, f * 0.97, 0.32, 0.09, this.sfx, i * 0.2, 0.02));
  }
  // ------------------------------------------------------------- continuous
  /** The player's engine. `rpm` 0..1, `load` 0..1 (throttle), `gear` from the simulation. */
  setEngine(on: boolean, rpm = 0, load = 0, voice: EngineVoice = { idle: 60, range: 150, rough: 0.4 }, gear = 0): void {
    if (!this.ctx) return;
    const id = this.forcedEngine ?? voice.recorded;
    const recorded = this.loops.set(on, id, rpm, load, gear, voice.loud ?? 1);
    if (recorded) this.city.heard.add(`engine:${id}`);
    this.engine.set(on, rpm, load, gear, voice, recorded ? 0 : 1);
  }

  /** The radio of the car the player is in: the station it has on ('' : none), the world's clock (what is on now), how loud against its usual. Answers which one it is on (`RadioPlayer.set`). */
  setRadio(station: string, time: number, level = 1): string {
    if (!this.ctx) return '';
    const on = this.radio.set(station, time, RADIO.level * level);
    if (this.radio.heard) this.city.heard.add(`radio:${on}`);
    return on;
  }

  /** The song the live station playing says it plays, '' when it does not say. */
  get radioTitle(): string {
    return this.ctx ? this.radio.title : '';
  }

  /** `?live=off`: no real station is asked for, ours play in their place (the smoke run: no outside requests). */
  private static realRadio(): boolean {
    return typeof location === 'undefined' || new URLSearchParams(location.search).get('live') !== 'off';
  }

  /** A call on the police radio in the player's car: its length in seconds, 0 while it still loads. */
  policeCall(call: PoliceCall, rnd: () => number): number {
    const long = this.ctx ? this.police.say(call, rnd) : 0;
    if (long) this.city.heard.add('police radio');
    return long;
  }

  /** Whether someone is speaking on it now. */
  get policeSpeaking(): boolean {
    return this.ctx !== null && this.police.speaking;
  }

  /** Whoever is speaking on it is cut off. */
  policeHush(): void {
    if (this.ctx) this.police.hush();
  }

  private static sirenParam(): string | undefined {
    if (typeof location === 'undefined') return undefined;
    const q = new URLSearchParams(location.search).get('siren');
    return q !== null && Object.hasOwn(CLIP_SOUNDS, q) ? q : undefined;
  }

  /** Play another police siren's recording from now on (the sound lab). */
  useSiren(id: string): void {
    if (id === this.sirenId || !Object.hasOwn(CLIP_SOUNDS, id)) return;
    this.sirenId = id;
    if (!this.ctx) return;
    this.siren.mute();
    this.siren = new RecordedLoop(this.ctx, this.bank, CLIP_SOUNDS[id], this.master);
    const file = CLIP_SOUNDS[id]?.file;
    if (file) this.bank.preload([file]);
  }

  private static engineParam(): string | undefined {
    if (typeof location === 'undefined') return undefined;
    const q = new URLSearchParams(location.search).get('engine');
    return q === null ? undefined : q === 'synth' ? '' : q;
  }

  /** Tyres squealing on the asphalt while the car slides, 0..1 (a recording; filtered noise while it loads). */
  setSkid(intensity: number): void {
    this.skidLevel = clamp01(intensity);
  }

  /** A water cannon spraying, 0..1 (the nearest one: louder in it, or near where it lands). */
  setWater(level: number): void {
    this.waterLevel = clamp01(level);
  }

  /** The tune of the nearest van that plays one (`TUNES`), 0..1; '' none. It goes on from where it was. */
  setTune(id: string, level: number): void {
    if (id !== this.tuneId) this.tuneAt = 0;
    this.tuneId = id;
    this.tuneLevel = clamp01(level);
  }

  /** A music box: each note as its time comes. */
  private playTune(dt: number): void {
    const tune = TUNES[this.tuneId];
    this.tuneWait -= dt;
    if (!tune || this.tuneWait > 0) return;
    const [note, beats] = tune.notes[this.tuneAt]!;
    const g = this.tuneLevel * tune.level;
    if (note !== null && g > 0.002) {
      const f = 1046.5 * 2 ** (note / 12);
      this.tone('sine', f, f, 0.7, g, this.sfx);
      this.tone('triangle', f * 2, f * 2, 0.25, g * 0.3, this.sfx);
      this.tone('sine', f * 4, f * 4, 0.06, g * 0.25, this.sfx);
    }
    this.tuneAt = (this.tuneAt + 1) % tune.notes.length;
    this.tuneWait = beats * tune.beat + (this.tuneAt ? 0 : tune.rest);
  }

  /** One recorded sound by its id, as it is (the sound lab). */
  sample(id: string): void {
    if (!this.ctx) return;
    if (!this.city.hit(id, 0.8, 0, 1, this.sfx)) this.city.clip(id, 0.8, 0);
  }

  /** The city around the player this moment (`CitySound`); null while paused. */
  setCity(scene: CityScene | null): void {
    this.scene = scene;
  }

  /** Siren loudness 0..1 (the nearest car with its siren on), and which recording it plays. */
  setSiren(level: number, id?: string): void {
    this.sirenLevel = clamp01(level);
    if (id && !this.forcedSiren && level > 0) this.useSiren(id);
  }

  /**
   * The engines of the cars around the player, each from its recording, by where it is
   * (`CITY_SOUND.traffic`): a car keeps its voice while it is among them, a new one takes
   * a voice let go.
   */
  setTraffic(cars: readonly TrafficEngine[]): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const cfg = CITY_SOUND.traffic;
    while (this.traffic.length < (TOUCH_FIRST ? cfg.voices.phone : cfg.voices.computer)) {
      const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
      pan?.connect(this.city.bus);
      this.traffic.push({ engine: new LoopEngine(ctx, pan ?? this.city.bus, this.bank), pan, key: 0 });
    }
    const t = ctx.currentTime;
    const free = this.traffic.filter((v) => !cars.some((c) => c.key === v.key));
    for (const c of cars) {
      const v = this.traffic.find((o) => o.key === c.key) ?? free.shift();
      if (!v) continue;
      v.key = c.key;
      const sp = this.spatial(c.x, c.y, cfg.reach * M);
      v.pan?.pan.setTargetAtTime(sp.pan, t, 0.1);
      if (v.engine.set(true, c.id, c.rpm, c.load, c.gear, c.loud * cfg.level * sp.vol)) this.city.heard.add('traffic-engine');
    }
    for (const v of free) {
      v.key = 0;
      v.engine.set(false, undefined, 0, 0, 0, 0);
    }
  }
  /** A booth's ring: loudness 0..1 (proximity). */
  setPhoneRing(level: number): void {
    this.ringLevel = clamp01(level);
  }

  /**
   * The line between phone booths, by its own clock in seconds (-1: silent): a number dialled,
   * then a hum that climbs under faster and faster tones of data, to the rush of the flight.
   */
  setLine(t: number): void {
    if (t >= 0 && this.lineT < 0) {
      this.lineWait = 0;
      this.lineNote = 0;
    }
    this.lineT = t;
  }

  /** Out of the line at the other booth: the rush falls away into a thump, and three notes say there. */
  lineOut(): void {
    if (!this.ctx) return;
    this.tone('sine', 170, 36, 0.55, 0.34, this.sfx, 0, 0.006);
    this.tone('sawtooth', 2400, 180, 0.42, 0.07, this.sfx);
    this.noise(0.5, 5200, 0.16, this.sfx, 'bandpass', 0.7);
    [659.25, 987.77, 1318.5].forEach((f, i) => this.tone('triangle', f, f, 0.45, 0.1, this.sfx, 0.12 + i * 0.07, 0.008));
  }

  /** The line's part of `update`. */
  private playLine(dt: number, now: number): void {
    const t = this.lineT;
    if (t < 0) {
      this.lineGain.gain.setTargetAtTime(0, now, 0.04);
      return;
    }
    // the hum: from a mains drone up three and a half octaves by the end
    const f = 62 * Math.pow(2, Math.min(t, 5.5) * 0.7);
    this.lineOsc.frequency.setTargetAtTime(f, now, 0.05);
    this.lineOsc2.frequency.setTargetAtTime(f * 1.498, now, 0.05);
    this.lineFilter.frequency.setTargetAtTime(260 + t * t * 150, now, 0.05);
    this.lineGain.gain.setTargetAtTime(clamp01((t - 0.9) / 1.6) * 0.05 + clamp01((t - 3.2) / 1.5) * 0.05, now, 0.08);
    this.lineWait -= dt;
    if (this.lineWait > 0) return;
    const n = this.lineNote++;
    if (t < 1.05 && n < 8) {
      // the number: eight keys of a phone's dial, two tones each
      const key = (n * 5 + 3) % 12;
      this.tone('sine', DIAL_ROWS[key % 4]!, DIAL_ROWS[key % 4]!, 0.075, 0.07, this.sfx, 0, 0.004);
      this.tone('sine', DIAL_COLS[key % 3]!, DIAL_COLS[key % 3]!, 0.075, 0.07, this.sfx, 0, 0.004);
      this.lineWait = Math.max(this.lineWait, -0.1) + 0.115;
      return;
    }
    // data: short square tones, nearer together and higher as the line climbs
    const step = (n * 7 + ((n * n) % 5) * 3) % 12;
    const note = 880 * Math.pow(2, step / 12 + Math.min(t, 5) * 0.22);
    this.tone('square', note, note * (n % 3 === 0 ? 0.5 : 1), 0.035, 0.022 + clamp01(t / 5) * 0.02, this.sfx, 0, 0.002);
    this.lineWait = Math.max(this.lineWait, -0.1) + Math.max(0.04, 0.17 - t * 0.028);
  }

  /** Per-frame scheduler for the patterned sounds (siren tones, phone bell). */
  update(dt: number): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (this.scene) this.city.update(dt, this.scene);
    else this.city.quiet(dt);
    const k = this.skidLevel;
    const squeal = this.tyres.set(k > 0.04 ? k * 0.45 : 0, dt, 0.9 + k * 0.2, 0.06);
    this.skidGain.gain.setTargetAtTime(squeal ? 0 : k * 0.2, t, 0.05);
    this.skidFilter.frequency.setTargetAtTime(1500 + k * 900, t, 0.08);
    this.waterGain.gain.setTargetAtTime(this.waterLevel * 0.16, t, 0.12);
    const wail = this.siren.set(this.sirenLevel * 0.4, dt, 1, 0.15);
    this.sirenGain.gain.setTargetAtTime(wail ? 0 : this.sirenLevel * 0.055, t, 0.12);
    if (this.sirenLevel > 0.01) {
      // the stand-in while the recording loads: a wail, up and down every 5.4 s
      this.sirenPhase = (this.sirenPhase + dt / 5.4) % 1;
      const up = this.sirenPhase < 0.5 ? this.sirenPhase * 2 : 2 - this.sirenPhase * 2;
      this.sirenOsc.frequency.setTargetAtTime(600 + 800 * up, t, 0.03);
    }
    if (this.ringLevel > 0.02) {
      this.ringTimer -= dt;
      if (this.ringTimer <= 0) {
        this.ringTimer = 2.4;
        // retro bell: two bursts of a 20 Hz-trilled dual tone
        for (let burst = 0; burst < 2; burst++) {
          for (let i = 0; i < 8; i++) {
            const at = burst * 0.55 + i * 0.05;
            this.tone('sine', 1480, 1480, 0.04, this.ringLevel * 0.1, this.sfx, at, 0.003);
            this.tone('sine', 1220, 1220, 0.04, this.ringLevel * 0.08, this.sfx, at + 0.025, 0.003);
          }
        }
      }
    } else this.ringTimer = Math.min(this.ringTimer, 0.3);
    this.playLine(dt, t);
    this.playTune(dt);
  }

  /** Silence the looping voices (pause / menu). */
  quiet(): void {
    this.setEngine(false);
    this.setSkid(0);
    this.setTraffic([]);
    this.scene = null;
    this.sirenLevel = 0;
    this.ringLevel = 0;
    this.lineT = -1;
    this.waterLevel = 0;
    this.tuneId = '';
    if (!this.ctx) return;
    // at once: a hidden page gets no more frames to fade them in
    const t = this.ctx.currentTime;
    this.sirenGain.gain.setTargetAtTime(0, t, 0.05);
    this.lineGain.gain.setTargetAtTime(0, t, 0.05);
    this.skidGain.gain.setTargetAtTime(0, t, 0.05);
    this.waterGain.gain.setTargetAtTime(0, t, 0.05);
    this.radio.stop();
    this.police.hush();
    this.siren.mute();
    this.tyres.mute();
    this.city.mute();
  }
}

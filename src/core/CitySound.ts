import { CITY_SOUND, type HourCurve } from '../data/citySounds';
import { CLIP_SOUNDS, HIT_SOUNDS, type ClipSound } from '../data/sounds';
import { clamp01 } from './math';
import type { SoundBank } from './SoundBank';

/** What the city around the player is like this moment, for its sound. */
export interface CityScene {
  /** The game's hour, 0–24. */
  hour: number;
  /** Share of the traffic that is out (`DayClock.traffic`). */
  traffic: number;
  /** People near the player: 0 none … 1 a crowd. */
  people: number;
  indoors: boolean;
  inCar: boolean;
  /** The hero's feet: 0 standing (or driving), 1 walking, 2 running. */
  steps: 0 | 1 | 2;
}

/** `curve` (in order of the hour) at `hour`, round the clock (after the last keyframe comes the first). */
export function hourWeight(curve: HourCurve, hour: number): number {
  if (curve.length <= 1) return curve[0]?.[1] ?? 0;
  const pts = curve;
  const h = ((hour % 24) + 24) % 24;
  let i = pts.length - 1;
  for (let k = 0; k < pts.length; k++) if (pts[k]![0] <= h) i = k;
  const a = pts[i]!,
    b = pts[(i + 1) % pts.length]!;
  const span = (((b[0] - a[0]) % 24) + 24) % 24 || 24;
  const t = ((((h - a[0]) % 24) + 24) % 24) / span;
  return a[1] + (b[1] - a[1]) * t;
}

/** A recorded loop whose loudness (and pitch) follow the game: a city bed, tyres, a siren. */
export class RecordedLoop {
  private src: AudioBufferSourceNode | null = null;
  private readonly gain: GainNode;
  private quietFor = 0;
  private readonly file: string | undefined;
  /** Where the seamless loop is in the file, seconds (the file pads it on both sides). */
  private readonly loop: [number, number] | undefined;

  constructor(
    private readonly ctx: AudioContext,
    private readonly bank: SoundBank,
    sound: ClipSound | undefined,
    dest: AudioNode,
  ) {
    this.file = sound?.file;
    this.loop = sound?.loop;
    this.gain = ctx.createGain();
    this.gain.gain.value = 0;
    this.gain.connect(dest);
  }

  /**
   * Play at `level` (0 = silent), its pitch moved by `rate`. Answers whether the recording
   * is playing, so a caller can sound its stand-in while it loads.
   */
  set(level: number, dt: number, rate = 1, smooth = 0.25): boolean {
    if (!this.file) return false;
    const t = this.ctx.currentTime;
    if (level > 0.001) {
      this.quietFor = 0;
      if (!this.src) {
        const buf = this.bank.get(this.file);
        if (!buf) return false;
        const src = (this.src = this.ctx.createBufferSource());
        src.buffer = buf;
        src.loop = true;
        const [a, b] = this.loop ?? [0, buf.duration];
        src.loopStart = a;
        src.loopEnd = b;
        src.connect(this.gain);
        // a bed starts anywhere in its loop, so the city never begins the same way
        src.start(t, a + Math.random() * (b - a));
      }
      this.src.playbackRate.setTargetAtTime(rate, t, 0.08);
    } else if (this.src && (this.quietFor += dt) > Math.max(3, 6 * smooth)) {
      // faded out for a while: stop it, and let a long recording go after two minutes
      this.src.stop();
      this.src.disconnect();
      this.src = null;
    } else if (!this.src && (this.quietFor += dt) > 120) this.bank.drop(this.file);
    this.gain.gain.setTargetAtTime(level, t, smooth);
    return !!this.src;
  }

  /** Silent at once (the page hides, the game pauses): `set` brings it back. */
  mute(): void {
    const t = this.ctx.currentTime;
    this.gain.gain.cancelScheduledValues(t);
    this.gain.gain.setTargetAtTime(0, t, 0.03);
  }
}

/**
 * The city around the player, from real recordings (`src/data/citySounds.ts`): beds that
 * follow the hour (traffic far off, birds in the morning, crickets at night, people's
 * voices where people are), now and then a dog, crows or a far siren from somewhere
 * around, and the hero's own steps. Heard dull and low from inside a room or a car.
 * View only: `Math.random` picks which recording and when.
 */
export class CitySound {
  /** The street: what is heard through it is muffled in a car or a room. */
  readonly bus: GainNode;
  private readonly muffle: BiquadFilterNode;
  private readonly beds: RecordedLoop[];
  private readonly bedIds: string[];
  private readonly callIn: number[];
  private readonly callNext: (string | undefined)[] = [];
  private stepIn = 0;
  /** The hit each sound played last (never the same twice running), and when and how loud. */
  private readonly last = new Map<string, { k: number; at: number; level: number }>();
  /** Every recording heard so far, by id (for the smoke test and the curious). */
  readonly heard = new Set<string>();

  constructor(
    private readonly ctx: AudioContext,
    master: AudioNode,
    /** Where the player's own sounds go, never muffled (the steps). */
    private readonly dry: AudioNode,
    private readonly bank: SoundBank,
  ) {
    this.muffle = ctx.createBiquadFilter();
    this.muffle.type = 'lowpass';
    this.muffle.frequency.value = 20000;
    this.bus = ctx.createGain();
    this.bus.connect(this.muffle).connect(master);
    this.beds = CITY_SOUND.beds.map((b) => new RecordedLoop(ctx, bank, CLIP_SOUNDS[b.sound], this.bus));
    this.bedIds = CITY_SOUND.beds.map((b) => b.sound);
    this.callIn = CITY_SOUND.calls.map((c) => c.every[0] * Math.random());
    // the short ones are small: have them ready (a call loads a little before it sounds)
    const st = CITY_SOUND.steps;
    bank.preload(
      [st.walk, st.run, CITY_SOUND.door, CITY_SOUND.crash, CITY_SOUND.knock]
        .map((id) => HIT_SOUNDS[id]?.file)
        .filter((f): f is string => !!f),
    );
  }

  update(dt: number, s: CityScene): void {
    const t = this.ctx.currentTime;
    const m = s.indoors ? CITY_SOUND.muffle.indoors : s.inCar ? CITY_SOUND.muffle.car : null;
    this.bus.gain.setTargetAtTime(m ? m.level : 1, t, 0.3);
    this.muffle.frequency.setTargetAtTime(m ? m.hz : 20000, t, 0.3);

    CITY_SOUND.beds.forEach((b, i) => {
      let w = hourWeight(b.hours, s.hour) * b.level;
      if (b.traffic) w *= 0.4 + 0.6 * clamp01(s.traffic);
      if (b.people) w *= s.indoors ? 0 : clamp01(s.people);
      if (this.beds[i]!.set(w, dt, 1, 1.2) && w > 0.001) this.heard.add(this.bedIds[i]!);
    });

    CITY_SOUND.calls.forEach((c, i) => {
      const w = hourWeight(c.hours, s.hour);
      if (w < 0.05) return;
      this.callIn[i]! -= dt * w;
      const id = (this.callNext[i] ??= c.sounds[Math.floor(Math.random() * c.sounds.length)]!);
      const file = CLIP_SOUNDS[id]?.file;
      if (this.callIn[i]! > 6) return;
      // load it a few seconds ahead; once heard, let it go (a phone has little memory)
      if (file) this.bank.preload([file]);
      if (this.callIn[i]! > 0) return;
      this.callIn[i] = c.every[0] + Math.random() * (c.every[1] - c.every[0]);
      this.callNext[i] = undefined;
      this.clip(id, c.level * (0.55 + 0.45 * Math.random()), Math.random() * 1.4 - 0.7);
      if (file) this.bank.drop(file);
    });

    const st = CITY_SOUND.steps;
    if (s.steps && !s.inCar) {
      this.stepIn -= dt;
      if (this.stepIn <= 0) {
        this.stepIn = (s.steps === 2 ? st.runEvery : st.walkEvery) * (0.94 + 0.12 * Math.random());
        this.hit(s.steps === 2 ? st.run : st.walk, st.level * (0.8 + 0.2 * Math.random()), 0, 0.94 + 0.12 * Math.random(), this.dry);
      }
    } else this.stepIn = 0.12;
  }

  /** Fade the beds out (pause, menu); silent long enough, they stop. */
  quiet(dt: number): void {
    for (const b of this.beds) b.set(0, dt, 1, 0.1);
  }

  /** Silent at once (the page hides). */
  mute(): void {
    for (const b of this.beds) b.mute();
  }

  /** A long recording once, from a direction (`pan`), through the city's bus. */
  clip(id: string, level: number, pan: number): void {
    const sound = CLIP_SOUNDS[id];
    const buf = sound && this.bank.get(sound.file);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.value = level;
    src.connect(g).connect(this.panned(pan, this.bus));
    src.start();
    this.heard.add(id);
  }

  private panned(pan: number, dest: AudioNode): AudioNode {
    if (!pan || typeof this.ctx.createStereoPanner !== 'function') return dest;
    const p = this.ctx.createStereoPanner();
    p.pan.value = pan;
    p.connect(dest);
    return p;
  }

  /**
   * One of the hits in `id` (a step, a door, a knock), never the same one twice running,
   * at `level` and `rate`, into `dest`. Within `gap` seconds of the last one only a louder
   * one sounds (a car scraping along a wall is one crash, not a pile of them). False while
   * the recording loads.
   */
  hit(id: string, level: number, pan: number, rate: number, dest: AudioNode, gap = 0): boolean {
    const sound = HIT_SOUNDS[id];
    const buf = sound && this.bank.get(sound.file);
    if (!buf || !sound.hits.length) return false;
    const now = this.ctx.currentTime;
    const last = this.last.get(id);
    if (last && now - last.at < gap && level <= last.level * 1.3) return true;
    let k = Math.floor(Math.random() * sound.hits.length);
    if (k === last?.k && sound.hits.length > 1) k = (k + 1) % sound.hits.length;
    this.last.set(id, { k, at: now, level });
    const [a, b] = sound.hits[k]!;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = level;
    src.connect(g).connect(this.panned(pan, dest));
    src.start(this.ctx.currentTime, a, b - a);
    this.heard.add(id);
    return true;
  }
}

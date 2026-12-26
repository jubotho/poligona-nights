import { RADIO, RADIO_PAD, RADIO_PIECE, STATION_BY_ID } from '../data/radio';
import { LiveRadio } from './LiveRadio';
import { onAir, pieceLength } from './radioDial';
import type { OnAir } from './radioDial';
import { SoundBank } from './SoundBank';

/** One piece laid a hair over the next (s), so that no seam is heard. */
const SEAM = 0.012;
/** The next piece is fetched this long before it is due, and put in the queue this long before (s). */
const FETCH = 9;
const QUEUE = 3;
/**
 * Further than this from the programme (s; a page that stood still), the station is tuned in
 * again. Wide: a slow page's clock runs a little behind for a while, and a jump is heard
 * where a few seconds' difference is not.
 */
const DRIFT = 8;

/** A station being heard: its pieces one after another, each at its moment by the audio clock. */
interface Tuned {
  id: string;
  gain: GainNode;
  /** The audio clock when the programme's clock was zero. */
  zero: number;
  /** The programme's time the next piece begins at, and until when what is queued plays. */
  next: number;
  playing: { src: AudioBufferSourceNode; file: string }[];
}

/**
 * Plays a radio station in the player's car (`src/data/radio.ts`): the piece of the track
 * that is on now, from the very moment it is at, and the next ones after it without a gap.
 * Only a piece or two is in memory at a time. Stepping out, it goes dull, as through a
 * closed door, and fades. A real station is heard live (`LiveRadio`); while it cannot be
 * had, a station of ours plays in its place (`standIn`). View only: what is on is worked out from the clock it is given.
 */
export class RadioPlayer {
  private readonly bank: SoundBank;
  private readonly tone: BiquadFilterNode;
  private readonly out: GainNode;
  private tuned: Tuned | null = null;
  /** The piece asked for and not played yet: the only one held. */
  private asked = '';
  private readonly live: LiveRadio;
  /** Something is heard: not while a piece loads or a real station is being reached. */
  heard = false;

  /** `real`: whether real stations may be asked for at all. */
  constructor(
    private readonly ctx: AudioContext,
    dest: AudioNode,
    private readonly real = true,
  ) {
    this.bank = new SoundBank(ctx);
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.Q.value = 0.5;
    this.tone.frequency.value = 18000;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.tone.connect(this.out).connect(dest);
    this.live = new LiveRadio(ctx, this.tone);
  }

  /** The song a live station says it plays now, '' when it does not say. */
  get title(): string {
    return this.live.title;
  }

  /** The station `id` as it is at `time` (the world's clock) and this loud; '' : nothing. Called every step. Answers which station it is on: another one while a real one cannot be had. */
  set(id: string, time: number, level: number): string {
    const t = this.ctx.currentTime;
    if (!id) {
      this.want('');
      if (this.tuned || this.live.heard) {
        // out of the car: through its door, then gone
        this.tone.frequency.setTargetAtTime(420, t, 0.12);
        this.out.gain.setTargetAtTime(0, t, RADIO.leaving / 3);
      }
      if (this.tuned) this.drop(this.tuned, RADIO.leaving);
      this.live.leave(RADIO.leaving);
      this.heard = false;
      return '';
    }
    this.tone.frequency.setTargetAtTime(18000, t, 0.1);
    this.out.gain.setTargetAtTime(level, t, 0.15);
    const station = STATION_BY_ID[id];
    if (!station?.live) this.live.leave(0.3);
    else if (this.real && this.live.play(station.live)) {
      this.want('');
      if (this.tuned) this.fade(this.tuned);
      this.heard = this.live.heard;
      return id;
    }
    const ours = station?.standIn ?? id;
    this.heard = this.own(ours, time);
    return ours;
  }

  /** A station with music of ours; false while its piece loads. */
  private own(id: string, time: number): boolean {
    if (this.tuned && (this.tuned.id !== id || Math.abs(this.ctx.currentTime - this.tuned.zero - time) > DRIFT)) this.fade(this.tuned);
    const on = this.tuned ?? this.tune(id, time);
    if (!on) return false;
    this.queue(on);
    return true;
  }

  /** Silent at once (the page hides, the game pauses); the programme goes on without it. */
  stop(): void {
    this.want('');
    this.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
    if (this.tuned) this.drop(this.tuned, 0.25);
    this.live.leave(0.25);
    this.heard = false;
  }

  /** A piece's sound, null while it loads; one asked for before and never played goes. */
  private want(file: string): AudioBuffer | null {
    if (this.asked && this.asked !== file) this.bank.drop(this.asked);
    this.asked = file;
    return file ? this.bank.get(file) : null;
  }

  /** In the middle of the piece that is on now, once it has loaded. */
  private tune(id: string, time: number): Tuned | null {
    const now = onAir(id, time);
    if (!now || !this.want(now.track.files[now.piece]!)) return null;
    const t = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(1, t + 0.25);
    gain.connect(this.tone);
    const begins = time - (now.at - now.piece * RADIO_PIECE);
    this.tuned = { id, gain, zero: t - time, next: begins, playing: [] };
    this.play(this.tuned, now, now.at - now.piece * RADIO_PIECE);
    return this.tuned;
  }

  /** The piece after the ones queued: fetched ahead, then given its moment. */
  private queue(on: Tuned): void {
    const due = on.zero + on.next - this.ctx.currentTime;
    if (due > FETCH) return;
    // a hair into it: the programme's time at a seam may round to either side
    const now = onAir(on.id, on.next + 0.02);
    if (!now || !this.want(now.track.files[now.piece]!)) return;
    if (due > QUEUE) return;
    // it loaded too late: from as far in as it should be by now
    const late = Math.max(0, -due);
    if (late < pieceLength(now.track, now.piece) - 0.1) this.play(on, now, late);
    else on.next += pieceLength(now.track, now.piece);
  }

  /** `from` seconds into a piece, at the moment the programme has it there. */
  private play(on: Tuned, now: OnAir, from: number): void {
    const file = now.track.files[now.piece]!;
    const buf = this.bank.get(file)!;
    const long = pieceLength(now.track, now.piece) - from;
    const at = Math.max(this.ctx.currentTime, on.zero + on.next + from);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(1, at + SEAM);
    g.gain.setValueAtTime(1, at + long);
    g.gain.linearRampToValueAtTime(0, at + long + SEAM);
    src.connect(g).connect(on.gain);
    src.start(at, RADIO_PAD + from, long + SEAM);
    const one = { src, file };
    on.playing.push(one);
    src.onended = () => {
      src.disconnect();
      g.disconnect();
      on.playing = on.playing.filter((p) => p !== one);
    };
    // the playing source keeps its sound: the bank may let it go
    this.want('');
    on.next += from + long;
  }

  /** Off this station, on to another. */
  private fade(on: Tuned): void {
    on.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    this.drop(on, 0.3);
  }

  /** Stops what a station has playing and queued, `after` seconds from now. */
  private drop(on: Tuned, after: number): void {
    for (const p of on.playing) p.src.stop(this.ctx.currentTime + after);
    setTimeout(() => on.gain.disconnect(), (after + 0.2) * 1000);
    this.tuned = null;
  }
}

import { RADIO } from '../data/radio';
import type { LiveStream } from '../data/radio';
import { FrameReader, IcyReader } from './liveFrames';
import type { LivePiece } from './liveFrames';

/** One piece laid a hair over the next (s), so that no seam is heard. */
const SEAM = 0.012;
/** So long on one station of the dial before it is asked for (s): one passed by costs its server nothing. */
const SETTLE = 0.5;
/** Seconds of sound in hand before it starts, and at most (a server that sends ahead of time). */
const READY = 1.9;
const AHEAD = 40;
/** So long without a sound (s) and the station counts as gone: at first, and once it has been heard. */
const FIRST = 4.5;
const PATIENCE = 6;
/** One that played so long (s) and broke off is asked again at once. */
const PLAYED = 15;
/** One that was gone is asked again after so long (s), its stand-in playing meanwhile. */
const REST = 60;
/** A line too slow for the sound: it has stopped more than so many times in a minute. */
const STOPS = 3;

/** One line to a station: its sound as it comes, and what of it is laid on the audio clock. */
interface Line {
  url: string;
  ends: AbortController;
  gain: GainNode;
  /** The station's own gain (`loudness`). */
  level: number;
  /** Pieces waiting for the sound to start or start again, and the audio clock where the next one goes (0: it has not started). */
  waiting: { buffer: AudioBuffer; piece: LivePiece }[];
  next: number;
  /** What is laid and not over. */
  laid: Set<AudioBufferSourceNode>;
  /** The audio clock when it was asked for, when it was first heard (0: not yet), and when it had to stop and wait. */
  asked: number;
  heard: number;
  stops: number[];
  over: boolean;
  /** The dial has just left it: until this ends it, the dial may come back. */
  leaving: ReturnType<typeof setTimeout> | null;
}

/**
 * Plays a real station live (`live` on its entry in `src/data/radio.ts`). The page reads the
 * stream itself, cuts it into pieces of a second (`liveFrames.ts`), and lays them one after
 * another by the audio clock, as the game's own music is played: so it can be muffled and
 * turned down on every phone. `play` answers whether the station is to be had: while it is
 * not, `RadioPlayer` plays its stand-in, and it is asked again now and then. View only.
 */
export class LiveRadio {
  private line: Line | null = null;
  /** The station the dial is on, since when, and whether its stand-in plays. */
  private url = '';
  private since = 0;
  private gone = false;
  /** Stations given up lately: until when. */
  private readonly resting = new Map<string, number>();
  /** The song it says it plays now ('' : it does not say). */
  title = '';

  constructor(
    private readonly ctx: AudioContext,
    private readonly dest: AudioNode,
  ) {}

  /** Called every step while the dial is on it: false while it cannot be had. */
  play(live: LiveStream): boolean {
    const t = this.ctx.currentTime;
    if (this.url !== live.url) {
      if (this.line && this.line.url !== live.url) this.hangUp(0.3);
      this.url = live.url;
      this.since = t;
      this.gone = t < (this.resting.get(live.url) ?? 0);
    }
    const line = this.line;
    if (!line) {
      if (this.gone ? t >= (this.resting.get(live.url) ?? 0) : t - this.since > SETTLE) this.ask(live);
      return !this.gone;
    }
    if (line.leaving !== null) this.stay(line);
    if (this.heard) this.gone = false;
    const slow = line.stops.length > STOPS;
    const silent = t - Math.max(line.asked, line.next);
    // what is laid already is played to its end
    if (!slow && silent < (line.over ? 0 : line.heard ? PATIENCE : FIRST)) return !this.gone;
    // broken off, or fallen silent all at once; one that has been stopping is too slow for it
    const again = (line.over || !line.stops.length) && line.heard > 0 && t - line.heard > PLAYED;
    this.hangUp(0.1);
    if (!again) {
      this.gone = true;
      this.resting.set(live.url, t + REST);
    }
    return !this.gone;
  }

  /** It is heard this moment. */
  get heard(): boolean {
    return this.line !== null && this.line.next > this.ctx.currentTime;
  }

  /** The dial is off it: it fades, and its server is let go in so many seconds, unless the dial comes back before that. */
  leave(after: number): void {
    this.url = '';
    const line = this.line;
    if (!line || line.leaving !== null) return;
    line.gain.gain.setTargetAtTime(0, this.ctx.currentTime + Math.max(0, after - 0.3), 0.08);
    line.leaving = setTimeout(() => this.line === line && this.hangUp(0.05), after * 1000);
  }

  private stay(line: Line): void {
    if (line.leaving !== null) clearTimeout(line.leaving);
    line.leaving = null;
    const t = this.ctx.currentTime;
    line.gain.gain.cancelScheduledValues(t);
    line.gain.gain.setTargetAtTime(line.level, t, 0.05);
  }

  /** Its server is let go at once, and what is laid stops in so many seconds. */
  private hangUp(after: number): void {
    const line = this.line;
    this.line = null;
    this.title = '';
    if (!line) return;
    if (line.leaving !== null) clearTimeout(line.leaving);
    line.ends.abort();
    const t = this.ctx.currentTime;
    line.gain.gain.cancelScheduledValues(t);
    line.gain.gain.setTargetAtTime(0, t, after / 4);
    for (const src of line.laid) src.stop(t + after);
    setTimeout(() => line.gain.disconnect(), (after + 0.2) * 1000);
  }

  private ask(live: LiveStream): void {
    const gain = this.ctx.createGain();
    const level = (gain.gain.value = 10 ** ((RADIO.loudness - live.loudness) / 20));
    gain.connect(this.dest);
    const line: Line = { url: live.url, ends: new AbortController(), gain, level, waiting: [], next: 0, laid: new Set(), asked: this.ctx.currentTime, heard: 0, stops: [], over: false, leaving: null };
    this.line = line;
    this.listen(line, live).catch(() => {}).finally(() => (line.over = true));
  }

  private async listen(line: Line, live: LiveStream): Promise<void> {
    const res = await fetch(line.url, { signal: line.ends.signal, cache: 'no-store', credentials: 'omit', headers: live.titles ? { 'Icy-MetaData': '1' } : {} });
    if (!res.ok || !res.body) return;
    const words = new IcyReader(live.titles ? Number(res.headers.get('icy-metaint')) || 0 : 0, (title) => {
      if (this.line === line) this.title = title;
    });
    const frames = new FrameReader();
    const from = res.body.getReader();
    for (;;) {
      const { done, value } = await from.read();
      if (done || this.line !== line) return;
      for (const sound of words.push(value))
        for (const piece of frames.push(sound)) {
          // a piece this browser cannot decode is left out: a second missing, not the end of the station
          const buffer = await this.ctx.decodeAudioData(piece.bytes.buffer as ArrayBuffer).catch(() => null);
          if (this.line !== line) return;
          if (buffer) this.lay(line, buffer, piece);
        }
    }
  }

  /** A piece after the ones laid already; at the start, and after a gap, once enough is in hand. */
  private lay(line: Line, buffer: AudioBuffer, piece: LivePiece): void {
    const t = this.ctx.currentTime;
    if (line.next > t + AHEAD) return;
    line.waiting.push({ buffer, piece });
    if (line.next < t + 0.02) {
      // after a stop, more in hand than the time before
      if (line.waiting.reduce((s, w) => s + w.piece.long, 0) < READY * (1 + line.stops.length)) return;
      if (line.heard) line.stops = [...line.stops.filter((at) => t - at < 60), t];
      line.next = t + 0.05;
      line.heard ||= t;
    }
    for (const w of line.waiting) {
      // what a decoder leaves out or adds at the front moves the piece's own sound by as much
      const from = Math.max(0, w.piece.lead - (w.piece.whole - w.buffer.duration));
      const src = this.ctx.createBufferSource();
      src.buffer = w.buffer;
      const g = this.ctx.createGain();
      const at = line.next,
        end = at + w.piece.long;
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(1, at + SEAM);
      g.gain.setValueAtTime(1, end);
      g.gain.linearRampToValueAtTime(0, end + SEAM);
      src.connect(g).connect(line.gain);
      src.start(at, from, w.piece.long + SEAM);
      line.laid.add(src);
      src.onended = () => {
        line.laid.delete(src);
        src.disconnect();
        g.disconnect();
      };
      line.next = end;
    }
    line.waiting.length = 0;
  }
}

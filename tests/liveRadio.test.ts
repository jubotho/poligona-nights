import { afterEach, describe, expect, it, vi } from 'vitest';
import { LiveRadio } from '../src/core/LiveRadio';
import { FrameReader, IcyReader, frameAt } from '../src/core/liveFrames';
import type { LivePiece } from '../src/core/liveFrames';
import type { LiveStream } from '../src/data/radio';

/** An AAC frame (ADTS, 44.1 kHz) of `size` bytes, its sound all `fill`. */
function aac(size: number, fill: number): Uint8Array {
  const f = new Uint8Array(size).fill(fill);
  f.set([0xff, 0xf1, 0x50, 0x80 | (size >> 11), (size >> 3) & 255, ((size & 7) << 5) | 0x1f, 0xfc]);
  return f;
}
const glue = (list: Uint8Array[]): Uint8Array => Uint8Array.from(list.flatMap((b) => [...b]));
const cutInto = (b: Uint8Array, n: number): Uint8Array[] => Array.from({ length: Math.ceil(b.length / n) }, (_, i) => b.subarray(i * n, (i + 1) * n));

describe('a live station\'s stream, cut into pieces (core/liveFrames.ts)', () => {
  it('reads the frames\' headers: AAC, MP3, and nothing else', () => {
    expect(frameAt(aac(371, 7), 0)).toMatchObject({ size: 371, seconds: 1024 / 44100 });
    const mp3 = Uint8Array.from([0xff, 0xfb, 0x90, 0, 0, 0, 0, 0]); // MPEG 1 layer III, 128 kbps, 44.1 kHz
    expect(frameAt(mp3, 0)).toMatchObject({ size: 417, seconds: 1152 / 44100 });
    expect(frameAt(Uint8Array.from([0x49, 0x44, 0x33, 4, 0, 0, 0, 0]), 0)).toBeNull();
    expect(frameAt(Uint8Array.from([0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]), 0)).toBeNull();
  });

  it('gives whole frames, each once, with its neighbours round it, however the bytes arrive', () => {
    const frames = Array.from({ length: 200 }, (_, i) => aac(300 + (i % 40), i % 250));
    const stream = glue([Uint8Array.from([1, 2, 0xff, 0xf1, 3, 9]), ...frames]);
    const read = (n: number): LivePiece[] => {
      const r = new FrameReader();
      return cutInto(stream, n).flatMap((b) => r.push(b));
    };
    const pieces = read(1400);
    const s = 1024 / 44100;
    const pad = Math.round(pieces[0]!.lead / s),
      own = Math.round(pieces[0]!.long / s);
    expect(pieces.length).toBeGreaterThan(2);
    expect(pieces[0]!.whole).toBeCloseTo((own + 2 * pad) * s, 6);
    pieces.forEach((p, i) => expect(p.bytes).toEqual(glue(frames.slice(i * own, (i + 1) * own + 2 * pad))));
    expect(read(17)).toEqual(pieces);
  });

  it('takes the song\'s name out of the sound', () => {
    const said: string[] = [];
    const words = (t: string): Uint8Array => {
      const b = new TextEncoder().encode(t);
      const out = new Uint8Array(1 + Math.ceil(b.length / 16) * 16);
      out[0] = (out.length - 1) / 16;
      out.set(b, 1);
      return out;
    };
    const sound = Array.from({ length: 4 }, (_, i) => new Uint8Array(100).fill(i));
    const stream = glue([sound[0]!, words("StreamTitle='ФАКТОР - ПРИЯТЕЛИ';StreamUrl='';"), sound[1]!, Uint8Array.from([0]), sound[2]!, words("StreamTitle='Ain't\n No   Sunshine';"), sound[3]!]);
    for (const n of [1, 33, 1000]) {
      said.length = 0;
      const r = new IcyReader(100, (t) => said.push(t));
      expect(glue(cutInto(stream, n).flatMap((b) => r.push(b)))).toEqual(glue(sound));
      expect(said).toEqual(['ФАКТОР - ПРИЯТЕЛИ', "Ain't No Sunshine"]);
    }
    // one that carries none is all sound
    expect(new IcyReader(0, () => {}).push(sound[1]!)).toEqual([sound[1]]);
  });
});

/** A clock and just enough of Web Audio to lay pieces on. */
function fakeAudio() {
  const param = () => ({ value: 0, cancelScheduledValues() {}, setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {} });
  const laid: { at: number; long: number }[] = [];
  const node = <T extends object>(more: T) => ({ connect: (to: unknown) => to, disconnect() {}, ...more });
  const ctx = {
    currentTime: 0,
    createGain: () => node({ gain: param() }),
    createBufferSource: () => node({ start: (at: number, _from: number, long: number) => void laid.push({ at, long }), stop() {} }),
    decodeAudioData: (b: ArrayBuffer) => Promise.resolve({ duration: Math.round(b.byteLength / 300) * (1024 / 44100) }),
  };
  return { ctx, laid, dest: node({}) };
}
const LIVE: LiveStream = { url: 'https://radio.test/live', loudness: -12, titles: false };

describe('a real station in the car (core/LiveRadio.ts)', () => {
  afterEach(() => vi.unstubAllGlobals());

  /** `streams`: what each line to the station brings, null: it cannot be reached; then nothing more, the line open (`hold`) or broken off. */
  function radio(streams: (Uint8Array | null)[], hold: boolean) {
    const { ctx, laid, dest } = fakeAudio();
    const signals: AbortSignal[] = [];
    const asked = vi.fn((_url: string, init: { signal: AbortSignal }) => {
      signals.push(init.signal);
      const bytes = streams.shift();
      if (!bytes) return Promise.reject(new Error('no such station'));
      const body = new ReadableStream<Uint8Array>({
        start(c) {
          c.enqueue(bytes);
          if (!hold) c.close();
        },
      });
      return Promise.resolve(new Response(body));
    });
    vi.stubGlobal('fetch', asked);
    const live = new LiveRadio(ctx as unknown as AudioContext, dest as unknown as AudioNode);
    const run = async (seconds: number): Promise<boolean> => {
      let on = true;
      for (let i = 0; i < seconds * 10; i++) {
        ctx.currentTime += 0.1;
        on = live.play(LIVE);
        await new Promise((r) => setTimeout(r, 0));
      }
      return on;
    };
    return { live, laid, asked, signals, run };
  }
  const sound = (seconds: number): Uint8Array => glue(Array.from({ length: Math.ceil((seconds * 44100) / 1024) }, () => aac(300, 5)));

  it('is asked for only when the dial stays on it, then played without a gap, and let go when the dial leaves', async () => {
    const { live, laid, asked, signals, run } = radio([sound(8)], true);
    await run(0.3);
    expect(asked).not.toHaveBeenCalled();
    expect(await run(2)).toBe(true);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(live.heard).toBe(true);
    expect(laid.length).toBeGreaterThan(4);
    for (let i = 1; i < laid.length; i++) expect(laid[i]!.at - laid[i - 1]!.at).toBeCloseTo(1, 1);
    // back within the moment it takes to fade: the same line, no new one
    live.leave(0.3);
    await run(0.1);
    live.leave(0.05);
    expect(signals[0]!.aborted).toBe(false);
    await new Promise((r) => setTimeout(r, 90));
    expect(signals[0]!.aborted).toBe(true);
    expect(live.heard).toBe(false);
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it('that cannot be reached is given up at once, asked again a minute later, and back when it answers', async () => {
    const { live, asked, run } = radio([null, null, sound(8)], true);
    expect(await run(1.5)).toBe(false);
    live.leave(0.3);
    expect(await run(50)).toBe(false);
    expect(asked).toHaveBeenCalledTimes(1);
    expect(await run(15)).toBe(false);
    expect(asked).toHaveBeenCalledTimes(2);
    expect(await run(61)).toBe(true);
    expect(asked).toHaveBeenCalledTimes(3);
    expect(live.heard).toBe(true);
  });

  it('that takes the call and says nothing, or falls silent, is given up after a while', async () => {
    const mute = radio([new Uint8Array(1)], true);
    expect(await mute.run(4)).toBe(true);
    expect(await mute.run(2)).toBe(false);
    const stops = radio([sound(4)], true);
    expect(await stops.run(8)).toBe(true);
    expect(await stops.run(6)).toBe(false);
  });

  it('that breaks off after it has played is asked again at once, each time', async () => {
    const { live, asked, run } = radio([sound(20), sound(20), sound(20)], false);
    expect(await run(24)).toBe(true);
    expect(asked).toHaveBeenCalledTimes(2);
    expect(await run(20)).toBe(true);
    expect(asked).toHaveBeenCalledTimes(3);
    expect(live.heard).toBe(true);
  });

  it('that comes slower than it plays is given up, not left to stutter', async () => {
    const { run, asked } = radio([], true);
    let line: ReadableStreamDefaultController<Uint8Array> | null = null;
    asked.mockImplementation(() => Promise.resolve(new Response(new ReadableStream<Uint8Array>({ start: (c) => void (line = c) }))));
    let on = true;
    let seconds = 0;
    // six tenths of a second of sound every second
    for (; seconds < 90 && on; seconds++) {
      on = await run(1);
      try {
        line!.enqueue(sound(0.6));
      } catch {
        /* let go of */
      }
    }
    expect(on).toBe(false);
    expect(seconds).toBeGreaterThan(5);
    expect(asked).toHaveBeenCalledTimes(1);
  });
});

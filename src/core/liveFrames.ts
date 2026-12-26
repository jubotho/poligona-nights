/**
 * A live station's stream as it comes, made into pieces a browser can decode one by one
 * (`core/LiveRadio.ts`). No browser is trusted with the stream itself: on an iPhone what an
 * `<audio>` element plays from a live stream does not reach Web Audio, where the radio is
 * muffled and turned down. Bytes in, bytes out: nothing here touches the network or the sound.
 */

/** A stream carries the song's name every so many bytes (ICY): the sound apart from the words. */
export class IcyReader {
  private left: number;
  private words: Uint8Array | null = null;
  private got = 0;

  /** `every`: bytes of sound between two names (`icy-metaint`); 0: it carries none. */
  constructor(
    private readonly every: number,
    private readonly title: (title: string) => void,
  ) {
    this.left = every;
  }

  /** The sound in the next bytes of the stream. */
  push(bytes: Uint8Array): Uint8Array[] {
    if (!this.every) return [bytes];
    const sound: Uint8Array[] = [];
    let at = 0;
    while (at < bytes.length) {
      if (this.words) {
        const n = Math.min(this.words.length - this.got, bytes.length - at);
        this.words.set(bytes.subarray(at, at + n), this.got);
        this.got += n;
        at += n;
        if (this.got === this.words.length) {
          const t = titleOf(this.words);
          if (t !== null) this.title(t);
          this.words = null;
          this.left = this.every;
        }
      } else if (this.left > 0) {
        const n = Math.min(this.left, bytes.length - at);
        sound.push(bytes.subarray(at, at + n));
        this.left -= n;
        at += n;
      } else {
        const long = bytes[at++]! * 16;
        if (long) {
          this.words = new Uint8Array(long);
          this.got = 0;
        } else this.left = this.every;
      }
    }
    return sound;
  }
}

/** `StreamTitle='…';` as one short line; null when the words say nothing of a title. */
function titleOf(words: Uint8Array): string | null {
  const said = /StreamTitle='(.*?)';/s.exec(new TextDecoder().decode(words));
  if (!said) return null;
  return said[1]!.replace(/[\u0000-\u001f\u007f\ufffd\s]+/g, ' ').trim().slice(0, 90);
}

/** A run of whole frames, with a few of its neighbours' on both sides. */
export interface LivePiece {
  bytes: Uint8Array;
  /** Seconds of its neighbour before it, seconds of its own, and seconds with both neighbours'. */
  lead: number;
  long: number;
  whole: number;
}

interface Frame {
  /** Bytes, and seconds of sound. */
  size: number;
  seconds: number;
  /** What must stay the same from frame to frame. */
  kind: number;
}

const AAC_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
const MP3_RATES = [44100, 48000, 32000];
const MP3_KBPS = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const MP3_KBPS_HALF = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];

/** The frame that begins at `at`, by its header: AAC in ADTS, or MP3; null when none does. */
export function frameAt(b: Uint8Array, at: number): Frame | null {
  if (at + 7 > b.length || b[at] !== 0xff || (b[at + 1]! & 0xe0) !== 0xe0) return null;
  const h1 = b[at + 1]!,
    h2 = b[at + 2]!;
  const layer = (h1 >> 1) & 3;
  if (layer === 0) {
    if ((h1 & 0xf0) !== 0xf0) return null;
    const rate = AAC_RATES[(h2 >> 2) & 15];
    const size = ((b[at + 3]! & 3) << 11) | (b[at + 4]! << 3) | (b[at + 5]! >> 5);
    return rate && size > 7 ? { size, seconds: (1024 * ((b[at + 6]! & 3) + 1)) / rate, kind: ((h1 & 0xfe) << 8) | (h2 & 0xfc) } : null;
  }
  if (layer !== 1) return null;
  const version = (h1 >> 3) & 3; // 3: MPEG 1, 2: MPEG 2, 0: MPEG 2.5
  const full = MP3_RATES[(h2 >> 2) & 3];
  const kbps = (version === 3 ? MP3_KBPS : MP3_KBPS_HALF)[h2 >> 4];
  if (version === 1 || !full || !kbps) return null;
  const rate = version === 3 ? full : version === 2 ? full / 2 : full / 4;
  const samples = version === 3 ? 1152 : 576;
  return { size: Math.floor(((samples / 8) * kbps * 1000) / rate) + ((h2 >> 1) & 1), seconds: samples / rate, kind: ((h1 & 0xfe) << 8) | (h2 & 0x0c) };
}

/** Seconds of its own in a piece, and of each neighbour's: a decoder needs a few frames to get going. */
const PIECE = 1;
const PAD = 0.12;

/** Finds the frames in the sound and hands them on in pieces. */
export class FrameReader {
  private rest = new Uint8Array(0);
  private frames: { bytes: Uint8Array; seconds: number }[] = [];
  private kind = -1;

  /** The pieces the next bytes of the sound complete. */
  push(bytes: Uint8Array): LivePiece[] {
    const b = new Uint8Array(this.rest.length + bytes.length);
    b.set(this.rest);
    b.set(bytes, this.rest.length);
    const pieces: LivePiece[] = [];
    let at = 0;
    while (at + 7 <= b.length) {
      const f = frameAt(b, at);
      const end = at + (f?.size ?? 0);
      // a frame is one when another like it follows: these bytes turn up inside the sound too
      if (f && end + 7 > b.length) break;
      if (!f || (f.kind !== this.kind && frameAt(b, end)?.kind !== f.kind)) {
        at++;
        continue;
      }
      if (f.kind !== this.kind) {
        this.kind = f.kind;
        this.frames = [];
      }
      this.frames.push({ bytes: b.slice(at, end), seconds: f.seconds });
      at = end;
      const pad = Math.ceil(PAD / f.seconds),
        own = Math.round(PIECE / f.seconds);
      if (this.frames.length >= own + 2 * pad) {
        pieces.push(join(this.frames, pad, own));
        this.frames.splice(0, own);
      }
    }
    this.rest = b.slice(at);
    return pieces;
  }
}

function join(frames: { bytes: Uint8Array; seconds: number }[], pad: number, own: number): LivePiece {
  const bytes = new Uint8Array(frames.reduce((n, f) => n + f.bytes.length, 0));
  let at = 0;
  for (const f of frames) {
    bytes.set(f.bytes, at);
    at += f.bytes.length;
  }
  const s = frames[0]!.seconds;
  return { bytes, lead: pad * s, long: own * s, whole: frames.length * s };
}

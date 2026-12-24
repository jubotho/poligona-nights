/**
 * THE SOUND OF A POLICE SET, put on a clean voice: a narrow band, a microphone that is
 * shouted into, the click as the key goes down, now and then a fade where static swells over
 * the words, and the burst of static as the key is let go. The owner's ear set the numbers:
 * no steady hiss and no crackle under the voice. Pure numbers in and out.
 */

/** Everything here is worked out at this rate: a set carries nothing over 4 kHz. */
export const SET_RATE = 22050;
/** Before the first word, after the last, and between two clauses (s). */
const OPENS = 0.16;
const CLOSES = 0.24;
const BREATH = 0.11;
/** The dispatcher's two tones after a call (Hz), how long both take (s), how loud. */
const TONES = { hz: [1250, 980], long: 0.13, level: 0.16 };

export interface Transmission {
  /** The clauses, one after another, at `SET_RATE`. */
  clauses: readonly Float32Array[];
  /** 0..1: how poor the reception is (`CallDef.weak`). */
  weak: number;
  /** The two tones at its end: the dispatcher's. */
  tones: boolean;
  /** Heard behind the voice (an officer's siren, their engine), looped, each this loud. */
  behind?: readonly { sound: Float32Array; level: number }[];
}

function biquad(a: Float32Array, low: boolean, hz: number): void {
  const w = (2 * Math.PI * hz) / SET_RATE,
    c = Math.cos(w),
    al = Math.sin(w) / (2 * 0.707),
    a0 = 1 + al;
  const b1 = low ? 1 - c : -(1 + c),
    b0 = low ? b1 / 2 : (1 + c) / 2;
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = (b0 * x + b1 * x1 + b0 * x2 + 2 * c * y1 - (1 - al) * y2) / a0;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    a[i] = y;
  }
}

function* band(a: Float32Array, from: number, to: number): Generator<void, void> {
  for (const [low, hz] of [[false, from], [false, from], [true, to], [true, to]] as const) {
    biquad(a, low, hz);
    yield;
  }
}

/** Any sound at `SET_RATE`, one channel. */
export function toSetRate(data: Float32Array, rate: number): Float32Array {
  const step = rate / SET_RATE;
  const out = new Float32Array(Math.floor(data.length / step));
  for (let i = 0; i < out.length; i++) {
    const at = i * step,
      j = Math.floor(at),
      f = at - j;
    out[i] = data[j]! * (1 - f) + (data[j + 1] ?? 0) * f;
  }
  return out;
}

/** How long a transmission of clauses this long (s) takes. */
export const transmissionLength = (clauses: readonly number[], tones: boolean): number =>
  OPENS + clauses.reduce((a, b) => a + b, 0) + BREATH * Math.max(0, clauses.length - 1) + CLOSES + (tones ? TONES.long : 0);

/** One transmission as the set in the car plays it. `rnd` answers 0..1. */
export function transmit(t: Transmission, rnd: () => number): Float32Array {
  const work = transmitting(t, rnd);
  for (;;) {
    const r = work.next();
    if (r.done) return r.value;
  }
}

/** The same a part at a time, so that a phone in a chase makes it over several steps: none may take long. */
export function* transmitting(t: Transmission, rnd: () => number): Generator<void, Float32Array> {
  const R = SET_RATE;
  const pre = Math.round(OPENS * R),
    tail = Math.round(CLOSES * R),
    breath = Math.round(BREATH * R);
  const words = t.clauses.reduce((n, c) => n + c.length, 0) + breath * Math.max(0, t.clauses.length - 1);
  const len = pre + words + tail;
  const mic = new Float32Array(len);
  let at = pre;
  for (const c of t.clauses) {
    mic.set(c, at);
    at += c.length + breath;
  }
  for (const b of t.behind ?? []) {
    if (!b.sound.length) continue;
    const from = Math.floor(rnd() * b.sound.length);
    for (let i = 0; i < len; i++) mic[i]! += b.level * b.sound[(from + i) % b.sound.length]!;
  }
  yield;
  yield* band(mic, 420, 2700);
  // the microphone, squashed: what is quiet comes up, what is loud is flattened
  let env = 0;
  const release = Math.pow(0.99985, 44100 / R);
  for (let i = 0; i < len; i++) {
    env = Math.max(Math.abs(mic[i]!), env * release);
    mic[i] = Math.tanh((3.2 * mic[i]!) / Math.max(env, 0.3)) * 0.4;
  }
  yield;
  // reception: short fades where the voice goes under and the static comes up
  const fade = new Float32Array(len);
  for (let s = 0.6 + rnd(); s < len / R - 0.4; s += 0.7 + rnd() * 1.6) {
    if (rnd() >= t.weak + 0.25) continue;
    const w = (0.05 + rnd() * 0.11) * R,
      deep = 0.45 + rnd() * 0.5;
    for (let i = Math.max(0, Math.floor(s * R - 3 * w)); i < Math.min(len, s * R + 3 * w); i++) fade[i] = Math.max(fade[i]!, deep * Math.exp(-(((i - s * R) / w) ** 2)));
  }
  // as strong in its band as noise at 44.1 kHz, which spreads twice as wide
  const noise = new Float32Array(len);
  const strong = Math.sqrt(R / 44100);
  for (let i = 0; i < len; i++) noise[i] = (rnd() * 2 - 1) * strong;
  yield;
  yield* band(noise, 500, 4200);
  const tones = t.tones ? Math.round(TONES.long * R) : 0;
  const out = new Float32Array(len + tones);
  const edge = Math.round(0.0045 * R);
  for (let i = 0; i < len; i++) {
    const d = fade[i]!;
    const closing = i > len - tail;
    const open = i < 0.05 * R;
    const v = (closing ? 0 : mic[i]! * (1 - d)) + noise[i]! * 0.5 * (closing ? 1.5 : open ? 0.9 : 0.75 * d);
    out[i] = Math.max(-0.85, Math.min(0.85, v * Math.min(1, i / edge, (len - 1 - i) / edge)));
  }
  for (let i = 0; i < tones; i++) out[len + i] = TONES.level * Math.sin((2 * Math.PI * TONES.hz[i < tones / 2 ? 0 : 1]! * i) / R) * Math.min(1, (tones - i) / edge);
  return out;
}

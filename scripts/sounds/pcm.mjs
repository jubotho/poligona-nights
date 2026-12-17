// Shared helpers for the sound tools: decode with ffmpeg, track an engine's pitch, write audio.
import { execFileSync } from 'node:child_process';

export const RATE = 44100;

/** A sound file as mono float samples at `rate` (ffmpeg does the decoding). */
export function decode(file, rate = RATE) {
  const buf = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(rate), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4).slice();
}

/** Encode mono float samples to a file whose format ffmpeg picks from its name (`args`: encoder options). */
export function encode(samples, file, args = [], rate = RATE) {
  const pcm = Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(rate), '-ac', '1', '-i', '-', ...args, file], { input: pcm, maxBuffer: 1 << 30 });
}

/** In-place radix-2 FFT of `re`/`im` (length a power of two). */
export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang),
      wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1,
        ci = 0;
      for (let j = 0; j < len / 2; j++) {
        const ar = re[i + j + len / 2] * cr - im[i + j + len / 2] * ci;
        const ai = re[i + j + len / 2] * ci + im[i + j + len / 2] * cr;
        re[i + j + len / 2] = re[i + j] - ar;
        im[i + j + len / 2] = im[i + j] - ai;
        re[i + j] += ar;
        im[i + j] += ai;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

/**
 * An engine's firing note over time, from its harmonics: each frame scores every
 * candidate pitch by the energy at its harmonics against the energy between them, and
 * a path through the frames that keeps the pitch from jumping is chosen (an engine's
 * revs cannot leap an octave in a hop). One value a `hop` seconds.
 */
export function engineTrack(x, rate = RATE, { lo = 25, hi = 520, n = 8192, win = 4096, hop = 0.03, harmonics = 10, maxJump = 0.12 } = {}) {
  const hopN = Math.round(hop * rate);
  const cands = [];
  for (let f = lo; f <= hi; f *= 2 ** (1 / 48)) cands.push(f);
  const binHz = rate / n;
  const frames = [];
  const re = new Float64Array(n),
    im = new Float64Array(n);
  for (let start = 0; start + win < x.length; start += hopN) {
    re.fill(0);
    im.fill(0);
    let energy = 0;
    for (let i = 0; i < win; i++) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (win - 1));
      re[i] = x[start + i] * w;
      energy += x[start + i] * x[start + i];
    }
    fft(re, im);
    const mag = new Float64Array(n / 2);
    for (let k = 0; k < n / 2; k++) mag[k] = Math.log1p(Math.hypot(re[k], im[k]) * 50);
    const at = (hz) => {
      const b = hz / binHz;
      const i = Math.floor(b);
      if (i + 1 >= mag.length) return 0;
      return Math.max(mag[i], mag[i + 1]);
    };
    const scores = cands.map((f) => {
      let s = 0;
      for (let k = 1; k <= harmonics; k++) s += (at(k * f) - at((k - 0.5) * f)) / Math.sqrt(k);
      return s;
    });
    frames.push({ t: (start + win / 2) / rate, scores, rms: Math.sqrt(energy / win) });
  }
  // the smoothest strong path (Viterbi over the candidates)
  const maxStep = Math.round(48 * Math.log2(1 + maxJump));
  let prev = frames[0]?.scores.slice() ?? [];
  const back = [];
  for (let fi = 1; fi < frames.length; fi++) {
    const cur = new Array(cands.length).fill(-Infinity);
    const from = new Int32Array(cands.length);
    for (let c = 0; c < cands.length; c++) {
      for (let d = -maxStep; d <= maxStep; d++) {
        const p = c + d;
        if (p < 0 || p >= cands.length) continue;
        const v = prev[p] - Math.abs(d) * 0.05;
        if (v > cur[c]) (cur[c] = v), (from[c] = p);
      }
      cur[c] += frames[fi].scores[c];
    }
    back.push(from);
    prev = cur;
  }
  let c = prev.indexOf(Math.max(...prev));
  const path = new Array(frames.length);
  for (let fi = frames.length - 1; fi >= 0; fi--) {
    path[fi] = c;
    if (fi > 0) c = back[fi - 1][c];
  }
  return frames.map((fr, i) => ({ t: fr.t, f: cands[path[i]], strength: fr.scores[path[i]], rms: fr.rms }));
}

/**
 * The pitch of a strongly periodic sound (an engine's firing note) over time, by YIN:
 * one value a `hop`, 0 where nothing periodic is heard. `lo`..`hi` in Hz.
 */
export function track(x, rate = RATE, { lo = 25, hi = 700, win = 2048, hop = 512, thresh = 0.2 } = {}) {
  const maxLag = Math.min(Math.floor(rate / lo), win - 1);
  const minLag = Math.floor(rate / hi);
  const out = [];
  const d = new Float64Array(maxLag + 1);
  for (let start = 0; start + win + maxLag < x.length; start += hop) {
    let energy = 0;
    for (let i = 0; i < win; i++) energy += x[start + i] * x[start + i];
    const rms = Math.sqrt(energy / win);
    d.fill(0);
    for (let lag = 1; lag <= maxLag; lag++) {
      let s = 0;
      for (let i = 0; i < win; i++) {
        const v = x[start + i] - x[start + i + lag];
        s += v * v;
      }
      d[lag] = s;
    }
    // cumulative mean normalised difference
    let run = 0;
    let best = 0;
    let bestVal = 1;
    for (let lag = 1; lag <= maxLag; lag++) {
      run += d[lag];
      const c = run > 0 ? (d[lag] * lag) / run : 1;
      d[lag] = c;
    }
    for (let lag = minLag; lag <= maxLag; lag++) {
      if (d[lag] < thresh) {
        while (lag + 1 <= maxLag && d[lag + 1] < d[lag]) lag++;
        best = lag;
        bestVal = d[lag];
        break;
      }
    }
    // a loud engine is noisy: take the deepest dip when none is clean
    if (!best) {
      for (let lag = minLag; lag <= maxLag; lag++) if (d[lag] < bestVal) (bestVal = d[lag]), (best = lag);
      if (bestVal > 0.55) best = 0;
    }
    let f = 0;
    if (best) {
      // parabolic interpolation
      const a = d[best - 1] ?? d[best],
        b = d[best],
        c = d[best + 1] ?? d[best];
      const shift = (a - c) / (2 * (a - 2 * b + c) || 1);
      f = rate / (best + (Number.isFinite(shift) ? shift : 0));
    }
    out.push({ t: (start + win / 2) / rate, f, clarity: 1 - bestVal, rms });
  }
  return out;
}

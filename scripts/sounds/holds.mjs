// node scripts/sounds/holds.mjs <file> [min seconds] — where a recorded engine holds its revs,
// to cut an engine bank's loops from (`engines` in sounds.json). For each stretch of at least
// `min` seconds (1.5) where the firing note stays within ±2.5 %, the strongest harmonic combs
// over the whole stretch: the bank's `hz` is one of them, picked the same way for every loop
// of a bank (a frame-by-frame tracker can jump between harmonics; a whole stretch cannot).
import { decode, engineTrack, fft } from './pcm.mjs';

const [file, minArg] = process.argv.slice(2);
const min = Number(minArg || 1.5);
const RATE = 22050;
const x = decode(file, RATE);
const frames = engineTrack(x, RATE);
const median = (a) => [...a].sort((p, q) => p - q)[a.length >> 1];

/** The four strongest harmonic combs over `a`..`b` seconds, as `Hz(strength)`. */
function combs(a, b) {
  const N = 1 << 16, W = 1 << 14;
  const acc = new Float64Array(N / 2);
  let n = 0;
  for (let s = Math.round(a * RATE); s + W < b * RATE; s += W / 2, n++) {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < W; i++) re[i] = x[s + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (W - 1)));
    fft(re, im);
    for (let k = 0; k < N / 2; k++) acc[k] += Math.hypot(re[k], im[k]);
  }
  if (!n) return '';
  const mag = acc.map((v) => Math.log1p((v / n) * 50));
  const bin = RATE / N;
  const at = (hz) => {
    const i = Math.round(hz / bin);
    let m = 0;
    for (let j = i - 2; j <= i + 2; j++) m = Math.max(m, mag[j] || 0);
    return m;
  };
  const res = [];
  for (let f = 20; f < 420; f *= 2 ** (1 / 96)) {
    let s = 0;
    for (let k = 1; k <= 12; k++) s += (at(k * f) - at((k - 0.5) * f)) / Math.sqrt(k);
    res.push([f, s]);
  }
  return res
    .filter((r, i) => i > 0 && i < res.length - 1 && r[1] > res[i - 1][1] && r[1] >= res[i + 1][1])
    .sort((p, q) => q[1] - p[1])
    .slice(0, 4)
    .map(([f, s]) => `${f.toFixed(1)}Hz(${s.toFixed(1)})`)
    .join('  ');
}

console.log(`${file.split('/').pop()}: ${(x.length / RATE).toFixed(1)} s`);
let s = 0;
for (let i = 1; i <= frames.length; i++) {
  const seg = frames.slice(s, i);
  const m = median(seg.map((f) => f.f));
  if (i < frames.length && Math.abs(frames[i].f / m - 1) <= 0.025) continue;
  const from = frames[s].t, to = frames[i - 1].t;
  if (to - from >= min && m > 35) {
    const db = 20 * Math.log10(Math.sqrt(seg.reduce((a, f) => a + f.rms * f.rms, 0) / seg.length) + 1e-9);
    console.log(`${from.toFixed(2).padStart(7)}–${to.toFixed(2).padEnd(7)} ${(to - from).toFixed(1).padStart(5)} s ${db.toFixed(1).padStart(6)} dB   ${combs(from, to)}`);
  }
  s = i;
}

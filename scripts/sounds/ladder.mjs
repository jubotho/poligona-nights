// node scripts/sounds/ladder.mjs <file> [id] [from-to] — a recorded engine's bank, proposed:
// the stretches where it holds its revs (as holds.mjs finds them), how high each one is
// against the others, and an `engines` entry for scripts/sounds/sounds.json.
//
// How high: a frame-by-frame pitch tracker can jump between an engine's harmonics, so the
// stretches are compared by their whole spectra instead: each stretch's harmonics
// (log-frequency spectrum, its slow envelope taken off) are slid over the others', and the
// slide where they line up best is how much higher it runs. A whole comb of harmonics lines
// up only at the true ratio; an octave off, only every other one does.
import { decode, engineTrack, fft } from './pcm.mjs';

const [file, idArg, span] = process.argv.slice(2);
const RATE = 22050;
const x = decode(file, RATE);
const [spanFrom, spanTo] = span ? span.split('-').map(Number) : [0, x.length / RATE];
const MIN = Number(process.env.MIN ?? 1.6);
const TOL = Number(process.env.TOL ?? 0.025);
const frames = engineTrack(x, RATE).filter((f) => f.t >= spanFrom && f.t <= spanTo);
const median = (a) => [...a].sort((p, q) => p - q)[a.length >> 1];

// the stretches the note holds within ±2.5 %
const holds = [];
for (let s = 0, i = 1; i <= frames.length; i++) {
  const seg = frames.slice(s, i);
  const m = median(seg.map((f) => f.f));
  if (i < frames.length && Math.abs(frames[i].f / m - 1) <= TOL) continue;
  const from = frames[s].t + 0.1, to = frames[i - 1].t - 0.1;
  if (to - from >= MIN && m > 35) {
    const rms = Math.sqrt(seg.reduce((a, f) => a + f.rms * f.rms, 0) / seg.length);
    holds.push({ from, to, db: 20 * Math.log10(rms + 1e-9) });
  }
  s = i;
}

// SPANS="a-b,c-d": compare these stretches instead (an engine too low for the tracker, loops from two files)
if (process.env.SPANS) {
  holds.length = 0;
  for (const sp of process.env.SPANS.split(',')) {
    const [from, to] = sp.split('-').map(Number);
    holds.push({ from, to, db: 0 });
  }
}

// each stretch's harmonics on a log-frequency grid, 20 Hz to 4 kHz
const PER_OCT = 96, F0 = 20, BINS = Math.round(PER_OCT * Math.log2(4000 / F0));
function harmonics(a, b) {
  const N = 1 << 15;
  const acc = new Float64Array(N / 2);
  let n = 0;
  for (let s = Math.round(a * RATE); s + N < b * RATE || n === 0; s += N / 4, n++) {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = (x[s + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (N - 1)));
    fft(re, im);
    for (let k = 0; k < N / 2; k++) acc[k] += Math.hypot(re[k], im[k]);
    if (s + N >= b * RATE) break;
  }
  const bin = RATE / N;
  const g = new Float64Array(BINS);
  for (let i = 0; i < BINS; i++) {
    const f = F0 * 2 ** (i / PER_OCT);
    const k = f / bin, k0 = Math.floor(k);
    g[i] = Math.log1p(((acc[k0] ?? 0) * (1 - (k - k0)) + (acc[k0 + 1] ?? 0) * (k - k0)) / n);
  }
  // take off the slow envelope (a third of an octave each way): only the harmonics are left
  const w = PER_OCT / 3, out = new Float64Array(BINS);
  for (let i = 0; i < BINS; i++) {
    let s = 0, c = 0;
    for (let j = Math.max(0, i - w); j < Math.min(BINS, i + w); j++) (s += g[j]), c++;
    out[i] = Math.max(0, g[i] - s / c);
  }
  return out;
}

/** How much higher `b` runs than `a` (a ratio), and how well they line up there. */
function ratio(a, b) {
  const max = Math.round(PER_OCT * Math.log2(4));
  let best = -1, at = 0;
  for (let d = -max; d <= max; d++) {
    let s = 0, na = 0, nb = 0;
    for (let i = Math.max(0, -d); i < BINS && i + d < BINS; i++) {
      s += a[i] * b[i + d];
      na += a[i] * a[i];
      nb += b[i + d] * b[i + d];
    }
    const c = s / Math.sqrt(na * nb + 1e-12);
    if (c > best) (best = c), (at = d);
  }
  return { r: 2 ** (at / PER_OCT), c: best };
}

if (!holds.length) {
  console.log(`${file.split('/').pop()}: no held revs found`);
  process.exit(0);
}
const loud = Math.max(...holds.map((h) => h.db));
const kept = holds.filter((h) => h.db > loud - 20);
for (const h of kept) h.g = harmonics(h.from, h.to);
// every stretch against the longest one
const ref = kept.reduce((a, h) => (h.to - h.from > a.to - a.from ? h : a));
for (const h of kept) Object.assign(h, ratio(ref.g, h.g));
kept.sort((a, b) => a.r - b.r);
console.log(`${file.split('/').pop()}: ${(x.length / RATE).toFixed(1)} s, ${holds.length} held stretches`);
for (const h of kept) console.log(`${h.from.toFixed(2).padStart(7)}–${h.to.toFixed(2).padEnd(7)} ${(h.to - h.from).toFixed(1).padStart(5)} s ${h.db.toFixed(1).padStart(6)} dB  ×${h.r.toFixed(3)}  fit ${h.c.toFixed(2)}`);

// one loop a step: of the stretches within 6 % of each other, the longest; poor fits left out
const steps = [];
for (const h of kept.filter((h) => h.c >= 0.5 || h === ref)) {
  const near = steps.find((s) => Math.abs(Math.log(h.r / s.r)) < Math.log(1.06));
  if (!near) steps.push(h);
  else if (h.to - h.from > near.to - near.from) steps[steps.indexOf(near)] = h;
}
steps.sort((a, b) => a.r - b.r);
const lo = steps[0].r, hi = steps[steps.length - 1].r;
const hz = (r) => Math.round((100 * r) / lo * 10) / 10;
const entry = {
  id: idArg ?? 'engine',
  idle: Math.round(hz(lo) * 0.85 * 10) / 10,
  top: Math.round(hz(hi) * (hi / lo < 1.6 ? 1.5 : 1.35) * 10) / 10,
  loops: steps.map((s) => ({ from: Math.round(s.from * 100) / 100, to: Math.round(s.to * 100) / 100, hz: hz(s.r) })),
};
console.log(JSON.stringify(entry));

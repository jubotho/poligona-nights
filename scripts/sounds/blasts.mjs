// node scripts/sounds/blasts.mjs file... — the loud stretches of each recording (a horn's blasts), with their pitch.
import { decode, engineTrack } from './pcm.mjs';

const RATE = 22050;
for (const file of process.argv.slice(2)) {
  const x = decode(file, RATE);
  const hop = Math.round(RATE * 0.01);
  const env = [];
  for (let i = 0; i + hop <= x.length; i += hop) {
    let s = 0;
    for (let j = 0; j < hop; j++) s += x[i + j] * x[i + j];
    env.push(Math.sqrt(s / hop));
  }
  const peak = Math.max(...env);
  const on = peak * 0.3;
  const blasts = [];
  let start = -1;
  env.forEach((v, i) => {
    if (v >= on && start < 0) start = i;
    if ((v < on * 0.6 || i === env.length - 1) && start >= 0) {
      if (i - start > 8) blasts.push([start / 100, i / 100]);
      start = -1;
    }
  });
  const tr = engineTrack(x, RATE, { lo: 150, hi: 1200, harmonics: 6 });
  const desc = blasts.map(([a, b]) => {
    const fs = tr.filter((f) => f.t >= a && f.t <= b).map((f) => f.f).sort((p, q) => p - q);
    return `${a.toFixed(2)}–${b.toFixed(2)}s (${fs.length ? fs[fs.length >> 1].toFixed(0) : '?'}Hz)`;
  });
  console.log(`${file.split('/').pop()} ${(x.length / RATE).toFixed(1)}s peak ${(20 * Math.log10(peak)).toFixed(0)}dB: ${desc.join(', ')}`);
}

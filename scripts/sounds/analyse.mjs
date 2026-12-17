// node scripts/sounds/analyse.mjs file [step seconds] — an engine's firing note and loudness over time,
// to choose where an engine bank's loops are cut from.
import { decode, engineTrack } from './pcm.mjs';

const [file, stepArg] = process.argv.slice(2);
const step = Number(stepArg || 0.25);
const RATE = 22050;
const x = decode(file, RATE);
const frames = engineTrack(x, RATE);
console.log(`${file.split('/').pop()}: ${(x.length / RATE).toFixed(1)} s`);
let line = [];
for (let t = 0; t < x.length / RATE; t += step) {
  const fs = frames.filter((f) => f.t >= t && f.t < t + step);
  if (!fs.length) break;
  const rms = Math.max(...fs.map((f) => f.rms));
  const f = fs[fs.length >> 1].f;
  const lo = Math.min(...fs.map((q) => q.f)),
    hi = Math.max(...fs.map((q) => q.f));
  const db = 20 * Math.log10(rms + 1e-9);
  line.push(`${t.toFixed(1).padStart(5)} ${f.toFixed(0).padStart(3)}Hz${hi / lo > 1.06 ? '~' : ' '} ${db.toFixed(0).padStart(3)}dB`);
  if (line.length === 5) {
    console.log(line.join(' |'));
    line = [];
  }
}
if (line.length) console.log(line.join(' |'));

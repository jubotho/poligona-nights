// npm run build-sounds — cut the game's horns and engine banks out of real recordings.
//
// Reads scripts/sounds/sounds.json (the recordings and where each sound is cut from them),
// keeps each recording once in scripts/.cache/sounds/ (downloaded only when missing), and
// writes public/sounds/horns/*.mp3, public/sounds/engines/*.mp3 and src/data/soundBanks.json:
// for each engine bank the times in its file where it idles, pulls (on load) and coasts
// (off load), with the engine's pitch at the ends of each pull, which the game uses to
// pick the moment in the recording that matches its revs (core/RecordedEngine.ts).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RATE, decode, encode } from './pcm.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const spec = JSON.parse(readFileSync(join(root, 'scripts/sounds/sounds.json'), 'utf8'));
const cache = join(root, 'scripts/.cache/sounds');
const out = join(root, 'public/sounds');
for (const d of [cache, join(out, 'horns'), join(out, 'engines')]) mkdirSync(d, { recursive: true });

const MP3 = ['-c:a', 'libmp3lame', '-b:a', '96k'];
const written = new Set();

/**
 * Encode a sound as `dir/name.<hash>.mp3`: the name changes with the sound, so a browser
 * never pairs a re-cut bank's timings with an old file it kept. Returns the served path.
 */
function save(y, dir, name) {
  const tmp = join(out, dir, `${name}.tmp.mp3`);
  encode(y, tmp, MP3);
  const hash = createHash('sha1').update(readFileSync(tmp)).digest('hex').slice(0, 8);
  const file = `${name}.${hash}.mp3`;
  renameSync(tmp, join(out, dir, file));
  written.add(`${dir}/${file}`);
  return `sounds/${dir}/${file}`;
}
const decoded = new Map();

async function source(id) {
  if (decoded.has(id)) return decoded.get(id);
  const s = spec.sources[id];
  if (!s) throw new Error(`no source ${id} in sounds.json`);
  const file = join(cache, `${id}.mp3`);
  if (!existsSync(file)) {
    console.log(`downloading ${s.url}`);
    const res = await fetch(s.url);
    if (!res.ok) throw new Error(`${s.url}: ${res.status}`);
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  const x = decode(file);
  decoded.set(id, x);
  return x;
}

/** Samples `from`..`to` seconds of a source, faded in and out over `fade` seconds. */
async function cut({ src, from, to }, fade = 0.012) {
  const x = await source(src);
  const a = Math.max(0, Math.round(from * RATE)),
    b = Math.min(x.length, Math.round(to * RATE));
  const y = x.slice(a, b);
  const n = Math.round(fade * RATE);
  for (let i = 0; i < n && i < y.length; i++) {
    const g = i / n;
    y[i] *= g;
    y[y.length - 1 - i] *= g;
  }
  return y;
}

/** Even out the loudness along a sound (a car driving past swells and fades), over `win` seconds. */
function flatten(y, win = 0.25) {
  const hop = Math.round(0.01 * RATE);
  const half = Math.round((win * RATE) / 2);
  const env = [];
  for (let i = 0; i < y.length; i += hop) {
    let s = 0,
      n = 0;
    for (let j = Math.max(0, i - half); j < Math.min(y.length, i + half); j++) (s += y[j] * y[j]), n++;
    env.push(Math.sqrt(s / Math.max(1, n)));
  }
  const sorted = [...env].sort((p, q) => p - q);
  const target = sorted[Math.floor(sorted.length * 0.6)] || 1e-4;
  for (let i = 0; i < y.length; i++) {
    const k = i / hop,
      k0 = Math.floor(k),
      k1 = Math.min(env.length - 1, k0 + 1);
    const e = env[k0] + (env[k1] - env[k0]) * (k - k0);
    y[i] *= Math.min(4, Math.max(0.25, target / Math.max(e, 1e-5)));
  }
  return y;
}

function peakTo(y, db = -1) {
  let peak = 0;
  for (const v of y) peak = Math.max(peak, Math.abs(v));
  const g = 10 ** (db / 20) / (peak || 1);
  for (let i = 0; i < y.length; i++) y[i] *= g;
  return y;
}

const round = (t) => Math.round(t * 1000) / 1000;
const banks = { horns: {}, engines: {} };

for (const h of spec.horns) {
  const y = peakTo(await cut(h, 0.01));
  const fade = Math.round(0.05 * RATE);
  for (let i = 0; i < fade; i++) y[y.length - 1 - i] *= i / fade;
  const file = save(y, 'horns', h.id);
  banks.horns[h.id] = { file, length: round(y.length / RATE) };
  console.log(`horn ${h.id}: ${(y.length / RATE).toFixed(2)} s`);
}

const GAP = Math.round(0.2 * RATE);
for (const e of spec.engines) {
  const parts = [];
  let at = 0;
  const place = (y) => {
    const start = at;
    parts.push(y, new Float32Array(GAP));
    at += y.length + GAP;
    return start / RATE;
  };
  const idle = flatten(await cut(e.idle, 0.03));
  const idleAt = place(idle);
  // each pull or coast: where it is in the file and the pitch at its ends
  const pulls = async (list) => {
    const res = [];
    for (const seg of list) {
      const y = flatten(await cut(seg, 0.03));
      const start = place(y);
      res.push([round(start), round(start + y.length / RATE), seg.hz[0], seg.hz[1]]);
    }
    return res;
  };
  const on = await pulls(e.on);
  const off = await pulls(e.off);
  const all = new Float32Array(at);
  let k = 0;
  for (const p of parts) all.set(p, k), (k += p.length);
  peakTo(all, -1);
  banks.engines[e.id] = {
    file: save(all, 'engines', e.id),
    idle: [round(idleAt), round(idleAt + idle.length / RATE)],
    on,
    off,
    top: e.top ?? 1.12,
  };
  console.log(`engine ${e.id}: ${on.length} pulls, ${off.length} coasts; ${(at / RATE).toFixed(1)} s`);
}

// the files of earlier cuts go
for (const dir of ['horns', 'engines'])
  for (const f of readdirSync(join(out, dir))) if (!written.has(`${dir}/${f}`)) rmSync(join(out, dir, f));
writeFileSync(join(root, 'src/data/soundBanks.json'), JSON.stringify(banks) + '\n');
console.log('wrote public/sounds/ and src/data/soundBanks.json');

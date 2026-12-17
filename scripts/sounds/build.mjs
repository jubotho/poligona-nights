// npm run build-sounds — cut the game's sounds out of real recordings.
//
// Reads scripts/sounds/sounds.json (the recordings and where each sound is cut from them),
// keeps each recording once in scripts/.cache/sounds/ (downloaded only when missing), and
// writes public/sounds/<kind>/<id>.<hash>.mp3 and src/data/soundBanks.json.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { RATE, decode, encode } from './pcm.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const spec = JSON.parse(readFileSync(join(root, 'scripts/sounds/sounds.json'), 'utf8'));
const cache = join(root, 'scripts/.cache/sounds');
const out = join(root, 'public/sounds');
for (const d of [cache, join(out, 'horns')]) mkdirSync(d, { recursive: true });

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

function peakTo(y, db = -1) {
  let peak = 0;
  for (const v of y) peak = Math.max(peak, Math.abs(v));
  const g = 10 ** (db / 20) / (peak || 1);
  for (let i = 0; i < y.length; i++) y[i] *= g;
  return y;
}

const round = (t) => Math.round(t * 1000) / 1000;
const banks = { horns: {} };

for (const h of spec.horns) {
  const y = peakTo(await cut(h, 0.01));
  const fade = Math.round(0.05 * RATE);
  for (let i = 0; i < fade; i++) y[y.length - 1 - i] *= i / fade;
  const file = save(y, 'horns', h.id);
  banks.horns[h.id] = { file, length: round(y.length / RATE) };
  console.log(`horn ${h.id}: ${(y.length / RATE).toFixed(2)} s`);
}

// the files of earlier cuts go
for (const dir of ['horns'])
  for (const f of readdirSync(join(out, dir))) if (!written.has(`${dir}/${f}`)) rmSync(join(out, dir, f));
writeFileSync(join(root, 'src/data/soundBanks.json'), JSON.stringify(banks) + '\n');
console.log('wrote public/sounds/ and src/data/soundBanks.json');

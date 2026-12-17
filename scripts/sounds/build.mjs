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
const KINDS = ['horns', 'clips', 'hits', 'engines'];
for (const d of [cache, ...KINDS.map((k) => join(out, k))]) mkdirSync(d, { recursive: true });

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
  // a recording keeps its own kind of file (most are mp3 previews; some are whole WAVs)
  const file = join(cache, `${id}${(s.url.match(/\.(wav|flac|ogg|mp3)$/i) ?? ['.mp3'])[0].toLowerCase()}`);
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

/** Even out the loudness along a sound (a car driving past swells and fades), over `win` seconds. */
function flatten(y, win = 1.5) {
  const hop = Math.round(0.05 * RATE);
  const half = Math.round((win * RATE) / 2);
  const env = [];
  for (let i = 0; i < y.length; i += hop) {
    let s = 0,
      n = 0;
    for (let j = Math.max(0, i - half); j < Math.min(y.length, i + half); j += 4) (s += y[j] * y[j]), n++;
    env.push(Math.sqrt(s / Math.max(1, n)));
  }
  const sorted = [...env].sort((p, q) => p - q);
  const target = sorted[Math.floor(sorted.length * 0.5)] || 1e-4;
  for (let i = 0; i < y.length; i++) {
    const k = i / hop,
      k0 = Math.floor(k),
      k1 = Math.min(env.length - 1, k0 + 1);
    const e = env[k0] + (env[k1] - env[k0]) * (k - k0);
    y[i] *= Math.min(2.5, Math.max(0.4, target / Math.max(e, 1e-5)));
  }
  return y;
}

/** Peak level, dB below full scale, so a quiet bed (a far city) keeps its place in the mix. */
function rmsTo(y, db) {
  let s = 0;
  for (const v of y) s += v * v;
  const g = 10 ** (db / 20) / (Math.sqrt(s / y.length) || 1);
  for (let i = 0; i < y.length; i++) y[i] = Math.max(-1, Math.min(1, y[i] * g));
  return y;
}

/**
 * A seamless loop of `y`: its last `fade` seconds are laid over its start (equal power),
 * so the end runs on into the start without a click or a gap.
 */
function loop(y, fade = 1.5) {
  const n = Math.min(Math.round(fade * RATE), y.length >> 2);
  const len = y.length - n;
  const z = y.slice(0, len);
  for (let i = 0; i < n; i++) {
    const g = i / n;
    z[i] = y[i] * Math.sin((g * Math.PI) / 2) + y[len + i] * Math.cos((g * Math.PI) / 2);
  }
  return z;
}

/**
 * The separate hits in `y` (footsteps, door slams, knocks): where the loudness jumps up
 * from quiet, each at most `len` seconds long and cut before the next one starts.
 */
function hits(y, { len = 0.5, max = 8, gate = 0.12 }) {
  const hop = Math.round(0.005 * RATE);
  const env = [];
  for (let i = 0; i < y.length; i += hop) {
    let s = 0;
    for (let j = i; j < Math.min(y.length, i + hop); j++) s = Math.max(s, Math.abs(y[j]));
    env.push(s);
  }
  // a slow follower of the loudness: a hit is a jump far above it
  const peak = Math.max(...env);
  const onsets = [];
  let slow = env[0],
    quietFor = 99;
  for (let k = 1; k < env.length; k++) {
    if (env[k] > peak * gate && env[k] > slow * 3 && quietFor > 20) onsets.push(k), (quietFor = 0);
    else quietFor++;
    slow = slow * 0.97 + env[k] * 0.03;
  }
  const out = [];
  for (let i = 0; i < onsets.length && out.length < max; i++) {
    const a = Math.max(0, onsets[i] * hop - Math.round(0.008 * RATE));
    const b = Math.min(y.length, a + Math.round(len * RATE), i + 1 < onsets.length ? onsets[i + 1] * hop - Math.round(0.01 * RATE) : y.length);
    if (b - a < 0.15 * RATE) continue;
    const h = y.slice(a, b);
    // a hit is loudest at its start: a later peak means something faint came first
    let top = 0;
    for (let j = 1; j < h.length; j++) if (Math.abs(h[j]) > Math.abs(h[top])) top = j;
    if (top > 0.1 * RATE) continue;
    const f = Math.min(h.length >> 1, Math.round(0.06 * RATE));
    for (let j = 0; j < f; j++) h[h.length - 1 - j] *= j / f;
    out.push(h);
  }
  return out;
}

const round = (t) => Math.round(t * 1000) / 1000;
const banks = { horns: {}, clips: {}, hits: {}, engines: {} };

for (const h of spec.horns) {
  const y = peakTo(await cut(h, 0.01));
  const fade = Math.round(0.05 * RATE);
  for (let i = 0; i < fade; i++) y[y.length - 1 - i] *= i / fade;
  const file = save(y, 'horns', h.id);
  banks.horns[h.id] = { file, length: round(y.length / RATE) };
  console.log(`horn ${h.id}: ${(y.length / RATE).toFixed(2)} s`);
}

// clips: a long sound, played whole or looped (the city's beds, a siren, tyres)
for (const c of spec.clips ?? []) {
  let y = await cut(c, c.fade ?? 0.05);
  if (c.flatten) y = flatten(y);
  let span;
  if (c.loop) {
    // the loop, padded on both sides with its own continuation: a decoder that shifts the
    // whole file (an MP3's delay) still finds a seamless loop between the marks
    const z = loop(y);
    const pad = Math.round(0.15 * RATE);
    y = new Float32Array(z.length + 2 * pad);
    y.set(z.subarray(z.length - pad), 0);
    y.set(z, pad);
    y.set(z.subarray(0, pad), pad + z.length);
    span = [round(pad / RATE), round((pad + z.length) / RATE)];
  }
  y = c.rms !== undefined ? rmsTo(y, c.rms) : peakTo(y);
  banks.clips[c.id] = { file: save(y, 'clips', c.id), length: round(y.length / RATE), ...(span && { loop: span }) };
  console.log(`clip ${c.id}: ${(y.length / RATE).toFixed(1)} s${c.loop ? ', looped' : ''}`);
}

// hits: a file of separate short sounds, one played at a time (steps, doors, knocks)
const GAP = Math.round(0.05 * RATE);
for (const h of spec.hits ?? []) {
  const found = [];
  // every hit as loud as the others: how loud it plays is the game's to say
  for (const part of h.parts) for (const x of part.whole ? [await cut(part, 0.005)] : hits(await cut(part, 0.005), { ...h, ...part })) found.push(peakTo(x, -2));
  if (!found.length) throw new Error(`no hits found for ${h.id}`);
  const spans = [];
  let at = 0;
  for (const x of found) spans.push([round(at / RATE), round((at + x.length) / RATE)]), (at += x.length + GAP);
  const all = new Float32Array(at);
  at = 0;
  for (const x of found) all.set(x, at), (at += x.length + GAP);
  peakTo(all, -1);
  banks.hits[h.id] = { file: save(all, 'hits', h.id), hits: spans };
  console.log(`hits ${h.id}: ${spans.length}`);
}

// engines: one seamless loop from each stretch where a recorded engine held its revs, the
// note it holds measured (`hz`, the strongest harmonic comb over the stretch, any unit the
// bank keeps to: only the ratios count); played crossfaded by the revs (core/LoopEngine.ts)
for (const e of spec.engines ?? []) {
  const loops = [];
  for (const [i, l] of e.loops.entries()) {
    const z = loop(await cut({ src: l.src ?? e.src, from: l.from, to: l.to }, 0.005), Math.min(0.6, (l.to - l.from) / 4));
    // every loop as loud as the others: how loud the engine plays is the game's to say
    rmsTo(z, -20);
    const pad = Math.round(0.15 * RATE);
    const y = new Float32Array(z.length + 2 * pad);
    y.set(z.subarray(z.length - pad), 0);
    y.set(z, pad);
    y.set(z.subarray(0, pad), pad + z.length);
    loops.push({ file: save(y, 'engines', `${e.id}-${i}`), hz: l.hz, loop: [round(pad / RATE), round((pad + z.length) / RATE)] });
  }
  loops.sort((a, b) => a.hz - b.hz);
  banks.engines[e.id] = { name: e.name, idle: e.idle, top: e.top, loops };
  console.log(`engine ${e.id}: ${loops.length} loops, ${loops.map((l) => l.hz).join(' ')}`);
}

// the files of earlier cuts go
for (const dir of KINDS)
  for (const f of readdirSync(join(out, dir))) if (!written.has(`${dir}/${f}`)) rmSync(join(out, dir, f));
writeFileSync(join(root, 'src/data/soundBanks.json'), JSON.stringify(banks) + '\n');
console.log('wrote public/sounds/ and src/data/soundBanks.json');

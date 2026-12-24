// npm run build-radio — cut the car radio's music into short pieces.
//
// Reads scripts/radio/radio.json (the tracks, in the order they were added) and each track's
// file in scripts/.cache/radio/<id>.(flac|wav|mp3), evens their loudness, and writes
// public/radio/<id>-<piece>.<hash>.mp3 and src/data/radioBanks.json. The page loads only the
// pieces it is about to play (core/RadioPlayer.ts): a whole track decoded is some 60 MB.
// A track whose file is not on this machine keeps the pieces it already has.
// `npm run build-radio -- <id> …` cuts only these again.
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const spec = JSON.parse(readFileSync(join(root, 'scripts/radio/radio.json'), 'utf8'));
const cache = join(root, 'scripts/.cache/radio');
const out = join(root, 'public/radio');
const banksFile = join(root, 'src/data/radioBanks.json');
mkdirSync(out, { recursive: true });

const RATE = 44100;
const CH = 2;
/** Each piece carries this much of its neighbours on both sides (s): the player lays one over the next, and a decoder that shifts a whole file shifts them all alike. */
const PAD = 0.1;
const only = process.argv.slice(2);
const before = existsSync(banksFile) ? JSON.parse(readFileSync(banksFile, 'utf8')).tracks : {};
const round = (t) => Math.round(t * 1000) / 1000;

/** The track's loudness (LUFS), as ffmpeg's EBU R128 meter reads it. */
function loudness(file) {
  const { stderr } = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const found = [...stderr.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].at(-1);
  if (!found) throw new Error(`${file}: no loudness read`);
  return Number(found[1]);
}

const tracks = {};
for (const t of spec.tracks) {
  const file = ['flac', 'wav', 'mp3'].map((ext) => join(cache, `${t.id}.${ext}`)).find(existsSync);
  const names = { title: t.title, artist: t.artist };
  if (!file || (only.length && !only.includes(t.id))) {
    if (!before[t.id]) throw new Error(`${t.id}: not in scripts/.cache/radio/, and never cut before`);
    tracks[t.id] = { ...before[t.id], ...names };
    continue;
  }
  const lufs = loudness(file);
  const cut = [...(t.from ? ['-ss', String(t.from)] : []), ...(t.to ? ['-to', String(t.to)] : [])];
  // one gain for the whole track, and a limiter for the few peaks it lifts too high
  const pcm = execFileSync(
    'ffmpeg',
    ['-v', 'error', ...cut, '-i', file, '-af', `volume=${(spec.loudness - lufs).toFixed(2)}dB,alimiter=limit=0.89:level=false`, '-ac', String(CH), '-ar', String(RATE), '-f', 'f32le', '-'],
    { maxBuffer: 1 << 30 },
  );
  const frame = 4 * CH;
  const frames = Math.floor(pcm.length / frame);
  const per = Math.round(spec.piece * RATE);
  const pad = Math.round(PAD * RATE);
  const files = [];
  // a last piece under two seconds is not worth a file: the track ends before it
  const count = Math.max(1, Math.floor(frames / per) + (frames % per > 2 * RATE ? 1 : 0));
  for (let i = 0; i < count; i++) {
    const a = i * per - pad,
      b = Math.min(frames, (i + 1) * per) + pad;
    // silence before the first piece and after the last, so that every piece is padded alike
    const piece = Buffer.alloc((b - a) * frame);
    pcm.copy(piece, Math.max(0, -a) * frame, Math.max(0, a) * frame, Math.min(frames, b) * frame);
    const tmp = join(out, `${t.id}.tmp.mp3`);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', String(CH), '-i', '-', '-c:a', 'libmp3lame', '-b:a', '112k', tmp], { input: piece });
    const name = `${t.id}-${i}.${createHash('sha1').update(readFileSync(tmp)).digest('hex').slice(0, 8)}.mp3`;
    renameSync(tmp, join(out, name));
    files.push(`radio/${name}`);
  }
  tracks[t.id] = { ...names, length: round(Math.min(frames, count * per) / RATE), files };
  console.log(`${t.id}: ${round(frames / RATE)} s, ${files.length} pieces, ${lufs} LUFS before`);
}
writeFileSync(banksFile, JSON.stringify({ piece: spec.piece, pad: PAD, tracks }) + '\n');
// the pieces of earlier cuts go
const kept = new Set(Object.values(tracks).flatMap((t) => t.files.map((f) => f.slice('radio/'.length))));
for (const f of readdirSync(out)) if (!kept.has(f)) rmSync(join(out, f));
console.log(`wrote public/radio/ (${kept.size} pieces) and src/data/radioBanks.json`);

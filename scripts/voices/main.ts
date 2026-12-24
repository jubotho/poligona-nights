// npm run build-voices — the police radio's recorded words.
//
// Writes scripts/.cache/voices/clauses.json: every clause each voice has to say
// (src/data/policeRadio.ts), with its stress marks and the name of its recording. A voice
// model reads them into scripts/.cache/voices/<name>.wav (scripts/voices/record.py is one
// way), and run again this trims, evens and packs what is there into public/voices/ and
// src/data/voiceBanks.json. The recordings are kept clean: the sound of a police set is put
// on them in the browser (src/core/radioVoice.ts). A clause with no recording keeps the one
// it had, and is listed.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { clausesToRecord, plain, type Speaker } from '../../src/data/policeRadio';
import { districts } from '../../src/world/Districts';

const root = process.cwd();
const cache = join(root, 'scripts/.cache/voices');
const out = join(root, 'public/voices');
const banksFile = join(root, 'src/data/voiceBanks.json');
mkdirSync(cache, { recursive: true });
mkdirSync(out, { recursive: true });
const sha = (data: string | Buffer, n: number): string => createHash('sha1').update(data).digest('hex').slice(0, n);

const RATE = 24000;
/** Quieter than this (of the clause's own peak) at its ends is silence, cut to `KEEP` seconds. */
const FLOOR = 0.02;
const KEEP = 0.03;
/** Every clause as loud as the next: the level (RMS) of its louder parts. */
const LEVEL = 0.16;

const wanted = clausesToRecord(districts().list.map((d) => d.short));
const before = JSON.parse(readFileSync(banksFile, 'utf8')) as Record<Speaker, Record<string, [string, number]>>;
const clauses: { who: Speaker; name: string; text: string }[] = [];
const banks = {} as typeof before;
const missing: string[] = [];

for (const who of Object.keys(wanted) as Speaker[]) {
  banks[who] = {};
  for (const text of wanted[who]) {
    const name = `${who}-${sha(text, 12)}`;
    clauses.push({ who, name, text });
    const wav = join(cache, `${name}.wav`);
    const key = plain(text);
    if (!existsSync(wav)) {
      const had = before[who]?.[key];
      if (had && existsSync(join(root, 'public', had[0]))) banks[who][key] = had;
      else missing.push(`${who}: ${key}`);
      continue;
    }
    const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', wav, '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
    const pcm = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
    const peak = pcm.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
    let a = 0,
      b = pcm.length;
    while (a < b && Math.abs(pcm[a]!) < peak * FLOOR) a++;
    while (b > a && Math.abs(pcm[b - 1]!) < peak * FLOOR) b--;
    const cut = pcm.slice(Math.max(0, a - KEEP * RATE), Math.min(pcm.length, b + KEEP * RATE));
    const loud = cut.filter((v) => Math.abs(v) > peak * 0.1);
    const rms = Math.sqrt(loud.reduce((s, v) => s + v * v, 0) / Math.max(1, loud.length));
    const gain = Math.min(LEVEL / (rms || 1), 0.95 / (peak || 1));
    for (let i = 0; i < cut.length; i++) cut[i]! *= gain * Math.min(1, i / 120, (cut.length - 1 - i) / 120);
    const tmp = join(cache, 'packed.tmp.mp3');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(RATE), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '40k', tmp], { input: Buffer.from(cut.buffer) });
    const data = readFileSync(tmp);
    const file = `voices/${who}.${sha(data, 8)}.mp3`;
    writeFileSync(join(root, 'public', file), data);
    banks[who][key] = [file, Math.round((cut.length / RATE) * 100) / 100];
  }
}
writeFileSync(join(cache, 'clauses.json'), JSON.stringify(clauses, null, 1) + '\n');
writeFileSync(banksFile, JSON.stringify(banks) + '\n');
const kept = new Set(Object.values(banks).flatMap((b) => Object.values(b).map(([f]) => f.slice('voices/'.length))));
for (const f of readdirSync(out)) if (f.endsWith('.mp3') && !kept.has(f)) rmSync(join(out, f));
console.log(`${clauses.length} clauses, ${kept.size} recordings in public/voices/; ${missing.length} with none`);
for (const m of missing.slice(0, 20)) console.log(`  no recording: ${m}`);

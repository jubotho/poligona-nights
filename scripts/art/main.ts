/**
 * Draws the story's pictures (`pieces.ts`) into `public/art/`, each file named by its content's
 * hash, and names them in `src/data/artFiles.json`, which the game reads.
 *
 *   npm run story-art -- <name> [<name>...]   draws these anew (portraits first, by themselves)
 *   npm run story-art -- <name> --from <file.jpg>   takes a drawing that is there already (one that was chosen)
 *
 * It costs money (about $0.13 a drawing) and needs GEMINI_API_KEY in `.env.local`: run by hand,
 * never by a build. Look at what came before committing it.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import jpeg from 'jpeg-js';
import { STYLE, draw } from '../whatsnew/picture';
import type { Part } from '../whatsnew/picture';
import { LOOKS, PIECES } from './pieces';
import type { Piece } from './pieces';

const DIR = 'public/art';
const LIST = 'src/data/artFiles.json';
const QUALITY = { portrait: 84, scene: 80 };

/** `text` with `from` changed; the style's words are shared with the news, so a change there must be seen here. */
function reword(text: string, from: string, to: string): string {
  if (!text.includes(from)) throw new Error(`the style no longer says "${from}"`);
  return text.replace(from, to);
}
const STORY = reword(STYLE, 'a piece of news of a video game', 'a story mission of a video game');
const WIDE = reword(STORY, 'Square, painted', 'Wide 16:9, painted');

const files = JSON.parse(readFileSync(LIST, 'utf8')) as Record<string, string>;

function face(who: string): Part[] {
  const file = files[`face-${who}`];
  if (!file) throw new Error(`draw face-${who} first`);
  return [
    { text: `The next picture shows only what ${who.toUpperCase()} looks like: keep the face, hair and clothes. Take nothing else from it, neither pose nor background.` },
    { inlineData: { mimeType: 'image/jpeg', data: readFileSync(join(DIR, file)).toString('base64') } },
  ];
}

/** Half as wide and high: each pixel the mean of four. */
function half(p: { width: number; height: number; data: Uint8Array }): { width: number; height: number; data: Buffer } {
  const width = p.width >> 1,
    height = p.height >> 1;
  const data = Buffer.alloc(width * height * 4, 255);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      for (let k = 0; k < 3; k++) {
        const at = (y * 2 * p.width + x * 2) * 4 + k,
          under = at + p.width * 4;
        data[(y * width + x) * 4 + k] = (p.data[at]! + p.data[at + 4]! + p.data[under]! + p.data[under + 4]!) >> 2;
      }
  return { width, height, data };
}

async function make(name: string, piece: Piece): Promise<void> {
  const log = (line: string): void => console.log(`${name}: ${line}`);
  const key = process.env.GEMINI_API_KEY ?? '';
  const drawn =
    piece.kind === 'portrait'
      ? await draw(key, `A CHARACTER PORTRAIT, not a street scene and with no cars: one person alone, head and shoulders, filling the frame, in three-quarter view, against an almost flat deep purple background that runs to the very edges, with no border, white margin, inner panel or frame line anywhere, nothing but plain colour behind the person. ${LOOKS[piece.who]}. ${piece.detail}`, log, { style: STORY, aspect: '1:1', faces: [], makes: true })
      : await draw(key, `${piece.scene} ${piece.who.map((w) => LOOKS[w]).join('. ')}.`, log, { style: WIDE, aspect: '16:9', faces: piece.who.flatMap(face), makes: true });
  keep(name, piece, drawn);
}

/** `drawn` made as light as the game wants it, under its own hash, in place of the one before. */
function keep(name: string, piece: Piece, drawn: Buffer): void {
  const full = jpeg.decode(drawn, { maxMemoryUsageInMB: 512 });
  const out = Buffer.from(jpeg.encode(piece.kind === 'portrait' ? half(full) : full, QUALITY[piece.kind]).data);
  const file = `${name}.${createHash('sha1').update(out).digest('hex').slice(0, 8)}.jpg`;
  const old = files[name];
  writeFileSync(join(DIR, file), out);
  if (old && old !== file) rmSync(join(DIR, old), { force: true });
  files[name] = file;
  writeFileSync(LIST, `${JSON.stringify(Object.fromEntries(Object.entries(files).sort()), null, 2)}\n`);
  console.log(`${name}: ${file}, ${Math.round(out.length / 1024)} KB`);
}

const args = process.argv.slice(2);
const from = args.indexOf('--from');
const names = from < 0 ? args : args.slice(0, from);
for (const n of names) if (!PIECES[n]) throw new Error(`no piece "${n}": ${Object.keys(PIECES).join(', ')}`);
if (!names.length) throw new Error(`name what to draw: ${Object.keys(PIECES).join(', ')}`);
mkdirSync(DIR, { recursive: true });
// a scene is given its people's portraits, so those come first
if (from >= 0) {
  if (names.length !== 1) throw new Error('--from is for one picture');
  keep(names[0]!, PIECES[names[0]!]!, readFileSync(args[from + 1]!));
} else for (const kind of ['portrait', 'scene'] as const) await Promise.all(names.filter((n) => PIECES[n]!.kind === kind).map((n) => make(n, PIECES[n]!)));

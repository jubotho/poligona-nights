/**
 * Bakes the map (`npm run bake-map`): builds the world once from the raw street data and
 * what was found in the aerial photos, and writes it cut into cells: `index.json` and
 * `c/<cx>_<cy>.json` (src/world/MapData.ts). The page and the game server read only
 * these. Run before every build, dev server and smoke run, so the cells are never older
 * than the code and data that shape them (road widths, lamps, parking).
 *
 *   node scripts/.cache/map-bake/main.js [--area city] [--in DIR] [--out DIR] [--cell METRES]
 *
 * --in    where osm.json (from `npm run fetch-map`), cars.json and canopy.json (from
 *         `npm run fetch-imagery`) are: data/map
 * --out   where the cells go: public/map (not in git: built from --in)
 * --area  city: the wide area of src/data/mapArea.json instead of the district. Its
 *         streets come from scripts/.cache/map/<name>/osm.json (`npm run fetch-map --
 *         --area city`), the cars and crowns still from data/map (the photos cover the
 *         district), and the cells go to scripts/.cache/map-baked/<name>, from where
 *         `npm run push-map` puts them on the game server. Give Node room for it:
 *         NODE_OPTIONS=--max-old-space-size=12000
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { MAP_CELLS } from '../../src/data/map';
import MAP_AREA from '../../src/data/mapArea.json';
import { bakeMap } from '../../src/world/MapBake';

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
}

function readJson<T>(file: string): T | null {
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as T) : null;
}

const wide = process.argv.includes('--area') ? (MAP_AREA as unknown as Record<string, { name?: string } | undefined>)[arg('area', '')] : null;
if (process.argv.includes('--area') && !wide?.name) {
  console.error(`no area "${arg('area', '')}" in src/data/mapArea.json`);
  process.exit(1);
}
const photos = resolve('data/map');
const src = resolve(arg('in', wide ? `scripts/.cache/map/${wide.name}` : 'data/map'));
const out = resolve(arg('out', wide ? `scripts/.cache/map-baked/${wide.name}` : 'public/map'));
const osm = readJson<Parameters<typeof bakeMap>[0]['osm']>(join(src, 'osm.json'));
if (!osm) {
  console.error(`no ${join(src, 'osm.json')}: fetch the street data first (npm run fetch-map${wide ? ' -- --area ' + arg('area', '') : ''})`);
  process.exit(1);
}
const started = Date.now();
const { index, cells, overview } = bakeMap({
  osm,
  cars: readJson(join(src, 'cars.json')) ?? readJson(join(photos, 'cars.json')),
  canopy: readJson(join(src, 'canopy.json')) ?? readJson(join(photos, 'canopy.json')),
  cell: Number(arg('cell', String(MAP_CELLS.size))),
});

// the same bake already there: leave the files as they are (a dev server would reload for nothing)
if (readJson<{ id: string }>(join(out, 'index.json'))?.id === index.id && existsSync(join(out, 'c')) && readdirSync(join(out, 'c')).length === cells.size) {
  console.log(`map ${index.id} is already baked in ${out}`);
  process.exit(0);
}
rmSync(join(out, 'c'), { recursive: true, force: true });
mkdirSync(join(out, 'c'), { recursive: true });
let bytes = 0,
  largest = 0;
for (const [key, rows] of cells) {
  const text = JSON.stringify(rows);
  bytes += text.length;
  largest = Math.max(largest, text.length);
  writeFileSync(join(out, 'c', `${key}.json`), text);
}
writeFileSync(join(out, 'overview.json'), JSON.stringify(overview));
// the index last: who finds it finds a whole map
writeFileSync(join(out, 'index.json'), JSON.stringify(index));
const mb = (n: number): string => (n / 1e6).toFixed(1);
console.log(`baked map ${index.id} into ${out} in ${((Date.now() - started) / 1000).toFixed(1)} s:`, index.counts);
console.log(`${cells.size} cells of ${index.cell} m, ${mb(bytes)} MB in all, the largest ${mb(largest)} MB; the overview ${mb(JSON.stringify(overview).length)} MB`);

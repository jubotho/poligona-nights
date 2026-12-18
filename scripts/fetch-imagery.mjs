#!/usr/bin/env node
// Bakes aerial imagery of Poligona, Sofia into public/imagery/ (tiles + manifest) for
// the minimap and the Tab map, and finds where trees stand and cars are parked in it
// (data/map/canopy.json and cars.json, scripts/imagery/detect*.mjs: what `npm run bake-map`
// builds the map's parking and tree crowns from; in git, since the photos are not).
//
// Run once during setup (`npm run fetch-imagery`). The game only reads the baked files.
// Downloads are kept in scripts/.cache/imagery and never requested again, so re-running
// is cheap; the tiles in public/imagery are copies of them.
//
//   node scripts/fetch-imagery.mjs              download missing tiles, then rebuild everything
//   node scripts/fetch-imagery.mjs --offline    no network: rebuild everything from the cache
//   node scripts/fetch-imagery.mjs --debug      also write a parked-car preview into scripts/.cache
//   node scripts/fetch-imagery.mjs --area city  the wide area of mapArea.json (all of Sofia):
//     its streets from scripts/.cache/map/<name>/osm.json, its crowns and cars written there
//     too (what `npm run bake-map -- --area city` reads), about 140,000 tiles, ~4 GB
//   --raw DIR --out DIR --map-data DIR   other places for the downloads, the baked tiles and
//     the crowns and cars (on the game server: under /var/lib/poligona)
//
// How far it is: a line every 30 s, and progress.json in the downloads' folder.
import { copyFile, link, mkdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { detectCanopy } from './imagery/detectCanopy.mjs';
import { detectCars } from './imagery/detectCars.mjs';

/** Extra ground around the playable rectangle, in metres (the camera sees past the border). */
const MARGIN_M = 230;
const ZOOMS = [15, 16, 17, 18, 19];
/** Zoom used for tree crowns (0.44 m per pixel at this latitude). */
const CANOPY_ZOOM = 18;
/** Zoom used for parked cars (0.22 m per pixel: a car is about 20 × 8 pixels). */
const CARS_ZOOM = 19;
const TILE = 256;
const SOURCE = {
  name: 'Esri World Imagery',
  attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
  url: (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`,
};
const CONCURRENCY = 4;
/** Anything smaller than this is the provider's "no data" placeholder, not a photo. */
const MIN_BYTES = 3600;

const HERE = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const args = new Set(argv);
const arg = (name) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const OFFLINE = args.has('--offline');
const DEBUG = args.has('--debug');
/** The area to bake: src/data/mapArea.json, shared with the game (the district, or `--area city`). */
const AREA = JSON.parse(readFileSync(resolve(HERE, '../src/data/mapArea.json'), 'utf8'));
const WIDE = arg('area') ? AREA[arg('area')] : null;
if (arg('area') && !WIDE?.bbox) {
  console.error(`no area "${arg('area')}" in src/data/mapArea.json`);
  process.exit(1);
}
const BBOX = WIDE ? WIDE.bbox : AREA.bbox;
const OUT = resolve(arg('out') ?? resolve(HERE, '../public/imagery'));
/** What the map bake reads next to the street data (`npm run bake-map`). */
const MAP_DATA = resolve(arg('map-data') ?? (WIDE ? resolve(HERE, `.cache/map/${WIDE.name}`) : resolve(HERE, '../data/map')));
/** Untouched downloads. */
const RAW = resolve(arg('raw') ?? resolve(HERE, '.cache/imagery'));

const DEG = Math.PI / 180;
const lon2x = (lon, z) => ((lon + 180) / 360) * 2 ** z;
const lat2y = (lat, z) => ((1 - Math.log(Math.tan(lat * DEG) + 1 / Math.cos(lat * DEG)) / Math.PI) / 2) * 2 ** z;

function tileRange(z) {
  const dLat = MARGIN_M / 111320;
  const dLon = MARGIN_M / (111320 * Math.cos(((BBOX.south + BBOX.north) / 2) * DEG));
  return {
    x0: Math.floor(lon2x(BBOX.west - dLon, z)),
    x1: Math.floor(lon2x(BBOX.east + dLon, z)),
    y0: Math.floor(lat2y(BBOX.north + dLat, z)),
    y1: Math.floor(lat2y(BBOX.south - dLat, z)),
  };
}

const tilePath = (z, x, y) => resolve(RAW, String(z), `${x}_${y}.jpg`);
const outPath = (z, x, y) => resolve(OUT, String(z), `${x}_${y}.jpg`);
const exists = async (p) => {
  try {
    return (await stat(p)).size >= MIN_BYTES;
  } catch {
    return false;
  }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchTile(z, x, y) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(SOURCE.url(z, x, y), {
        headers: { 'User-Agent': 'map-imagery-bake-script/1.0' },
        signal: AbortSignal.timeout(30_000),
      });
      if (res.status === 404) return 'missing';
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < MIN_BYTES) return 'missing';
      await writeFile(tilePath(z, x, y), buf);
      return 'ok';
    } catch (err) {
      if (attempt === 4) {
        console.warn(`  tile ${z}/${x}/${y} failed: ${err.message}`);
        return 'failed';
      }
      await sleep(1500 * attempt);
    }
  }
  return 'failed';
}

/** How far the run is: the log every 30 s, and RAW/progress.json. */
const progress = {
  started: new Date().toISOString(),
  area: WIDE ? WIDE.name : 'district',
  phase: 'download',
  levels: {},
  finished: null,
  error: null,
};
let lastLog = 0;
let lastWrite = 0;
let writing = Promise.resolve();
function report(force = false) {
  const now = Date.now();
  if (!force && now - lastWrite <= 5000) return writing;
  lastWrite = now;
  // one write at a time: the workers report side by side
  writing = writing.then(async () => {
    progress.updated = new Date().toISOString();
    await mkdir(RAW, { recursive: true });
    await writeFile(resolve(RAW, 'progress.json.part'), JSON.stringify(progress, null, 1));
    await rename(resolve(RAW, 'progress.json.part'), resolve(RAW, 'progress.json'));
  });
  return writing;
}
function tell(z, l, force = false) {
  const now = Date.now();
  if (!force && now - lastLog < 30_000) return;
  lastLog = now;
  const rate = l.fetched / Math.max(1, (now - l.t0) / 1000);
  const left = l.todo - l.fetched - l.missing;
  const eta = rate > 0 && left > 0 ? `, about ${Math.ceil(left / rate / 60)} min left at ${rate.toFixed(1)} tiles/s` : '';
  console.log(`z${z}: ${l.have}/${l.total} on disk, ${l.fetched} fetched now, ${l.missing} unavailable${eta}`);
}

async function download() {
  const levels = {};
  for (const z of ZOOMS) {
    const r = tileRange(z);
    await mkdir(resolve(RAW, String(z)), { recursive: true });
    await mkdir(resolve(OUT, String(z)), { recursive: true });
    const todo = [];
    let have = 0;
    for (let y = r.y0; y <= r.y1; y++) {
      for (let x = r.x0; x <= r.x1; x++) {
        if (await exists(tilePath(z, x, y))) have++;
        else todo.push([x, y]);
      }
    }
    const total = (r.x1 - r.x0 + 1) * (r.y1 - r.y0 + 1);
    let missing = 0;
    const l = (progress.levels[z] = { total, have, todo: todo.length, fetched: 0, missing: 0, failed: 0, t0: Date.now() });
    await report(true);
    if (todo.length && !OFFLINE) {
      console.log(`z${z}: ${have}/${total} on disk, fetching ${todo.length}…`);
      let next = 0;
      const worker = async () => {
        while (next < todo.length) {
          const [x, y] = todo[next++];
          const res = await fetchTile(z, x, y);
          if (res === 'ok') {
            have++;
            l.fetched++;
          } else {
            missing++;
            l.missing++;
            if (res === 'failed') l.failed++;
          }
          l.have = have;
          tell(z, l);
          await report();
          await sleep(40);
        }
      };
      await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    } else {
      missing = todo.length;
    }
    l.have = have;
    l.missing = missing;
    l.seconds = Math.round((Date.now() - l.t0) / 1000);
    await report(true);
    console.log(`z${z}: ${have}/${total} tiles${missing ? `, ${missing} unavailable` : ''}`);
    // a level is only useful when it is (nearly) complete
    if (have / total >= 0.97) levels[z] = r;
  }
  return levels;
}

/** The downloaded tiles into public/imagery: linked where the disk allows (no second copy), else copied. */
async function publishTiles(levels) {
  for (const [key, range] of Object.entries(levels)) {
    const z = Number(key);
    await mkdir(resolve(OUT, String(z)), { recursive: true });
    for (let y = range.y0; y <= range.y1; y++) {
      for (let x = range.x0; x <= range.x1; x++) {
        const from = tilePath(z, x, y),
          to = outPath(z, x, y);
        try {
          await unlink(to).catch(() => {});
          await link(from, to);
        } catch {
          try {
            await copyFile(from, to);
          } catch {
            /* missing tile */
          }
        }
      }
    }
  }
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const levels = await download();
  const zooms = Object.keys(levels).map(Number);
  if (zooms.length === 0) {
    console.error('No complete imagery level is available; nothing written.');
    process.exit(1);
  }

  // keep hand-tuned calibration (offset / lean) from an existing manifest
  let previous = {};
  try {
    previous = JSON.parse(await readFile(resolve(OUT, 'manifest.json'), 'utf8'));
  } catch {
    /* first bake */
  }
  const manifest = {
    version: 1,
    source: SOURCE.name,
    attribution: SOURCE.attribution,
    fetched: previous.fetched && OFFLINE ? previous.fetched : new Date().toISOString(),
    bbox: BBOX,
    tileSize: TILE,
    levels,
    // metres to shift the imagery east / south so it lines up with the street data
    offset: previous.offset ?? [0, 0],
    // metres the imagery shows a rooftop displaced east / south per metre of building height
    lean: previous.lean ?? [0, 0],
  };
  await publishTiles(levels);
  await writeFile(resolve(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log(`manifest: levels ${zooms.join(', ')}`);

  await mkdir(MAP_DATA, { recursive: true });
  if (levels[CANOPY_ZOOM]) {
    progress.phase = 'canopy';
    await report(true);
    const trees = await detectCanopy(levels[CANOPY_ZOOM], CANOPY_ZOOM, tilePath, BBOX, (done, of) => {
      progress.canopy = { done, of };
      void report();
      if (done === of || Date.now() - lastLog > 30_000) {
        lastLog = Date.now();
        console.log(`canopy: ${done} of ${of} pieces`);
      }
    });
    await writeFile(resolve(MAP_DATA, 'canopy.json'), JSON.stringify({ version: 1, source: SOURCE.name, zoom: CANOPY_ZOOM, trees }));
    console.log(`canopy: ${trees.length} tree crowns`);
  }
  if (levels[CARS_ZOOM]) {
    try {
      progress.phase = 'cars';
      await report(true);
      const map = JSON.parse(await readFile(resolve(MAP_DATA, 'osm.json'), 'utf8'));
      const { center } = AREA;
      const debug = DEBUG ? { debugAt: [center.lat, center.lon], debugOut: resolve(HERE, '.cache/cars_preview.jpg') } : {};
      const cars = await detectCars(levels[CARS_ZOOM], CARS_ZOOM, tilePath, map, {
        ...debug,
        onProgress: (done, of, found) => {
          progress.cars = { done, of, found };
          void report();
          if (done === of || Date.now() - lastLog > 30_000) {
            lastLog = Date.now();
            console.log(`cars: ${done} of ${of} pieces, ${found} cars so far`);
          }
        },
      });
      await writeFile(resolve(MAP_DATA, 'cars.json'), JSON.stringify({ version: 1, source: SOURCE.name, zoom: CARS_ZOOM, cars }));
      console.log(`cars: ${cars.length} parked cars`);
    } catch (err) {
      console.warn(`cars: skipped (${err.message})`);
    }
  }
  progress.phase = null;
  progress.finished = new Date().toISOString();
  await report(true);
  console.log(`Done → ${OUT}`);
}

main().catch(async (err) => {
  console.error(err);
  progress.error = String(err?.stack ?? err);
  await report(true).catch(() => {});
  process.exit(1);
});

#!/usr/bin/env node
// Bakes aerial imagery of Poligona, Sofia into public/imagery/ (tiles + manifest) for
// the minimap and the Tab map, and finds where trees stand and cars are parked in it
// (public/imagery/canopy.json and cars.json, scripts/imagery/detect*.mjs).
//
// Run once during setup (`npm run fetch-imagery`). The game only reads the baked files.
// Downloads are kept in scripts/.cache/imagery and never requested again, so re-running
// is cheap; the tiles in public/imagery are copies of them.
//
//   node scripts/fetch-imagery.mjs              download missing tiles, then rebuild everything
//   node scripts/fetch-imagery.mjs --offline    no network: rebuild everything from the cache
//   node scripts/fetch-imagery.mjs --debug      also write a parked-car preview into scripts/.cache
//
// The imagery is third-party and licensed by its provider: keep it for personal use,
// keep the attribution, and do not redistribute the tiles (public/imagery is git-ignored).
import { copyFile, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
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
/** The area to bake: src/data/mapArea.json, shared with the game. */
const { bbox: BBOX } = JSON.parse(readFileSync(resolve(HERE, '../src/data/mapArea.json'), 'utf8'));
const OUT = resolve(HERE, '../public/imagery');
/** Untouched downloads. */
const RAW = resolve(HERE, '.cache/imagery');
const args = new Set(process.argv.slice(2));
const OFFLINE = args.has('--offline');
const DEBUG = args.has('--debug');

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
    if (todo.length && !OFFLINE) {
      console.log(`z${z}: ${have}/${total} on disk, fetching ${todo.length}…`);
      let next = 0;
      const worker = async () => {
        while (next < todo.length) {
          const [x, y] = todo[next++];
          const res = await fetchTile(z, x, y);
          if (res === 'ok') have++;
          else missing++;
          await sleep(40);
        }
      };
      await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    } else {
      missing = todo.length;
    }
    console.log(`z${z}: ${have}/${total} tiles${missing ? `, ${missing} unavailable` : ''}`);
    // a level is only useful when it is (nearly) complete
    if (have / total >= 0.97) levels[z] = r;
  }
  return levels;
}

/** Copy the downloaded tiles into public/imagery. */
async function publishTiles(levels) {
  for (const [key, range] of Object.entries(levels)) {
    const z = Number(key);
    for (let y = range.y0; y <= range.y1; y++) {
      for (let x = range.x0; x <= range.x1; x++) {
        try {
          await copyFile(tilePath(z, x, y), outPath(z, x, y));
        } catch {
          /* missing tile */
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
    license: 'Third-party imagery: personal use only, keep the attribution, do not redistribute.',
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

  if (levels[CANOPY_ZOOM]) {
    const trees = await detectCanopy(levels[CANOPY_ZOOM], CANOPY_ZOOM, tilePath, BBOX);
    await writeFile(resolve(OUT, 'canopy.json'), JSON.stringify({ version: 1, source: SOURCE.name, zoom: CANOPY_ZOOM, trees }));
    console.log(`canopy: ${trees.length} tree crowns`);
  }
  if (levels[CARS_ZOOM]) {
    try {
      const map = JSON.parse(await readFile(resolve(HERE, '../public/poligona_map.json'), 'utf8'));
      const { center } = JSON.parse(readFileSync(resolve(HERE, '../src/data/mapArea.json'), 'utf8'));
      const debug = DEBUG ? { debugAt: [center.lat, center.lon], debugOut: resolve(HERE, '.cache/cars_preview.jpg') } : {};
      const cars = await detectCars(levels[CARS_ZOOM], CARS_ZOOM, tilePath, map, debug);
      await writeFile(resolve(OUT, 'cars.json'), JSON.stringify({ version: 1, source: SOURCE.name, zoom: CARS_ZOOM, cars }));
      console.log(`cars: ${cars.length} parked cars`);
    } catch (err) {
      console.warn(`cars: skipped (${err.message})`);
    }
  }
  console.log(`Done → ${OUT}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

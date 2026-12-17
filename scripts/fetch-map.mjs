#!/usr/bin/env node
// Fetches the real OpenStreetMap geometry of an area into osm.json: what `npm run bake-map`
// builds the map's cells from. The game only reads the baked cells.
//
//   node scripts/fetch-map.mjs                  the district (src/data/mapArea.json `bbox`) into data/map/osm.json, in git
//   node scripts/fetch-map.mjs --area city      the wide area (`city` there) into scripts/.cache/map/<its name>/osm.json
//   ... --offline                               no network: build osm.json again from the kept answers
//
// A wide area is asked in pieces (`piece` degrees a side), one request each with a pause
// between, and every answer is kept (scripts/.cache/overpass): a run that stops goes on
// where it was, and nothing is ever asked twice.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];
const HERE = dirname(fileURLToPath(import.meta.url));
/** The areas: src/data/mapArea.json, shared with the game. */
const MAP_AREA = JSON.parse(readFileSync(resolve(HERE, '../src/data/mapArea.json'), 'utf8'));
const AREA = process.argv.includes('--area') ? process.argv[process.argv.indexOf('--area') + 1] : '';
const WIDE = AREA ? MAP_AREA[AREA] : null;
if (AREA && !WIDE?.bbox) {
  console.error(`no area "${AREA}" in src/data/mapArea.json`);
  process.exit(1);
}
const BBOX = WIDE ? WIDE.bbox : MAP_AREA.bbox;
const OUT = WIDE ? resolve(HERE, `.cache/map/${WIDE.name}/osm.json`) : resolve(HERE, '../data/map/osm.json');
const RAW_DIR = resolve(HERE, `.cache/overpass/${WIDE ? WIDE.name : 'district'}`);
/** Seconds between two requests of a wide area. */
const PAUSE = 12;

/** The area cut into pieces of at most `piece` degrees a side (one piece: the whole of it). */
function pieces() {
  const step = WIDE?.piece;
  if (!step) return [{ key: 'all', ...BBOX }];
  const out = [];
  const rows = Math.ceil((BBOX.north - BBOX.south) / step - 1e-9),
    cols = Math.ceil((BBOX.east - BBOX.west) / (step * 1.4) - 1e-9);
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      out.push({
        key: `${i}_${j}`,
        south: BBOX.south + ((BBOX.north - BBOX.south) * i) / rows,
        north: BBOX.south + ((BBOX.north - BBOX.south) * (i + 1)) / rows,
        west: BBOX.west + ((BBOX.east - BBOX.west) * j) / cols,
        east: BBOX.west + ((BBOX.east - BBOX.west) * (j + 1)) / cols,
      });
    }
  }
  return out;
}

const query = (b) => `
[out:json][timeout:180][bbox:${b.south},${b.west},${b.north},${b.east}];
(
  way["highway"];
  way["building"];
  way["landuse"];
  way["leisure"];
  way["natural"];
  way["amenity"="parking"];
  relation["building"];
  relation["landuse"];
  relation["leisure"];
  node["amenity"];
  node["shop"];
  node["highway"="bus_stop"];
  node["highway"="crossing"];
  node["highway"="traffic_signals"];
  node["natural"="tree"];
  node["name"];
);
out geom;
`;

const KEEP_TAGS = new Set([
  'highway', 'name', 'name:en', 'int_name', 'ref', 'oneway', 'lanes', 'junction', 'maxspeed', 'service',
  'area', 'bridge', 'tunnel', 'layer', 'surface', 'footway', 'crossing', 'construction', 'width',
  'access', 'indoor', 'level', 'covered', 'location',
  'building', 'building:levels', 'height', 'building:colour', 'roof:colour', 'roof:shape',
  'addr:housenumber', 'addr:street', 'amenity', 'shop', 'landuse', 'leisure', 'natural',
  'parking', 'cuisine', 'brand', 'operator', 'office', 'tourism', 'public_transport', 'sport', 'place',
]);

function slimTags(tags) {
  if (!tags) return undefined;
  const out = {};
  for (const [k, v] of Object.entries(tags)) if (KEEP_TAGS.has(k)) out[k] = v;
  return Object.keys(out).length ? out : undefined;
}

const r7 = (n) => Math.round(n * 1e7) / 1e7;

/** Stitch the outer member ways of a multipolygon relation into closed rings. */
function stitchRings(members) {
  const segs = members
    .filter((m) => m.type === 'way' && m.role !== 'inner' && Array.isArray(m.geometry) && m.geometry.length > 1)
    .map((m) => m.geometry.map((p) => ({ lat: p.lat, lon: p.lon })));
  const rings = [];
  const same = (a, b) => Math.abs(a.lat - b.lat) < 1e-7 && Math.abs(a.lon - b.lon) < 1e-7;
  while (segs.length) {
    let ring = segs.pop();
    let grew = true;
    while (!same(ring[0], ring[ring.length - 1]) && grew) {
      grew = false;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        const end = ring[ring.length - 1];
        if (same(s[0], end)) ring = ring.concat(s.slice(1));
        else if (same(s[s.length - 1], end)) ring = ring.concat(s.slice(0, -1).reverse());
        else continue;
        segs.splice(i, 1);
        grew = true;
        break;
      }
    }
    if (ring.length >= 4 && same(ring[0], ring[ring.length - 1])) rings.push(ring);
  }
  return rings;
}

/** One piece's answer: the kept one if there is one, else asked now (and kept). `asked` says which. */
async function fetchPiece(piece) {
  const kept = resolve(RAW_DIR, `${piece.key}.json`);
  if (existsSync(kept)) return { json: JSON.parse(await readFile(kept, 'utf8')), asked: false };
  if (process.argv.includes('--offline')) {
    // a wide area half fetched can still be baked to try things on: loudly, and never the district in git
    if (!WIDE) throw new Error(`--offline, and no kept answer ${kept}`);
    console.warn(`!! piece ${piece.key} has not been fetched yet: this map has a hole there`);
    return { json: { elements: [] }, asked: false };
  }
  const QUERY = query(piece);
  let lastErr;
  // a wide area takes many requests and Overpass has bad hours: wait longer each time, for a long while
  const attempts = WIDE ? 12 : 4;
  for (let attempt = 0; attempt < attempts; attempt++) {
    for (const url of ENDPOINTS) {
      try {
        process.stdout.write(`→ ${url} … `);
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'User-Agent': 'osm-map-bake-script/1.0',
          },
          body: 'data=' + encodeURIComponent(QUERY),
          signal: AbortSignal.timeout(120_000),
        });
        const text = await res.text();
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        if (!text.trimStart().startsWith('{')) {
          const msg = /<strong[^>]*>([^<]+)<\/strong>\s*([^<]*)/.exec(text);
          throw new Error(msg ? `${msg[1]} ${msg[2]}`.trim().slice(0, 160) : 'non-JSON response');
        }
        const json = JSON.parse(text);
        if (!Array.isArray(json.elements) || json.elements.length === 0) throw new Error('empty response');
        console.log(`ok (${json.elements.length} elements)`);
        await mkdir(RAW_DIR, { recursive: true });
        await writeFile(kept, text);
        return { json, asked: true };
      } catch (err) {
        console.log(`failed: ${err.message}`);
        lastErr = err;
      }
    }
    const wait = (WIDE ? 40 : 15) * (attempt + 1);
    console.log(`  all endpoints busy, waiting ${wait}s before retrying…`);
    await new Promise((r) => setTimeout(r, wait * 1000));
  }
  throw lastErr;
}

/** Adds one answer's elements to `elements`; what an earlier piece already gave (the `seen` sets) is left out. */
function normalize(raw, elements, seen) {
  const seenWays = seen.ways;
  for (const el of raw.elements) {
    if (el.type === 'node') {
      const tags = slimTags(el.tags);
      if (!tags || seen.nodes.has(el.id)) continue;
      seen.nodes.add(el.id);
      elements.push({ type: 'node', id: el.id, lat: r7(el.lat), lon: r7(el.lon), tags });
    } else if (el.type === 'way') {
      if (seenWays.has(el.id) || !Array.isArray(el.geometry) || el.geometry.length < 2) continue;
      const tags = slimTags(el.tags);
      if (!tags) continue;
      seenWays.add(el.id);
      const way = {
        type: 'way',
        id: el.id,
        tags,
        geometry: el.geometry.map((p) => ({ lat: r7(p.lat), lon: r7(p.lon) })),
      };
      // node ids are only needed to build the road graph
      if (tags.highway) way.nodes = el.nodes;
      elements.push(way);
    } else if (el.type === 'relation' && Array.isArray(el.members)) {
      const tags = slimTags(el.tags);
      if (!tags || !(tags.building || tags.landuse || tags.leisure) || seen.relations.has(el.id)) continue;
      seen.relations.add(el.id);
      for (const ring of stitchRings(el.members)) {
        elements.push({
          type: 'way',
          id: seen.synthetic--,
          tags,
          geometry: ring.map((p) => ({ lat: r7(p.lat), lon: r7(p.lon) })),
        });
      }
    }
  }
}

const elements = [];
const seen = { nodes: new Set(), ways: new Set(), relations: new Set(), synthetic: -1 };
const todo = pieces();
try {
  for (const [i, piece] of todo.entries()) {
    if (todo.length > 1) console.log(`piece ${i + 1} of ${todo.length} (${piece.key})`);
    const { json, asked } = await fetchPiece(piece);
    normalize(json, elements, seen);
    // never hammer: a pause after every request that went out
    if (asked && i + 1 < todo.length) await new Promise((r) => setTimeout(r, PAUSE * 1000));
  }
} catch (err) {
  console.error(`Could not fetch the map: ${err.message}`);
  console.error(`Existing ${OUT} (if any) was left untouched; the answers so far are kept in ${RAW_DIR}.`);
  process.exit(1);
}
const count = (pred) => elements.filter(pred).length;
const stats = {
  roads: count((e) => e.type === 'way' && e.tags.highway),
  buildings: count((e) => e.type === 'way' && e.tags.building),
  areas: count((e) => e.type === 'way' && !e.tags.highway && !e.tags.building),
  nodes: count((e) => e.type === 'node'),
};
if (stats.roads < 50 || stats.buildings < 50) {
  console.error('Refusing to write: map looks incomplete', stats);
  process.exit(1);
}
const out = {
  version: 1,
  generator: 'scripts/fetch-map.mjs',
  source: 'OpenStreetMap contributors (ODbL) via Overpass API',
  fetched: new Date().toISOString(),
  bbox: BBOX,
  stats,
  elements,
};
await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(out));
console.log(`Wrote ${OUT}`);
console.log(stats);

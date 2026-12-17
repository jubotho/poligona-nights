#!/usr/bin/env node
// Fetches the real OpenStreetMap geometry of the played area into data/map/osm.json: what
// `npm run bake-map` builds the map's cells from.
// Run once during setup (`npm run fetch-map`); the game only reads the baked file.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];
const HERE = dirname(fileURLToPath(import.meta.url));
/** The area to bake: src/data/mapArea.json, shared with the game. */
const { bbox: BBOX } = JSON.parse(readFileSync(resolve(HERE, '../src/data/mapArea.json'), 'utf8'));
const OUT = resolve(HERE, '../data/map/osm.json');
const RAW_CACHE = resolve(HERE, '.cache/overpass_raw.json');

const QUERY = `
[out:json][timeout:180][bbox:${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east}];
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

async function fetchOverpass() {
  // `--offline` re-normalises the cached raw response without touching the network.
  if (process.argv.includes('--offline')) {
    console.log(`Using cached raw response ${RAW_CACHE}`);
    return JSON.parse(await readFile(RAW_CACHE, 'utf8'));
  }
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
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
        await mkdir(dirname(RAW_CACHE), { recursive: true });
        await writeFile(RAW_CACHE, text);
        return json;
      } catch (err) {
        console.log(`failed: ${err.message}`);
        lastErr = err;
      }
    }
    const wait = 15 * (attempt + 1);
    console.log(`  all endpoints busy, waiting ${wait}s before retrying…`);
    await new Promise((r) => setTimeout(r, wait * 1000));
  }
  throw lastErr;
}

function normalize(raw) {
  const elements = [];
  const seenWays = new Set();
  let synthetic = -1;
  for (const el of raw.elements) {
    if (el.type === 'node') {
      const tags = slimTags(el.tags);
      if (!tags) continue;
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
      if (!tags || !(tags.building || tags.landuse || tags.leisure)) continue;
      for (const ring of stitchRings(el.members)) {
        elements.push({
          type: 'way',
          id: synthetic--,
          tags,
          geometry: ring.map((p) => ({ lat: r7(p.lat), lon: r7(p.lon) })),
        });
      }
    }
  }
  return elements;
}

let raw;
try {
  raw = await fetchOverpass();
} catch (err) {
  console.error(`Could not fetch the map: ${err.message}`);
  console.error('Existing data/map/osm.json (if any) was left untouched.');
  process.exit(1);
}
const elements = normalize(raw);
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

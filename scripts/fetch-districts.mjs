#!/usr/bin/env node
// Fetches the real neighbourhoods of Sofia (OSM `place=suburb|quarter|neighbourhood`
// relations and ways: ж.к. Младост 1, кв. Полигона, …) over the wide area of
// src/data/mapArea.json (`city`) into src/data/districts.json: what the game reads to know
// which district a spot is in (world/Districts.ts).
//
//   node scripts/fetch-districts.mjs             one Overpass request, its answer kept
//   node scripts/fetch-districts.mjs --offline   no network: build the file again from the kept answer
//
// The answer is kept in scripts/.cache/overpass/districts.json and never asked twice.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const AREA = JSON.parse(readFileSync(resolve(HERE, '../src/data/mapArea.json'), 'utf8'));
const B = (AREA.city ?? AREA).bbox;
const RAW = resolve(HERE, '.cache/overpass/districts.json');
const OUT = resolve(HERE, '../src/data/districts.json');
const OFFLINE = process.argv.includes('--offline');
/** Corners closer than this to the line of their neighbours are dropped (metres). */
const SIMPLIFY = 6;

const query = `[out:json][timeout:180][bbox:${B.south},${B.west},${B.north},${B.east}];
(relation["place"~"^(suburb|quarter|neighbourhood)$"];way["place"~"^(suburb|quarter|neighbourhood)$"];);
out geom;`;

async function answer() {
  if (existsSync(RAW)) return JSON.parse(await readFile(RAW, 'utf8'));
  if (OFFLINE) throw new Error(`--offline and no kept answer at ${RAW}`);
  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'osm-map-bake-script/1.0' },
    body: 'data=' + encodeURIComponent(query),
  });
  if (!res.ok) throw new Error(`Overpass: ${res.status}`);
  const data = await res.json();
  if (!data.elements?.length) throw new Error('Overpass gave nothing back');
  await mkdir(dirname(RAW), { recursive: true });
  await writeFile(RAW, JSON.stringify(data));
  return data;
}

const key = (p) => `${p.lat},${p.lon}`;

/** The outer member ways of a relation stitched into closed rings. */
function rings(members) {
  const ways = members.filter((m) => m.type === 'way' && m.role !== 'inner' && m.geometry?.length > 1).map((m) => m.geometry.slice());
  const out = [];
  while (ways.length) {
    const ring = ways.shift();
    for (let grown = true; grown && key(ring[0]) !== key(ring.at(-1)); ) {
      grown = false;
      for (let i = 0; i < ways.length; i++) {
        const w = ways[i];
        const end = key(ring.at(-1));
        if (key(w[0]) === end) ring.push(...w.slice(1));
        else if (key(w.at(-1)) === end) ring.push(...w.slice(0, -1).reverse());
        else continue;
        ways.splice(i, 1);
        grown = true;
        break;
      }
    }
    if (ring.length >= 4 && key(ring[0]) === key(ring.at(-1))) out.push(ring);
  }
  return out;
}

/** Douglas–Peucker in metres round the ring's first point. */
function simplify(ring) {
  const lat0 = (ring[0].lat * Math.PI) / 180;
  const pts = ring.map((p) => ({ x: p.lon * 111320 * Math.cos(lat0), y: p.lat * 110540, p }));
  const keep = new Array(pts.length).fill(false);
  keep[0] = keep[pts.length - 1] = true;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let best = -1,
      far = SIMPLIFY;
    const A = pts[a],
      Bp = pts[b];
    const len = Math.hypot(Bp.x - A.x, Bp.y - A.y);
    for (let i = a + 1; i < b; i++) {
      const P = pts[i];
      const d = len < 1e-6 ? Math.hypot(P.x - A.x, P.y - A.y) : Math.abs((Bp.x - A.x) * (A.y - P.y) - (A.x - P.x) * (Bp.y - A.y)) / len;
      if (d > far) {
        far = d;
        best = i;
      }
    }
    if (best >= 0) {
      keep[best] = true;
      stack.push([a, best], [best, b]);
    }
  }
  return pts.filter((_, i) => keep[i]).map(({ p }) => [Math.round(p.lat * 1e5) / 1e5, Math.round(p.lon * 1e5) / 1e5]);
}

const data = await answer();
const districts = [];
for (const el of data.elements) {
  const name = el.tags?.name;
  if (!name) continue;
  const raw = el.type === 'relation' ? rings(el.members ?? []) : el.geometry?.length > 3 && key(el.geometry[0]) === key(el.geometry.at(-1)) ? [el.geometry] : [];
  const shape = raw.map(simplify).filter((r) => r.length >= 4);
  if (!shape.length) continue;
  districts.push({ id: `${el.type[0]}${el.id}`, name, place: el.tags.place, rings: shape });
}
districts.sort((a, b) => a.id.localeCompare(b.id));
const doc = {
  _doc: 'Sofia\'s neighbourhoods as OSM maps them (place=suburb|quarter|neighbourhood), rings of [lat, lon]. Written by node scripts/fetch-districts.mjs; read by world/Districts.ts. © OpenStreetMap contributors.',
  districts,
};
await writeFile(OUT, JSON.stringify(doc) + '\n');
console.log(`${districts.length} districts, ${districts.reduce((n, d) => n + d.rings.reduce((m, r) => m + r.length, 0), 0)} corners → ${OUT}`);

#!/usr/bin/env node
// Fetches the things of Sofia an achievement can send a player to find, over the wide area
// of src/data/mapArea.json (`city`), into src/data/sights.json, and writes what it holds into
// docs/sights-inventory.md (docs/tasks/achievements.md, stage 0):
//
//   monument   historic=monument, or a memorial that stands (a statue, a bust, an obelisk…;
//              never a plaque on a wall)
//   lake       natural=water that is a lake, a pond or a reservoir, with a name
//   river      waterway=river|canal, or a stream with a name: one sight a name, its lines
//   metro      railway=station that is a subway station, with its entrances (`doors`)
//   station    any other railway station (trains)
//   region     Sofia's districts (boundary=administrative, admin_level=9: Район Младост…)
//   peak       natural=peak, with a name
//   viewpoint  tourism=viewpoint, with a name
//   park       leisure=park|garden, with a name
//   square     place=square, with a name
//
// Points are [lat, lon], areas rings of them, rivers lines of them. The neighbourhoods are
// scripts/fetch-districts.mjs's; temples, museums, art and playgrounds are the places
// store's (docs/places-store.md).
//
//   node scripts/fetch-sights.mjs             two Overpass requests (the sights; the districts by name), kept
//   node scripts/fetch-sights.mjs --offline   no network: build the files again from the kept answers
//
// The answers are kept in scripts/.cache/overpass/sights.json and regions.json and never asked twice.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const AREA = JSON.parse(readFileSync(resolve(HERE, '../src/data/mapArea.json'), 'utf8'));
const B = (AREA.city ?? AREA).bbox;
const RAW = resolve(HERE, '.cache/overpass/sights.json');
const RAW_REGIONS = resolve(HERE, '.cache/overpass/regions.json');
const OUT = resolve(HERE, '../src/data/sights.json');
const DOC = resolve(HERE, '../docs/sights-inventory.md');
const OFFLINE = process.argv.includes('--offline');
/** Corners closer than this to the line of their neighbours are dropped (metres). */
const SIMPLIFY = 6;
/** A subway entrance belongs to the nearest metro station within this (metres). */
const DOOR_REACH = 450;
/** Memorials that do not stand on their own: a plaque on a wall, a stone in the pavement. */
const NOT_STANDING = new Set(['plaque', 'blue_plaque', 'stolperstein', 'ghost_bike', 'tree', 'bench', 'tile']);
/** A named pond smaller than this is a zoo's or a garden's pool, not a lake (square metres). */
const MIN_LAKE = 500;
/** Parts of one park or lake under one name whose middles are this close are one sight (metres). */
const ONE_PLACE = 2500;
/** Water that is not a lake: a river's own area, a ditch, a basin of a works. */
const NOT_LAKE = new Set(['river', 'stream', 'stream_pool', 'canal', 'ditch', 'drain', 'wastewater', 'moat', 'fountain', 'pool']);

const query = `[out:json][timeout:240][bbox:${B.south},${B.west},${B.north},${B.east}];
(
  nwr["historic"~"^(memorial|monument)$"];
  nwr["natural"="water"];
  way["waterway"~"^(river|canal)$"];
  way["waterway"="stream"]["name"];
  nwr["railway"="station"];
  node["railway"="subway_entrance"];
  node["natural"="peak"];
  nwr["tourism"="viewpoint"];
  nwr["leisure"~"^(park|garden)$"]["name"];
  nwr["place"="square"]["name"];
);
out geom;`;
/** Sofia's districts (Район Младост…), by name: admin_level 8 is a town or village here, 9 a neighbourhood. */
const regionsQuery = `[out:json][timeout:180][bbox:${B.south},${B.west},${B.north},${B.east}];
relation["name"~"^[Рр]айон "];
out geom;`;

/** One Overpass answer: the kept one, else asked once and kept. */
async function answer(file, query) {
  if (existsSync(file)) return JSON.parse(await readFile(file, 'utf8'));
  if (OFFLINE) throw new Error(`--offline and no kept answer at ${file}`);
  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'osm-map-bake-script/1.0' },
    body: 'data=' + encodeURIComponent(query),
  });
  if (!res.ok) throw new Error(`Overpass: ${res.status}`);
  const data = await res.json();
  if (!data.elements?.length) throw new Error('Overpass gave nothing back');
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(data));
  return data;
}

const key = (p) => `${p.lat},${p.lon}`;
const r5 = (n) => Math.round(n * 1e5) / 1e5;
const LAT0 = (((B.south + B.north) / 2) * Math.PI) / 180;
/** Metres east and north of the area's south-west corner. */
const xy = (p) => ({ x: (p.lon - B.west) * 111320 * Math.cos(LAT0), y: (p.lat - B.south) * 110540 });
const inArea = (p) => p.lat >= B.south && p.lat <= B.north && p.lon >= B.west && p.lon <= B.east;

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

/** Douglas–Peucker in metres, for a ring or a line: [lat, lon] pairs. */
function simplify(line) {
  const pts = line.map((p) => ({ ...xy(p), p }));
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
  return pts.filter((_, i) => keep[i]).map(({ p }) => [r5(p.lat), r5(p.lon)]);
}

/** Square metres of a ring. */
function area(ring) {
  let s = 0;
  const pts = ring.map(xy);
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) s += (pts[j].x + pts[i].x) * (pts[j].y - pts[i].y);
  return Math.abs(s / 2);
}

/** The middle of a shape: the average of its corners (good enough to find it by). */
function middle(points) {
  let lat = 0,
    lon = 0;
  for (const p of points) {
    lat += p.lat;
    lon += p.lon;
  }
  return { lat: lat / points.length, lon: lon / points.length };
}

/** An element's closed shapes: a relation's outer rings, or a closed way. */
function shapesOf(el) {
  if (el.type === 'relation') return rings(el.members ?? []);
  if (el.type === 'way' && el.geometry?.length > 3 && key(el.geometry[0]) === key(el.geometry.at(-1))) return [el.geometry];
  return [];
}

/** Where an element is: a node's point, else the middle of its geometry. */
function pointOf(el) {
  if (el.type === 'node') return { lat: el.lat, lon: el.lon };
  const pts = el.type === 'way' ? el.geometry ?? [] : (el.members ?? []).flatMap((m) => m.geometry ?? (m.lat !== undefined ? [m] : []));
  return pts.length ? middle(pts) : null;
}

const id = (el) => `${el.type[0]}${el.id}`;
/** The name as mapped, without what OSM put after a `;` (`Кикиш;TT116`). */
const name = (el) => (el.tags?.name ?? '').split(';')[0].trim();
/** A river's name without the word for river (`р. Искър`, `река Банишка`), so its parts meet. */
const riverName = (n) => {
  const bare = n.replace(/^(р\.|река)\s+/i, '');
  return bare[0].toUpperCase() + bare.slice(1);
};
const atOf = (p) => [r5(p.lat), r5(p.lon)];

const data = await answer(RAW, query);
const regionData = await answer(RAW_REGIONS, regionsQuery);
const sights = [];
/** What was left out and why, for the inventory. */
const left = {};
const leave = (what) => (left[what] = (left[what] ?? 0) + 1);
const subtypes = {};
const subtype = (what) => (subtypes[what] = (subtypes[what] ?? 0) + 1);
const entrances = [];
const rivers = new Map();

for (const el of [...data.elements, ...regionData.elements]) {
  const t = el.tags ?? {};
  const n = name(el);
  const at = pointOf(el);
  if (!at) continue;

  if (t.historic === 'monument' || t.historic === 'memorial') {
    const kind = t.historic === 'monument' ? 'monument' : t.memorial ?? 'memorial';
    if (NOT_STANDING.has(kind)) {
      leave(`memorial=${kind} (does not stand on its own)`);
      continue;
    }
    if (!inArea(at)) continue;
    subtype(kind);
    if (!n) {
      leave('monument with no name');
      continue;
    }
    sights.push({ id: id(el), kind: 'monument', name: n, at: atOf(at), type: kind });
  } else if (t.natural === 'water') {
    if (NOT_LAKE.has(t.water)) continue;
    const shape = shapesOf(el);
    if (!shape.length || !inArea(at)) continue;
    const m2 = Math.round(shape.reduce((s, r) => s + area(r), 0));
    if (!n) {
      leave(m2 >= 3000 ? 'lake of 3000 m² or more with no name' : 'pond under 3000 m² with no name');
      continue;
    }
    if (m2 < MIN_LAKE) {
      leave(`named pond under ${MIN_LAKE} m² (a pool)`);
      continue;
    }
    sights.push({ id: id(el), kind: 'lake', name: n, at: atOf(middle(shape[0])), area: m2, rings: shape.map(simplify).filter((r) => r.length >= 4) });
  } else if (t.waterway) {
    if (!n) {
      leave(`waterway=${t.waterway} with no name`);
      continue;
    }
    const inside = (el.geometry ?? []).filter(inArea);
    if (inside.length < 2) continue;
    const rn = riverName(n);
    const r = rivers.get(rn) ?? { id: id(el), kind: 'river', name: rn, type: t.waterway, lines: [] };
    r.lines.push(simplify(inside));
    rivers.set(rn, r);
  } else if (t.railway === 'subway_entrance') {
    entrances.push({ lat: el.lat, lon: el.lon });
  } else if (t.railway === 'station') {
    if (!inArea(at)) continue;
    if (!n) {
      leave('railway station with no name');
      continue;
    }
    const metro = t.station === 'subway' || t.subway === 'yes';
    sights.push({ id: id(el), kind: metro ? 'metro' : 'station', name: n, at: atOf(at) });
  } else if (t.boundary === 'administrative') {
    // the neighbourhoods (admin_level 9) are fetch-districts.mjs's; only Sofia's districts here
    if (t.admin_level === '9') continue;
    if (!/район/i.test(n)) {
      leave(`admin_level=${t.admin_level} that is not a district of Sofia`);
      continue;
    }
    const shape = shapesOf(el).map(simplify).filter((r) => r.length >= 4);
    if (!shape.length) continue;
    sights.push({ id: id(el), kind: 'region', name: n, rings: shape });
  } else if (t.natural === 'peak' || t.tourism === 'viewpoint') {
    const kind = t.natural === 'peak' ? 'peak' : 'viewpoint';
    if (!inArea(at)) continue;
    if (!n) {
      leave(`${kind} with no name`);
      continue;
    }
    sights.push({ id: id(el), kind, name: n, at: atOf(at), ...(t.ele ? { ele: Number.parseFloat(t.ele) || undefined } : {}) });
  } else if (t.leisure === 'park' || t.leisure === 'garden') {
    if (!inArea(at)) continue;
    const shape = shapesOf(el);
    if (!shape.length) {
      leave('park drawn as a point');
      continue;
    }
    const m2 = Math.round(shape.reduce((s, r) => s + area(r), 0));
    sights.push({ id: id(el), kind: 'park', name: n, at: atOf(middle(shape[0])), area: m2, rings: shape.map(simplify).filter((r) => r.length >= 4) });
  } else if (t.place === 'square') {
    if (!inArea(at)) continue;
    const shape = shapesOf(el).map(simplify).filter((r) => r.length >= 4);
    sights.push({ id: id(el), kind: 'square', name: n, at: atOf(at), ...(shape.length ? { rings: shape } : {}) });
  }
}
sights.push(...rivers.values());

// a subway entrance is a door of the nearest metro station
const metros = sights.filter((s) => s.kind === 'metro');
let lone = 0;
for (const e of entrances) {
  if (!inArea(e)) continue;
  const p = xy(e);
  let best = null,
    bestD = DOOR_REACH;
  for (const s of metros) {
    const q = xy({ lat: s.at[0], lon: s.at[1] });
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  if (best) (best.doors ??= []).push(atOf(e));
  else lone++;
}
if (lone) left[`subway entrance with no station within ${DOOR_REACH} m`] = lone;

// the parts of one park or lake under one name (Южен парк, in three) are one sight
const dist = (a, b) => {
  const p = xy({ lat: a[0], lon: a[1] }),
    q = xy({ lat: b[0], lon: b[1] });
  return Math.hypot(p.x - q.x, p.y - q.y);
};
const whole = [];
for (const s of sights.sort((a, b) => (b.area ?? 0) - (a.area ?? 0) || a.id.localeCompare(b.id))) {
  const one = s.kind === 'park' || s.kind === 'lake' ? whole.find((w) => w.kind === s.kind && w.name === s.name && dist(w.at, s.at) < ONE_PLACE) : null;
  if (!one) {
    whole.push(s);
    continue;
  }
  one.rings.push(...s.rings);
  one.area += s.area;
  leave(`${s.kind} part joined to another of its name`);
}

// one sight a name and kind where OSM maps one thing twice (a station as a node and an area)
const seen = new Map();
const out = [];
for (const s of whole.sort((a, b) => a.id.localeCompare(b.id))) {
  const k = `${s.kind}|${s.name}`;
  const twin = seen.get(k);
  if (twin && s.kind !== 'monument' && s.kind !== 'lake' && s.kind !== 'park') {
    leave(`${s.kind} mapped twice under one name`);
    continue;
  }
  seen.set(k, s);
  out.push(s);
}

const KINDS = ['region', 'park', 'lake', 'river', 'monument', 'metro', 'station', 'square', 'peak', 'viewpoint'];
out.sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.name.localeCompare(b.name, 'bg'));
const doc = {
  _doc: 'Things of Sofia an achievement can send a player to find (docs/tasks/achievements.md): monuments, lakes, rivers, metro and railway stations, the 24 districts, peaks, viewpoints, parks and squares, as OSM maps them; points [lat, lon], areas rings of them, rivers lines. Written by node scripts/fetch-sights.mjs; what it holds: docs/sights-inventory.md. © OpenStreetMap contributors.',
  sights: out,
};
await writeFile(OUT, JSON.stringify(doc) + '\n');

// ---------------------------------------------------------------- the inventory
const by = (k) => out.filter((s) => s.kind === k);
const WORD = {
  region: 'districts of Sofia (райони)', park: 'named parks and gardens', lake: 'named lakes and ponds', river: 'rivers and streams',
  monument: 'monuments', metro: 'metro stations', station: 'railway stations', square: 'squares', peak: 'peaks', viewpoint: 'viewpoints',
};
const ha = (m2) => (m2 >= 10000 ? `${(m2 / 10000).toFixed(1)} ha` : `${m2} m²`);
const list = (items, f = (s) => s.name) => items.map(f).join(', ');
const lines = [
  '# Sights of Sofia: what an achievement can send a player to find',
  '',
  'Generated by `node scripts/fetch-sights.mjs` from two Overpass requests over the city',
  '(`city` in `src/data/mapArea.json`), kept in `scripts/.cache/overpass/`; the',
  'game reads `src/data/sights.json`. The plan: `docs/tasks/achievements.md`. The 147',
  'neighbourhoods are `src/data/districts.json`; temples, museums, art, theatres and',
  'playgrounds are in the places store (`docs/places-store.md`).',
  '',
  '## 1. How many',
  '',
  '| kind | how many |',
  '| --- | --- |',
  ...KINDS.map((k) => `| ${WORD[k]} | ${by(k).length} |`),
  '',
  '## 2. Left out',
  '',
  '| what | how many |',
  '| --- | --- |',
  ...Object.entries(left).sort((a, b) => b[1] - a[1]).map(([k, v]) => `| ${k} | ${v} |`),
  '',
  '## 3. Monuments by kind (before the nameless are left out)',
  '',
  Object.entries(subtypes).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} (${v})`).join(', '),
  '',
  '## 4. The lists',
  '',
  `**Districts (${by('region').length}):** ${list(by('region'))}`,
  '',
  `**Metro stations (${by('metro').length}):** ${list(by('metro'), (s) => `${s.name}${s.doors ? ` (${s.doors.length})` : ''}`)}`,
  '',
  `**Railway stations (${by('station').length}):** ${list(by('station'))}`,
  '',
  `**Lakes and ponds (${by('lake').length}):** ${list([...by('lake')].sort((a, b) => b.area - a.area), (s) => `${s.name} (${ha(s.area)})`)}`,
  '',
  `**Rivers and streams (${by('river').length}):** ${list(by('river'))}`,
  '',
  `**Parks and gardens (${by('park').length}), largest first:** ${list([...by('park')].sort((a, b) => b.area - a.area), (s) => `${s.name} (${ha(s.area)})`)}`,
  '',
  `**Squares (${by('square').length}):** ${list(by('square'))}`,
  '',
  `**Peaks (${by('peak').length}):** ${list(by('peak'), (s) => `${s.name}${s.ele ? ` (${s.ele} m)` : ''}`)}`,
  '',
  `**Viewpoints (${by('viewpoint').length}):** ${list(by('viewpoint'))}`,
  '',
  `**Monuments (${by('monument').length}):** ${list(by('monument'))}`,
  '',
];
await writeFile(DOC, lines.join('\n'));
const size = JSON.stringify(doc).length;
console.log(`${out.length} sights (${KINDS.map((k) => `${by(k).length} ${k}`).join(', ')}), ${Math.round(size / 1024)} KB → ${OUT}`);

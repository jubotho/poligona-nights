/**
 * Where the supermarkets' real doors are: OSM's entrances on the walls of the buildings the chains'
 * branches (src/data/chains.ts) stand in, baked into src/data/shopEntrances.json as `place id: [lat, lon]`.
 * One Overpass request, its answer kept in scripts/.cache/overpass/entrances.json (delete it to ask
 * again); the branches come from the baked wide map (`npm run bake-map -- --area city`).
 *
 *   npm run fetch-entrances -- [the baked map's folder]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { readMap } from '../../server/mapFiles';
import { M, dist } from '../../src/core/math';
import { CHAINS } from '../../src/data/chains';
import AREA from '../../src/data/mapArea.json';
import { branchesOn } from '../../src/world/ChainRooms';
import { project } from '../../src/world/GeoProjection';
import { buildingAt, wallDistance } from '../../src/world/RoomPlacement';
import { WorldMap } from '../../src/world/WorldMap';

const RAW = resolve('scripts/.cache/overpass/entrances.json');
const OUT = resolve('src/data/shopEntrances.json');
const MAP = resolve(process.argv[2] ?? 'scripts/.cache/map-baked/sofia');

/** What a customer walks in by: the shop's own or the building's main door before any other (a block's staircases and fire doors are none). */
const KINDS: Record<string, number> = { shop: 0, main: 0, yes: 1 };
/** An entrance this near a wall (m) is on it. */
const ON_WALL = 2;

interface Entrance {
  lat: number;
  lon: number;
  tags: { entrance: string };
}

async function answer(): Promise<Entrance[]> {
  if (!existsSync(RAW)) {
    const { south, west, north, east } = AREA.city.bbox;
    const names = CHAINS.flatMap((c) => c.names).join('|');
    const query = `[out:json][timeout:90][bbox:${south},${west},${north},${east}];
(nwr["name"~"^(${names})",i]["shop"]; nwr["name"~"^(${names})$",i]["building"];)->.s;
node["entrance"~"^(${Object.keys(KINDS).join('|')})$"](around.s:200);
out;`;
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': 'osm-map-bake-script/1.0' },
      body: 'data=' + encodeURIComponent(query),
    });
    if (!res.ok) throw new Error(`Overpass: ${res.status}`);
    const text = await res.text();
    if (!(JSON.parse(text) as { elements?: unknown[] }).elements?.length) throw new Error('Overpass gave nothing back');
    mkdirSync(dirname(RAW), { recursive: true });
    writeFileSync(RAW, text);
  }
  return (JSON.parse(readFileSync(RAW, 'utf8')) as { elements: Entrance[] }).elements;
}

const map = readMap(MAP, { noView: true });
if (!map) throw new Error(`no baked map in ${MAP} (npm run bake-map -- --area city)`);
const world = WorldMap.fromData(map.data, 'baked');
const doors = (await answer()).map((e) => ({ e, p: project(e.lat, e.lon), rank: KINDS[e.tags.entrance]! }));
const branches = branchesOn(world);
const out: string[] = [];
for (const { place } of branches) {
  const b = buildingAt(world, place.x, place.y);
  const far = (d: (typeof doors)[number]): number => dist(d.p.x, d.p.y, place.x, place.y);
  const best = b && doors.filter((d) => wallDistance(b, d.p.x, d.p.y) < ON_WALL * M).sort((x, y) => x.rank - y.rank || far(x) - far(y))[0];
  if (best) out.push(`  "${place.id}": [${best.e.lat.toFixed(6)}, ${best.e.lon.toFixed(6)}]`);
}
writeFileSync(OUT, `{\n${out.join(',\n')}\n}\n`);
console.log(`${out.length} of ${branches.length} branches have their entrance mapped → ${OUT}`);
